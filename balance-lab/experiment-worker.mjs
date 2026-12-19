import { parentPort, workerData } from 'node:worker_threads'
import { run, scenarios } from '../src/simulation/run.ts'
import { round } from '../src/simulation/statistics.ts'
import { describeRuns, monitor } from '../scripts/quality-experiments.mjs'
import { compactTrial } from './history-data.ts'
import { analyzeRuns, readReport } from './report.ts'

const { base, variant, metadata, cancellation } = workerData
const { input, policies, total } = metadata
const cancel = new Int32Array(cancellation)
const started = performance.now()
const seeds = metadata.seedTriples ?? scenarios(input.seed, input.trials, [input.strategy])
const plan = seeds.map(({ map, combat, bot }) => ({ map, combat, bot, strategy: input.strategy, ...policies }))
const definitions = input.compare ? [['Bazowa', base], ['Eksperymentalna', variant]] : [['Eksperymentalna', variant]]
const rows = new Map(definitions.map(([label]) => [label, []]))
const runtimes = new Map(definitions.map(([label]) => [label, 0]))
let completed = 0
let nextProgress = 0
let error

function execute(adventure, scenario) {
  let observation
  const result = run(adventure, scenario, undefined, (config, initial) => {
    observation = monitor(config, scenario, initial)
    return observation.update
  })
  return { result, ...observation.finish() }
}

function comparison(baseRows, variantRows) {
  const clean = run => run.outcome === 'win' || run.outcome === 'defeat'
  const baseline = baseRows.map(row => row.result)
  const experimental = variantRows.map(row => row.result)
  const keys = baseline.map((_, index) => index).filter(index => clean(baseline[index]) && clean(experimental[index]))
  const paired = [baseline, experimental].map(series => keys.map(index => series[index]))
  const mean = values => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : undefined
  function measure(metric, get, { rate, count, source = paired } = {}) {
    const [a, b] = source.map(series => series.flatMap(run => get(run) ?? []))
    const [base, variant] = [a, b].map(values => count ? values.reduce((sum, value) => sum + value, 0) : mean(values))
    return { metric, base, variant, rate, baseN: a.length, variantN: b.length,
      delta: base === undefined || variant === undefined ? undefined : round(variant - base) }
  }
  const bossPairs = paired[0].map((_, index) => index).filter(index => paired.every(series => series[index].beforeBoss))
  return [
    measure('Wygrywalność', run => Number(run.outcome === 'win'), { rate: true }),
    measure('PŻ przed bossem', run => run.beforeBoss.hp, { source: paired.map(series => bossPairs.map(index => series[index])) }),
    measure('Końcowe PŻ', run => run.hp),
    measure('Walki', run => run.fights.length),
    measure('Zakończone tury', run => run.turns),
    measure('Zdrowie po walce', run => run.fights.flatMap(fight => fight.hpAfter ?? [])),
    measure('Utrata PŻ', run => run.fights.reduce((damage, fight) => damage + fight.hpLost, 0)),
    measure('Rozmiar końcowej talii', run => run.deck),
    measure('Zdobyte złoto', run => run.gold.earned),
    measure('Wydane złoto', run => run.gold.spent),
    measure('Zakupy', run => run.purchases.total),
    measure('Odwiedzone miejsca', run => run.rooms),
    ...(base.upgrades || variant.upgrades ? [
      measure('Oferty ulepszeń', run => run.upgrades?.offered ?? 0),
      measure('Wykorzystane ulepszenia', run => run.upgrades?.applied.length ?? 0),
      measure('Złoto wydane na ulepszenia', run => run.upgrades?.spent ?? 0),
    ] : []),
    measure('Anomalie techniczne', run => Number(!clean(run)), { count: true, source: [baseline, experimental] }),
  ]
}

try {
  runPlan: for (const scenario of plan) {
    for (const [label, adventure] of definitions) {
      if (Atomics.load(cancel, 0)) break runPlan
      const time = performance.now()
      rows.get(label).push(execute(adventure, scenario))
      runtimes.set(label, runtimes.get(label) + performance.now() - time)
      completed++
      if (performance.now() >= nextProgress || completed === total) {
        parentPort.postMessage({ type: 'progress', completed })
        nextProgress = performance.now() + 50
      }
    }
  }
} catch (cause) {
  error = cause instanceof Error ? cause.message : 'Błąd symulacji.'
}

const status = error ? 'failed' : completed === total ? 'completed' : 'cancelled'
const production = Object.fromEntries([...rows].flatMap(([label, trials]) => trials.length
  ? [[label, { ...describeRuns(trials), elapsedMs: Math.round(runtimes.get(label)) }]] : []))
const document = {
  schemaVersion: 1, adventure: { id: base.id, version: base.version, title: base.title },
  node: process.version, seeds: { production: { start: input.seed, count: input.trials } },
  production, elapsedMs: Math.round(performance.now() - started), runCount: completed,
  experiment: { ...metadata, status, completed, error,
    seedTriples: plan.map(({ map, combat, bot }) => ({ map, combat, bot })),
    ...(input.compare && status === 'completed' && { comparison: comparison(rows.get('Bazowa'), rows.get('Eksperymentalna')) }) },
}
const report = readReport(document, 'summary.json')
document.experimentAnalysis = Object.fromEntries(report.groups.map(group => {
  const trials = rows.get(group.name)
  const samples = trials.slice(0, 8).map(row => ({ map: row.result.scenario.map, rooms: row.rooms }))
  return [group.key, analyzeRuns(group, trials.map(row => row.result), samples)]
}))
document.experimentTrials = Object.fromEntries([...rows].map(([label, trials]) =>
  [label, trials.map(row => {
    const diagnostics = ['worseGearQuote', 'paidHealingCoveredByFreeSource', 'moreExpensiveFullHealing',
      'worseGearEquipped', 'avoidableTrapCost'].filter(key => row.counters[key] > 0)
    return { ...compactTrial(row.result), diagnostics }
  })]))
document.elapsedMs = Math.round(performance.now() - started)
document.experiment.elapsedMs = document.elapsedMs
parentPort.postMessage({ type: 'finished', document })
