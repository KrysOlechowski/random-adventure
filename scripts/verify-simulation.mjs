import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { hasStep } from '../src/engine/effects.ts'
import { act, createGame, observe } from '../src/engine/game.ts'
import { recordReplay, replayCommands, rulesVersion } from '../src/engine/replay.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { run, scenarios } from '../src/simulation/run.ts'
import { deckSizes, strategies } from '../src/simulation/types.ts'
import { missionAdventure } from '../tests/fixtures/adventure.ts'
import { distantAid, trapBudget } from '../tests/fixtures/quality-route.ts'
import { chooseExperiment, describeRuns, distribution, monitor, pairedComparison, qualityIndex, scorePurchase } from './quality-experiments.mjs'

const { values } = parseArgs({ options: {
  runs: { type: 'string', default: '192' }, 'stress-runs': { type: 'string', default: '72' },
  'audit-runs': { type: 'string', default: '24' }, seed: { type: 'string', default: '830500' },
  'stress-seed': { type: 'string', default: '940500' }, output: { type: 'string', default: 'reports/quality-3c/main' },
} })
function number(name, min, max) {
  const count = Number(values[name])
  if (!/^\d+$/.test(values[name]) || !Number.isSafeInteger(count) || count < min || count > max)
    throw new Error(`Nieprawidłowa wartość --${name}, oczekiwano ${min}–${max}.`)
  return count
}
const runs = number('runs', 1, 512)
const stressRuns = number('stress-runs', 1, 192)
const audits = number('audit-runs', 0, Math.min(64, runs))
const seed = number('seed', 0, 0x100000000 - runs)
const stressSeed = number('stress-seed', 0, 0x100000000 - stressRuns)
if (seed < stressSeed + stressRuns && stressSeed < seed + runs) throw new Error('Zbiory seedów prób muszą być rozłączne.')

const output = values.output
await mkdir(output, { recursive: true })
const adventure = JSON.parse(await readFile(new URL('../adventures/sluice-below.json', import.meta.url), 'utf8'))
const production = scenarios(seed, runs, ['balanced'])
const synthetic = scenarios(stressSeed, stressRuns, ['balanced'])
const report = { schemaVersion: 1, engineVersion: rulesVersion, node: process.version, adventure: { id: adventure.id, version: adventure.version },
  seeds: { production: { start: seed, count: runs }, synthetic: { start: stressSeed, count: stressRuns } },
  production: {}, synthetic: {}, continuations: {} }
const log = []
const cases = new Map()
const branchInputs = new Map()
const start = performance.now()

function queueBranch(kind, input) {
  const queued = branchInputs.get(kind) ?? []
  if (queued.length >= 6 || queued.some(item => item.scenario.map === input.scenario.map)) return
  queued.push(input)
  branchInputs.set(kind, queued)
}

function evaluate(section, name, config, plan, options = {}) {
  const t = performance.now()
  const rows = plan.map((input, index) => {
    const scenario = { ...input, ...(options.profiles ? {} : { combatPolicy: options.combat ?? 'planner',
      expeditionPolicy: options.legacy ? 'legacy' : 'competent' }) }
    const initial = options.state?.(config, scenario)
    let instrumentation
    const result = run(config, scenario, undefined, (effective, snapshot) => {
      instrumentation = monitor(effective, scenario, snapshot, {
        audit: options.audit && index < audits, drawSample: options.audit && index < Math.min(audits, 12),
        onExample(game, step, sequence, inspection) {
          const key = inspection.dominated ?? (inspection.proofs.survive ? 'avoidable-death'
            : inspection.proofs.win ? 'missed-win' : inspection.proofs.order ? 'order'
              : inspection.proofs.target ? 'target' : inspection.proofs.health ? 'health' : 'unused-block')
          const id = `${section}-${name}-${key}`
          if (cases.size < 24 && !cases.has(id))
            cases.set(id, { effective, game, scenario, step, sequence, inspection })
        },
        onFork: options.branches ? (game, step, original, alternate, choseMain, nearestAid) =>
          queueBranch(`${section}-route`, { effective, scenario, game, step, original, alternate, choseMain, nearestAid }) : undefined,
        onOpportunity: options.opportunity ? (type, game, step, original, decision) => {
          if (type === 'cards' && original.type === 'skipReward') {
            const best = decision?.options.find(option => option.action.type === 'takeCard')
            if (!best) return
            rewards.push({ group: name, map: scenario.map, step, cards: game.deck, offer: best.action,
              score: best.score, factors: best.factors })
            if (options.branches) queueBranch(`${section}-card`, {
              effective, scenario, game, step, original, alternate: best.action,
            })
          } else if (type === 'shop' && options.branches) {
            const best = decision?.options.filter(option => option.action.type === 'visitShop' && scorePurchase(option, true) > 0)
              .sort((a, b) => scorePurchase(b, true) - scorePurchase(a, true))[0]
            if (best) queueBranch(`${section}-shop`, { effective, scenario, game, step, original, alternate: best.action })
          }
        } : undefined,
      })
      return instrumentation.update
    }, initial, options.mode ? { expeditionChoice: ({ view }, decision) => chooseExperiment(options.mode, view, decision) } : undefined)
    return { result, ...instrumentation.finish() }
  })
  const summary = describeRuns(rows)
  summary.elapsedMs = Math.round(performance.now() - t)
  summary.auditedRunSeeds = rows.flatMap(row => row.combat ? [row.result.scenario.map] : [])
  for (const row of rows) log.push({ section, group: name, ...row })
  report[section][name] = summary
  return rows
}

const rewards = []
const base = evaluate('production', 'competent', adventure, production,
  { audit: true, opportunity: true, branches: true })
const paired = {}
for (const mode of ['legacy', 'take-more', 'skip-free', 'save', 'spend', 'explore-all']) {
  paired[mode] = pairedComparison(base, evaluate('production', mode, adventure, production,
    { mode, legacy: mode === 'legacy', opportunity: ['save', 'spend'].includes(mode) }))
}
report.productionPairs = paired
for (const strategy of strategies.filter(strategy => strategy !== 'balanced')) {
  const plan = production.slice(0, Math.min(48, runs)).map(scenario => ({ ...scenario, strategy }))
  evaluate('production', `default-${strategy}`, adventure, plan, { profiles: true })
}
const greedy = evaluate('production', 'greedy-combat', adventure, production.slice(0, audits), { combat: 'greedy', audit: true })
report.greedyPairs = pairedComparison(base.slice(0, audits), greedy)

const fixed = Object.fromEntries(deckSizes.map(size =>
  [size, evaluate('synthetic', `fixed-${size}`, adventure, synthetic.map(scenario => ({ ...scenario, deckSize: size })), { audit: size === 7 })]))
report.fixedPairsWithFive = Object.fromEntries(deckSizes.filter(size => size !== 5).map(size =>
  [size, pairedComparison(fixed[5], fixed[size])]))
for (const starter of adventure.starters) {
  const config = { ...adventure, starters: [starter] }
  evaluate('synthetic', `starter-${starter.id}`, config, synthetic,
    { audit: starter.cards.some(id => adventure.cards.some(card => card.id === id && hasStep(card, 'draw'))) })
}
const core = ['shear', 'brace', 'lever', 'joint', 'return']
const controlledDecks = { 'core-3': core.slice(0, 3), 'core-5': core,
  'regular-7': [...core, 'hook', 'arc'], 'premium-7': [...core, 'double', 'safe'] }
const controlled = {}
for (const [label, deck] of Object.entries(controlledDecks)) {
  const config = { ...adventure,
    starters: [{ ...adventure.starters[0], cards: deck }],
    rules: { ...adventure.rules, deck: { min: deck.length, max: deck.length, rewards: adventure.rules.deck.rewards } },
  }
  const name = `controlled-${label}`
  controlled[name] = evaluate('synthetic', name, config, synthetic)
  report.synthetic[name].initialDeck = deck
}
report.controlledPairs = {
  coreThreeVsFive: pairedComparison(controlled['controlled-core-3'], controlled['controlled-core-5']),
  coreFiveVsRegularSeven: pairedComparison(controlled['controlled-core-5'], controlled['controlled-regular-7']),
  coreFiveVsPremiumSeven: pairedComparison(controlled['controlled-core-5'], controlled['controlled-premium-7']),
  regularSevenVsPremiumSeven: pairedComparison(controlled['controlled-regular-7'], controlled['controlled-premium-7']),
}

// A fixed synthetic room budget/shorter spine with the existing test enemies,
// traps and quests. Low starting resources are a separate matched intervention.
const branching = { ...missionAdventure, generation: { ...missionAdventure.generation, size: [22, 22], mainPath: [9, 9] } }
function wounded(config, scenario) {
  return { ...createGame(config, scenario), hp: 11, gold: 0 }
}
for (const [name, state] of [['branching', undefined], ['branching-low-resources', wounded]]) {
  const normal = evaluate('synthetic', name, branching, synthetic,
    { state, audit: true, opportunity: true, branches: state === undefined })
  const exhaustive = evaluate('synthetic', `${name}-explore-all`, branching, synthetic,
    { state, mode: 'explore-all' })
  report.synthetic[name].explorePairs = pairedComparison(normal, exhaustive)
}

function chooseAt(config, scenario, game) {
  const view = observe(config, game)
  return makeBot('balanced', scenario.bot, { combatPolicy: 'planner', expeditionPolicy: 'competent' })({
    view, deck: game.deck.map(id => config.cards.find(card => card.id === id)), starters: [],
  })
}

function continueFrom(config, scenario, game, action) {
  let first = true
  const result = run(config, scenario, undefined, undefined, game, { expeditionChoice() {
    if (!first) return
    first = false
    return action
  } })
  return { outcome: result.outcome, hp: result.hp, gold: result.gold.left, rooms: result.rooms, damage: result.fights
    .reduce((sum, fight) => sum + fight.hpLost, 0), finalCards: result.deck }
}

for (const [kind, entries] of branchInputs) {
  report.continuations[kind] = []
  for (const [index, { effective, scenario, game, step, original, alternate, choseMain, nearestAid }] of entries.entries()) {
    const states = [game, { ...game, rng: (scenario.bot ^ 0x65a97d1b) >>> 0 }, { ...game, rng: (scenario.bot ^ 0xb8a5e48f) >>> 0 }]
    const paired = states.map(state => ({ original: continueFrom(effective, scenario, state, original),
      alternate: continueFrom(effective, scenario, state, alternate) }))
    const reaction = kind.endsWith('-route') ? {
      current: chooseAt(effective, scenario, game), criticalHp: chooseAt(effective, scenario, { ...game, hp: Math.min(game.hp, 8) }),
      noGold: chooseAt(effective, scenario, { ...game, gold: 0 }),
    } : undefined
    const example = { scenario, step, room: game.roomId, hp: game.hp, gold: game.gold, original, alternate, choseMain,
      nearestAid, reaction, paired }
    if (index === 0) {
      example.replays = []
      for (const [label, action] of [['original', original], ['alternate', alternate]]) {
        const replay = recordReplay(effective, game, { kind: 'diagnostic' })
        replay.append(action, act(effective, game, action))
        const tape = await replay.finish()
        await replayCommands(tape)
        const file = `${kind}-${label}.replay.json`
        await writeFile(join(output, file), JSON.stringify(tape, null, 2) + '\n')
        example.replays.push(file)
      }
    }
    report.continuations[kind].push(example)
  }
}

const saved = []
for (const [id, evidence] of cases) {
  const { effective, game, scenario, step, sequence, inspection } = evidence
  const replay = recordReplay(effective, game, { kind: 'diagnostic' })
  let state = game
  for (const action of sequence) {
    const after = act(effective, state, action)
    if (after === state) throw new Error(`Nielegalna komenda w zapisanym przypadku ${id}.`)
    replay.append(action, after)
    state = after
  }
  const tape = await replay.finish()
  await replayCommands(tape)
  const file = `${id}.replay.json`
  await writeFile(join(output, file), JSON.stringify(tape, null, 2) + '\n')
  saved.push({ id, file, scenario, step, inspection })
}

const raw = rewards.filter(row => row.group === 'competent')
report.skippedRewards = { scored: raw.length, bestScore: distribution(raw.map(row => row.score)),
  rawGain: distribution(raw.map(row => row.score - (row.factors.threshold ?? 0))),
  negativeRawGain: raw.filter(row => row.score - (row.factors.threshold ?? 0) < 0).length,
  dominantNegative: Object.fromEntries([...new Set(raw.map(row => Object.entries(row.factors)
    .filter(([name]) => name !== 'threshold' && name !== 'gold')
    .sort((a, b) => a[1] - b[1])[0][0]))].map(factor => [factor, raw.filter(row =>
    row.factors[factor] < 0 && Object.entries(row.factors).every(([name, part]) =>
      name === 'threshold' || name === 'gold' || part >= row.factors[factor])).length])),
}
report.examples = saved
report.isolatedDecisions = {
  distantAid: [distantAid(5), distantAid(40)],
  trapBudget: [8, 0].map(gold => ({ startingGold: gold, ...trapBudget(gold) })),
}
report.elapsedMs = Math.round(performance.now() - start)
report.runCount = log.length
await writeFile(join(output, 'summary.json'), JSON.stringify(report, null, 2) + '\n')
await writeFile(join(output, 'quality.json'), JSON.stringify(qualityIndex(report), null, 2) + '\n')
await writeFile(join(output, 'runs.jsonl'), log.map(row => JSON.stringify(row)).join('\n') + '\n')
await writeFile(join(output, 'reward-decisions.jsonl'), rewards.map(row => JSON.stringify(row)).join('\n') + '\n')
console.log(JSON.stringify({ output, elapsedMs: report.elapsedMs, runs: report.runCount,
  competent: report.production.competent.counts, savedReplays: saved.length }))
