import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { recordReplay, replayCommands, ReplayError, rulesVersion } from '../src/engine/replay.ts'
import { buildLayout } from '../src/generator/layout.ts'
import { layoutBudget } from '../src/validation/layout.ts'
import { balance, settingsFrom } from '../src/simulation/balance.ts'
import { run, scenarios } from '../src/simulation/run.ts'
import { summarize, unexpected } from '../src/simulation/statistics.ts'
import { combatPolicies, deckSizes, defaultCombatPolicy, defaultExpeditionPolicy, expeditionPolicies, strategies } from '../src/simulation/types.ts'

const [command, ...args] = process.argv.slice(2)
const defaultFile = 'adventures/sluice-below.json'
const defaultReportDirectory = 'reports/sluice-below'
const json = value => JSON.stringify(value, null, 2) + '\n'
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const options = Object.fromEntries(['seed', 'map', 'combat', 'bot', 'deck-size', 'strategy', 'combat-policy', 'expedition-policy', 'trace', 'record', 'step', 'output', 'settings'].map(name =>
  [name, { type: 'string' }]))

function integer(value, label, min = 0) {
  const number = Number(value)
  if (value === '' || !Number.isSafeInteger(number) || number < min || number > 0xffffffff) {
    throw new Error(`Nieprawidłowa liczba: ${label}`)
  }
  return number
}

async function saveJson(directory, name, data) {
  await mkdir(directory, { recursive: true })
  const temporary = join(directory, `.${name}.${process.pid}.tmp`)
  await writeFile(temporary, json(data))
  await rename(temporary, join(directory, name))
}

function layout(adventure, seed) {
  const rooms = buildLayout(adventure, seed)
  const enemies = new Map(adventure.enemies.map(enemy => [enemy.id, enemy]))
  const encounters = rooms.filter(room => room.kind === 'battle' || room.kind === 'boss').map(room => ({
    room: room.id, enemies: (room.enemies ?? [room.enemy]).map(id => ({ id, level: enemies.get(id)?.level })),
  }))
  return { adventure: adventure.id, version: adventure.version, seed, budget: layoutBudget(adventure, rooms), rooms, encounters }
}

try {
  const { positionals, values } = parseArgs({ args, options, allowPositionals: true })
  if (positionals.length > 2) throw new Error('Zbyt wiele argumentów pozycyjnych.')
  const [file = defaultFile, argument] = positionals
  if (command === 'replay') {
    if (!positionals[0] || argument !== undefined) throw new Error('Użycie: replay <plik.json> [--step <numer>].')
    const data = await readJson(file)
    const step = values.step === undefined ? undefined : integer(values.step, 'numer kroku')
    const result = await replayCommands(data, step)
    console.log(json({ status: 'PASS', ...result }).trimEnd())
  } else if (command === 'report') {
    const report = await readJson(positionals[0] ?? join(defaultReportDirectory, 'balance-report.json'))
    console.log(json({ status: report.status, adventure: report.adventure, simulations: report.simulations,
      holdout: report.holdout, decks: report.decks, adjustments: report.adjustments,
      invalidSeeds: report.examples?.filter(example => !['win', 'defeat'].includes(example.outcome)),
      unresolved: report.unresolved,
    }).trimEnd())
    if (report.status !== 'PASS') process.exitCode = 1
  } else {
    const adventure = await readJson(file)
    switch (command) {
      case 'generate': {
        const seed = integer(argument ?? values.seed ?? '45', 'seed mapy')
        console.log(json(layout(adventure, seed)).trimEnd())
        break
      }
      case 'validate': {
        const count = integer(argument ?? '100', 'liczba seedów', 1)
        for (let seed = 0; seed < count; seed++) {
          try {
            buildLayout(adventure, seed)
          } catch (error) {
            throw new Error(`Seed mapy ${seed}: ${error.message}`)
          }
        }
        console.log(JSON.stringify({ status: 'PASS', adventure: adventure.id, version: adventure.version, seeds: count }))
        break
      }
      case 'simulate': {
        const strategy = values.strategy
        const combatPolicy = values['combat-policy']
        const expeditionPolicy = values['expedition-policy']
        if (combatPolicy && !combatPolicies.includes(combatPolicy)) throw new Error(`Nieznana polityka walki: ${combatPolicy}`)
        if (expeditionPolicy !== undefined && !expeditionPolicies.includes(expeditionPolicy)) {
          throw new Error(`Nieznana polityka poza walką: ${expeditionPolicy}`)
        }
        if (strategy && !strategies.includes(strategy)) throw new Error(`Nieznana strategia: ${strategy}`)
        const deckSize = values['deck-size'] === undefined ? undefined : integer(values['deck-size'], 'wielkość talii')
        if (deckSize !== undefined && !deckSizes.includes(deckSize)) throw new Error('Wielkość talii musi wynosić od 3 do 7.')
        const singleScenario = [values.map, values.combat, values.bot].some(value => value !== undefined)
        const count = singleScenario ? 1 : integer(argument ?? '1000', 'liczba partii', 1)
        if ((values.trace || values.record) && count !== 1) {
          throw new Error('Zapis przebiegu wymaga jednej symulacji.')
        }
        const plan = singleScenario ? [{
          map: integer(values.map, 'seed mapy'), combat: integer(values.combat, 'seed walki'), bot: integer(values.bot, 'seed bota'),
          strategy: strategy ?? 'balanced', deckSize,
        }] : scenarios(integer(values.seed ?? '0', 'seed bazowy'), count, strategy ? [strategy] : strategies, deckSize)
        if (values.record && values.trace && resolve(values.record) === resolve(values.trace)) {
          throw new Error('Podaj różne pliki dla --trace i --record.')
        }
        const trace = values.trace ? [] : undefined
        let recording
        const results = plan.map(candidate => {
          const scenario = { ...candidate, combatPolicy, expeditionPolicy }
          return run(adventure, scenario, trace && (entry => trace.push(entry)),
          values.record ? (configuration, initial) => {
            recording = recordReplay(configuration, initial,
              { kind: 'bot', seed: scenario.bot, strategy: scenario.strategy,
                combatPolicy: scenario.combatPolicy ?? (scenario.strategy === 'random' ? undefined : defaultCombatPolicy(scenario.strategy)),
                expeditionPolicy: scenario.expeditionPolicy ?? defaultExpeditionPolicy(scenario.strategy),
                deckSize: scenario.deckSize }, 'seeds')
            return recording.append
          } : undefined)
        })
        if (recording) await saveJson(dirname(values.record), basename(values.record), await recording.finish())
        if (trace) {
          const header = { adventure: adventure.id, version: adventure.version, engineVersion: rulesVersion, scenario: results[0].scenario }
          await writeFile(values.trace, [header, ...trace].map(entry => JSON.stringify(entry)).join('\n') + '\n')
        }
        const issues = unexpected(results)
        console.log(json({ adventure: adventure.id, version: adventure.version, engineVersion: rulesVersion, simulation: summarize(results),
          ...(results.length === 1 && { run: results[0] }), issues: issues.slice(0, 10).map(result => ({
            ...result.scenario, outcome: result.outcome, cause: result.cause,
          })),
        }).trimEnd())
        if (issues.length) process.exitCode = 1
        break
      }
      case 'balance':
      case 'prepare': {
        const output = values.output ?? defaultReportDirectory
        try {
          const overrides = values.settings ? await readJson(values.settings) : {}
          if (argument !== undefined) overrides.trainRuns = overrides.holdoutRuns = integer(argument, 'liczba partii', 1)
          if (values.seed !== undefined) overrides.trainSeed = integer(values.seed, 'seed kalibracji')
          const settings = settingsFrom(overrides)
          const { candidate, report, details } = balance(adventure, settings)
          await saveJson(output, 'balanced-adventure.json', candidate)
          await saveJson(output, 'balance-details.json', details)
          if (command === 'prepare') await saveJson(output, 'generated-layout.json', layout(candidate, settings.holdoutSeed))
          await saveJson(output, 'balance-report.json', report)
          console.log(JSON.stringify({ status: report.status, adventure: report.adventure, simulations: report.simulations,
            holdoutWinRate: report.holdout.winRate, deckGap: report.deckGap, report: join(output, 'balance-report.json') }))
          if (report.status !== 'PASS') process.exitCode = 1
        } catch (error) {
          const report = { status: 'FAIL', engineVersion: rulesVersion, adventure: { id: adventure.id, sourceVersion: adventure.version },
            unresolved: [error.message] }
          await saveJson(output, 'balance-report.json', report)
          throw error
        }
        break
      }
      default:
        throw new Error('Użycie: generate, validate, simulate, replay, balance, report albo prepare.')
    }
  }
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', ...(error instanceof ReplayError && { step: error.step }), issue: error.message }))
  process.exitCode = 1
}
