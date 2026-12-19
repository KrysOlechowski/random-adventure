import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { act, observe } from '../src/engine/game.ts'
import { recordReplay, replayCommands } from '../src/engine/replay.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { dominatedExpeditionChoice as dominated } from '../src/simulation/diagnostics/expedition.ts'
import { run, scenarios } from '../src/simulation/run.ts'
import { expeditionPolicies as policies } from '../src/simulation/types.ts'

const { values } = parseArgs({ options: {
  file: { type: 'string', default: 'adventures/sluice-below.json' },
  runs: { type: 'string', default: '64' }, seed: { type: 'string', default: '200000' },
  replays: { type: 'string' },
} })
const runs = Number(values.runs)
const seed = Number(values.seed)
if (!/^\d+$/.test(values.runs) || runs < 1 || runs > 128 || !/^\d+$/.test(values.seed) || seed > 0xffffffff) {
  throw new Error('Liczba wypraw musi mieścić się w zakresie 1–128, a seed musi być liczbą 32-bitową bez znaku.')
}

const adventure = JSON.parse(await readFile(values.file, 'utf8'))
const base = scenarios(seed, runs, ['balanced']).map(scenario => ({ ...scenario, combatPolicy: 'planner' }))
const times = { legacy: [], competent: [] }
const measured = {}
for (let pass = 0; pass <= 6; pass++) {
  for (const expeditionPolicy of (pass % 2 ? policies.toReversed() : policies)) {
    const started = performance.now()
    const result = base.map(scenario => run(adventure, { ...scenario, expeditionPolicy }))
    const elapsed = performance.now() - started
    if (pass) times[expeditionPolicy].push(elapsed)
    measured[expeditionPolicy] = result
  }
}

function distribution(values) {
  if (!values.length) return { n: 0 }
  const total = values.reduce((a, b) => a + b, 0)
  return { n: values.length, total, mean: total / values.length, min: Math.min(...values), max: Math.max(...values) }
}

function metrics(results, time) {
  const ms = time.toSorted((a, b) => a - b)
  const beforeBoss = results.flatMap(result => result.beforeBoss ? [result.beforeBoss] : [])
  return {
    wins: results.filter(result => result.outcome === 'win').length, runs: results.length,
    outcomes: Object.fromEntries(Object.entries(Object.groupBy(results, result => result.outcome)).map(([key, group]) => [key, group.length])),
    beforeBoss: { hp: distribution(beforeBoss.map(health => health.hp)),
      percent: distribution(beforeBoss.map(health => 100 * health.hp / health.maxHp)) },
    finalDeck: distribution(results.map(result => result.deck)),
    rooms: distribution(results.map(result => result.rooms)),
    spentGold: distribution(results.map(result => result.gold.spent)),
    leftGold: distribution(results.map(result => result.gold.left)),
    purchases: distribution(results.map(result => result.purchases.total)),
    skippedRewards: distribution(results.map(result => result.skippedRewards.total)),
    cancelledQuotes: distribution(results.map(result => result.skippedRewards.purchase)),
    repeatedMapMoves: distribution(results.map(result => result.repeatedMapMoves)),
    terminalCycles: results.filter(result => result.outcome === 'cycle').length,
    ms: { samples: ms.length, median: (ms[2] + ms[3]) / 2, min: ms[0], max: ms.at(-1) },
  }
}

function faulty({ action, accepted }) {
  if (!action) return 'noAction'
  if (!accepted) return 'rejectedAction'
}

const issues = { legacy: {}, competent: {} }
const byRoomKind = { legacy: {}, competent: {} }
const totals = { legacy: 0, competent: 0 }
const issueExamples = {}
const replayLimit = Math.min(4, runs)
const snapshots = { compared: 0, disagreements: 0, categories: {}, examples: {} }
const alternatives = []
const pairedWins = { both: 0, legacyOnly: 0, competentOnly: 0, neither: 0 }
let roomsDiffer = 0
if (values.replays) await mkdir(values.replays, { recursive: true })

function add(counts, key) {
  counts[key] = (counts[key] ?? 0) + 1
}

for (const [index, scenario] of base.entries()) {
  const visited = {}
  for (const expeditionPolicy of policies) {
    const source = { kind: 'bot', seed: scenario.bot, strategy: scenario.strategy, combatPolicy: scenario.combatPolicy, expeditionPolicy }
    let recording
    let final
    let step = 0
    const inspection = run(adventure, { ...scenario, expeditionPolicy }, undefined, (config, initial) => {
      if (index < replayLimit) recording = recordReplay(config, initial, source, 'seeds')
      let previous = final = initial
      return (action, after) => {
        if (!previous.combat) {
          totals[expeditionPolicy]++
          const problem = dominated(observe(config, previous), action)
          if (problem) {
            add(issues[expeditionPolicy], problem)
            issueExamples[problem] ??= { ...scenario, expeditionPolicy, step, action }
          }
        }
        recording?.append(action, after)
        step++
        previous = final = after
      }
    })
    if (['invalid', 'stalled'].includes(inspection.outcome) && !final.combat) {
      totals[expeditionPolicy]++
      add(issues[expeditionPolicy], inspection.outcome === 'invalid' ? 'rejectedAction' : 'noAction')
    }
    visited[expeditionPolicy] = new Set(final.visited)
    for (const room of final.rooms) {
      if (visited[expeditionPolicy].has(room.id)) add(byRoomKind[expeditionPolicy], room.kind)
    }

    if (!recording) continue
    const replay = await recording.finish()
    const file = `${scenario.map}-${expeditionPolicy}.json`
    if (values.replays) await writeFile(join(values.replays, file), JSON.stringify(replay, null, 2) + '\n')
    const bots = policies.map(policy => makeBot('balanced', scenario.bot, { combatPolicy: 'planner', expeditionPolicy: policy }))
    const cardById = new Map(adventure.cards.map(card => [card.id, card]))
    const starters = adventure.starters.map(starter => ({ id: starter.id, cards: starter.cards.map(id => cardById.get(id)) }))
    let prefix = 0
    let branched = false
    await replayCommands(replay, undefined, (game, recordedAction) => {
      const currentStep = prefix++
      const view = observe(adventure, game)
      const context = { view, deck: view.deck.map(id => cardById.get(id)), starters: view.phase === 'setup' ? starters : [] }
      const [legacy, competent] = bots.map(choose => choose(context))
      if (view.combat) return
      const chosen = expeditionPolicy === 'legacy' ? legacy : competent
      if (JSON.stringify(chosen) !== JSON.stringify(recordedAction)) throw new Error(`Rozbieżność polityki w ${file} na kroku ${currentStep}`)
      snapshots.compared++
      if (JSON.stringify(legacy) === JSON.stringify(competent)) return
      snapshots.disagreements++
      const outcomes = [legacy, competent].map(action => {
        const after = action && act(adventure, game, action)
        return { action, accepted: !!after && after !== game, after }
      })
      const problems = outcomes.map(choice => faulty(choice) ?? dominated(view, choice.action))
      const category = outcomes.some(faulty) ? 'clearError'
        : problems.some(Boolean) ? 'dominated'
        : legacy.type === 'move' && competent.type === 'move'
          || legacy.type === 'takeCard' && competent.type === 'takeCard'
          || legacy.type === 'skipReward' || competent.type === 'skipReward'
          || legacy.type === 'visitShop' && competent.type === 'move' || legacy.type === 'move' && competent.type === 'visitShop'
          ? 'strategyDependent' : 'inconclusive'
      add(snapshots.categories, category)
      const example = { replay: file, step: currentStep, room: view.room.id, hp: view.hp, gold: view.gold,
        legacy, competent, problems }
      snapshots.examples[category] ??= example

      // Resolve one alternative first command per seed and then reuse the same
      // continuation policies. A true hidden future is used here, offline only.
      if (expeditionPolicy === 'legacy' && !branched && category === 'strategyDependent'
          && legacy.type !== 'start' && outcomes.every(choice => choice.accepted && !choice.after.combat)) {
        const onward = outcomes.map(({ after }) => {
          const result = run(adventure, { ...scenario, expeditionPolicy: 'competent' }, undefined, undefined, after)
          return { outcome: result.outcome, hp: result.hp, gold: result.gold.left, deck: result.deck, rooms: result.rooms }
        })
        alternatives.push({ ...example, legacyFirst: onward[0], competentFirst: onward[1] })
        branched = true
      }
    })
  }
  const oldWin = measured.legacy[index].outcome === 'win'
  const newWin = measured.competent[index].outcome === 'win'
  add(pairedWins, oldWin && newWin ? 'both' : oldWin ? 'legacyOnly' : newWin ? 'competentOnly' : 'neither')
  roomsDiffer += Number(visited.legacy.size !== visited.competent.size || [...visited.legacy].some(id => !visited.competent.has(id)))
}

console.log(JSON.stringify({
  adventure: { id: adventure.id, version: adventure.version }, runs, seed, combatPolicy: 'planner',
  pairedWins, roomsDiffer, policies: Object.fromEntries(policies.map(policy => [
    policy, { ...metrics(measured[policy], times[policy]), visitedByKind: byRoomKind[policy],
      decisionDiagnostics: { assessed: totals[policy], issues: issues[policy] } },
  ])), issueExamples, snapshots: { replayCount: replayLimit * 2, ...snapshots }, alternatives,
}, null, 2))
