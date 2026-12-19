import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { applyOverrides } from '../balance-lab/experiment.ts'
import { run, scenarios } from '../src/simulation/run.ts'
import { round, summarize, unexpected } from '../src/simulation/statistics.ts'
import { strategies } from '../src/simulation/types.ts'
import { rulesVersion } from '../src/engine/replay.ts'

const { values } = parseArgs({ options: {
  file: { type: 'string', default: 'adventures/sluice-below.json' },
  runs: { type: 'string', default: '32' },
  seed: { type: 'string', default: '830500' },
} })
const runs = Number(values.runs)
const seed = Number(values.seed)
if (!/^\d+$/.test(values.runs) || runs < 1 || runs > 128 || !/^\d+$/.test(values.seed) || seed > 0x100000000 - runs) {
  throw new Error('Oczekiwano od 1 do 128 wypraw i zakresu seedów mieszczącego się w 32 bitach.')
}
const adventure = JSON.parse(await readFile(values.file, 'utf8'))
if (!adventure.upgrades || adventure.upgrades.enabled === false) throw new Error('Wyprawa musi mieć włączoną bibliotekę ulepszeń.')
const limits = [0, 1, 2, 3]
const variants = limits.map(upgradeLimit => applyOverrides(adventure, { upgradeLimit }))
const active = scenarios(seed, runs, ['balanced']).map(scenario => ({ ...scenario, combatPolicy: 'planner', expeditionPolicy: 'competent' }))
const perf = limits.map(() => [])
const observed = []
for (let pass = 0; pass <= 6; pass++) {
  for (const limit of (pass % 2 ? limits.toReversed() : limits)) {
    const start = performance.now()
    const sample = active.map(scenario => run(variants[limit], scenario))
    if (pass) perf[limit].push(performance.now() - start)
    observed[limit] = sample
  }
}

const mean = values => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
function describe(results) {
  const aggregate = summarize(results)
  const ranked = Object.entries(aggregate.cards).filter(([, details]) => details.uses > 0).sort(([, a], [, b]) => b.uses - a.uses)
  const plays = ranked.reduce((sum, [, details]) => sum + details.uses, 0)
  return {
    wins: results.filter(run => run.outcome === 'win').length, outcomes: aggregate.outcomes,
    fights: aggregate.fights, hpBeforeBoss: mean(results.flatMap(run => run.beforeBoss ? [run.beforeBoss.hp] : [])),
    hpAtEnd: mean(results.map(run => run.hp)), deck: mean(results.map(run => run.deck)),
    distinctCards: ranked.length, distinctCardsPerRun: mean(results.map(run => Object.values(run.cards).filter(card => card.uses).length)),
    mostPlayed: ranked.slice(0, 3).map(([id, details]) => ({ id, plays: details.uses, share: round(details.uses / plays),
      available: details.available, playRate: details.playRate })),
    topThreeShare: plays ? round(ranked.slice(0, 3).reduce((sum, [, details]) => sum + details.uses, 0) / plays) : 0,
    skippedCardRewards: results.reduce((sum, run) => sum + run.skippedRewards.card, 0), cardRewards: aggregate.cardRewards,
    earned: aggregate.economy.averageGoldEarned, spent: aggregate.economy.averageGoldSpent,
    upgrades: aggregate.upgrades, anomalies: unexpected(results).map(({ scenario, cause, outcome }) => ({ scenario, cause, outcome })),
  }
}

function allocation(direction) {
  return ({ view }, decision) => {
    if (view.reward?.kind !== 'upgrade') return
    const levels = new Map(view.reward.copies.map(copy => [copy.key, copy.upgrades.length]))
    const useful = decision.options.filter(option => option.action.type === 'upgradeCard' && option.score > 0)
    return useful.sort((a, b) => direction * (levels.get(a.action.key) - levels.get(b.action.key)) || b.score - a.score)[0]?.action
  }
}

const byLimit = variants.map((variant, limit) => {
  const samples = perf[limit].toSorted((a, b) => a - b)
  const otherProfiles = Object.fromEntries(strategies.filter(strategy => strategy !== 'balanced').map(strategy => {
    const trials = active.map(({ map, combat, bot }) => run(variant, { map, combat, bot, strategy }))
    return [strategy, { outcomes: summarize(trials).outcomes, anomalies: unexpected(trials).length }]
  }))
  return { limit, ...describe(observed[limit]), medianMs: round((samples[2] + samples[3]) / 2), otherProfiles }
})
const policies = Object.fromEntries([['concentrate', -1], ['spread', 1]].map(([label, direction]) => [label,
  describe(active.map(scenario => run(variants[3], scenario, undefined, undefined, undefined, { expeditionChoice: allocation(direction) })))]))
console.log(JSON.stringify({ adventure: { id: adventure.id, version: adventure.version }, engineVersion: rulesVersion,
  runs, seed, byLimit, policies }, null, 2))
if (byLimit.some(row => row.anomalies.length || Object.values(row.otherProfiles).some(profile => profile.anomalies))
  || Object.values(policies).some(row => row.anomalies.length)) process.exitCode = 1
