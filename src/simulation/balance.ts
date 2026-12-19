import { buildLayout } from '../generator/layout.ts'
import { rulesVersion } from '../engine/replay.ts'
import type { Adventure } from '../engine/types.ts'
import { resourceRisks } from '../validation/rewards.ts'
import { fixedDeckSize, run, scenarios } from './run.ts'
import { fightStats, headline, round, summarize, unexpected } from './statistics.ts'
import { defaultBounds, neutral, tuneAdventure, type Bounds, type Tuning } from './tuning.ts'
import { combatPolicies, deckSizes, expeditionPolicies, strategies, type CombatPolicy, type DeckSize,
  type ExpeditionPolicy, type Run, type Scenario } from './types.ts'

export interface BalanceSettings {
  trainRuns: number
  holdoutRuns: number
  deckRuns: number
  maxIterations: number
  validationSeeds: number
  trainSeed: number
  holdoutSeed: number
  winRate: [number, number]
  purchases: [number, number]
  maxDeckGap: number
  tuneEvents: boolean
  bounds: Bounds
  combatPolicy?: CombatPolicy
  expeditionPolicy?: ExpeditionPolicy
}

export const defaults: BalanceSettings = {
  trainRuns: 1000, holdoutRuns: 1000, deckRuns: 180, maxIterations: 6, validationSeeds: 128,
  trainSeed: 0, holdoutSeed: 100000010,
  winRate: [.4, .6], purchases: [1, 3.8], maxDeckGap: .25,
  tuneEvents: false, bounds: defaultBounds,
}
const competent = strategies.filter(strategy => strategy !== 'random')
const knobs = Object.keys(neutral) as (keyof Tuning)[]

export function settingsFrom(value: Partial<BalanceSettings> = {}) {
  const settings = { ...defaults, ...value, bounds: { ...defaultBounds, ...value.bounds } }
  for (const key of ['trainRuns', 'holdoutRuns', 'deckRuns', 'maxIterations', 'validationSeeds'] as const) {
    if (!Number.isSafeInteger(settings[key]) || settings[key] < 1) throw new Error(`Nieprawidłowa liczba: ${key}`)
  }
  if (settings.maxIterations > 30) throw new Error('Dopuszczalny limit balansowania to 30 iteracji.')
  for (const key of ['trainSeed', 'holdoutSeed'] as const) {
    if (!Number.isSafeInteger(settings[key]) || settings[key] < 0 || settings[key] > 0xffffffff) throw new Error(`Nieprawidłowy seed: ${key}`)
  }
  if (settings.combatPolicy !== undefined && !combatPolicies.includes(settings.combatPolicy)
      || settings.expeditionPolicy !== undefined && !expeditionPolicies.includes(settings.expeditionPolicy)) {
    throw new Error('Nieprawidłowa polityka bota w próbie balansu.')
  }
  for (const range of [settings.winRate, settings.purchases, ...Object.values(settings.bounds)]) {
    if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || range[0] > range[1]) {
      throw new Error('Nieprawidłowy zakres balansu.')
    }
  }
  if (settings.winRate[0] < 0 || settings.winRate[1] > 1 || settings.purchases[0] < 0
      || !Number.isFinite(settings.maxDeckGap) || settings.maxDeckGap < 0 || settings.maxDeckGap > 1) {
    throw new Error('Nieprawidłowy przedział docelowy.')
  }
  for (const knob of knobs) {
    const [min, max] = settings.bounds[knob]
    if (min < defaultBounds[knob][0] || max > defaultBounds[knob][1] || min > neutral[knob] || max < neutral[knob]
        || ((knob === 'attack' || knob === 'events') && (!Number.isInteger(min) || !Number.isInteger(max)))) {
      throw new Error(`Zakres korekty poza limitem albo bez wartości początkowej: ${knob}`)
    }
  }
  return settings
}

function profile(settings: BalanceSettings, difficulty: number, economy: number): Tuning {
  function scale(key: keyof Tuning, signal: number) {
    const [min, max] = settings.bounds[key]
    return round(neutral[key] + (signal < 0 ? neutral[key] - min : max - neutral[key]) * signal)
  }
  return {
    enemyHp: scale('enemyHp', difficulty),
    attack: Math.round(scale('attack', difficulty)),
    enemyEffects: scale('enemyEffects', difficulty * .6),
    healing: scale('healing', -difficulty * .9),
    cards: scale('cards', -difficulty * .64),
    price: scale('price', economy),
    gold: scale('gold', -economy * .65),
    events: settings.tuneEvents ? Math.round(scale('events', -difficulty)) : 0,
  }
}

function outside(value: number, [min, max]: [number, number]) {
  return Math.max(0, min - value, value - max)
}

function healthy(runs: Run[]) {
  return runs.filter(result => result.outcome === 'win' || result.outcome === 'defeat')
}

function evaluate(adventure: Adventure, plan: Scenario[]) {
  return plan.map(scenario => {
    try {
      return run(adventure, scenario)
    } catch (error) {
      throw new Error(`Seed mapy ${scenario.map}, walki ${scenario.combat}: ${error instanceof Error ? error.message : error}`)
    }
  })
}

function validate(adventure: Adventure, seeds: readonly Scenario[], count: number) {
  for (const { map } of seeds.slice(0, count)) {
    try {
      buildLayout(adventure, map)
    } catch (error) {
      throw new Error(`Seed mapy ${map}: ${error instanceof Error ? error.message : error}`)
    }
  }
}

export function balance(adventure: Adventure, settings: BalanceSettings) {
  const withPolicies = (plan: Scenario[]) => plan.map(scenario => scenario.strategy === 'random' ? scenario
    : { ...scenario, combatPolicy: settings.combatPolicy, expeditionPolicy: settings.expeditionPolicy })
  const holdout = withPolicies(scenarios(settings.holdoutSeed, settings.holdoutRuns))
  const train = withPolicies(scenarios(settings.trainSeed, settings.trainRuns, competent))
  const paired = withPolicies(scenarios((settings.holdoutSeed + settings.holdoutRuns) >>> 0, settings.deckRuns, competent))
  const seeds = new Set(train.map(scenario => scenario.map))
  if ([...holdout, ...paired].some(scenario => seeds.has(scenario.map))) throw new Error('Zbiory seedów kalibracji, weryfikacji i porównania talii muszą być rozłączne.')
  validate(adventure, scenarios(settings.trainSeed, settings.validationSeeds), settings.validationSeeds)

  const target = (settings.winRate[0] + settings.winRate[1]) / 2
  let difficulty = 0
  let economy = 0
  let low = -1
  let high = 1
  const iterations: { tuning: Tuning; difficulty: number; economy: number; winRate: number; purchases: number; unexpected: number }[] = []
  let winning: { candidate: Adventure; tuning: Tuning; score: number; results: Run[] } | undefined
  let baseline
  let trainCount = 0
  const tried = new Set<string>()
  for (let iteration = 0; iteration < settings.maxIterations; iteration++) {
    const tuning = profile(settings, difficulty, economy)
    const key = JSON.stringify(tuning)
    if (tried.has(key)) break
    tried.add(key)
    const candidate = tuneAdventure(adventure, tuning)
    const results = evaluate(candidate, train)
    trainCount += results.length
    const stats = headline(healthy(results))
    const anomalies = unexpected(results).length
    baseline ??= stats
    const purchaseScore = stats.economy.averagePurchasesWhenTradingAvailable
    iterations.push({ tuning, difficulty: round(difficulty), economy: round(economy), winRate: stats.winRate, purchases: purchaseScore, unexpected: anomalies })
    const score = Math.abs(stats.winRate - target) + outside(purchaseScore, settings.purchases) * .10 + anomalies
    if (!winning || score < winning.score) winning = { candidate, tuning, score, results }
    if (anomalies || (Math.abs(stats.winRate - target) < .024 && outside(purchaseScore, settings.purchases) === 0)) break
    if (purchaseScore < settings.purchases[0]) economy = Math.max(-1, economy - .3)
    else if (purchaseScore > settings.purchases[1]) economy = Math.min(1, economy + .3)
    if (stats.winRate > target) low = difficulty
    else high = difficulty
    if (Math.abs(stats.winRate - target) >= .024) difficulty = (low + high) / 2
  }

  const { candidate, tuning } = winning!
  validate(candidate, scenarios(settings.holdoutSeed, settings.validationSeeds), settings.validationSeeds)
  const evaluated = evaluate(candidate, holdout)
  const benchmarkLimit = candidate.rules.deck ? candidate.rules.deck.max ?? Infinity : 5
  const benchmark = deckSizes.filter(size => size <= benchmarkLimit).map(size => {
    const variant = fixedBenchmark(candidate, paired, size)
    return { size, stats: headline(healthy(variant)), runs: variant }
  })
  const holdoutCompetent = evaluated.filter(result => result.scenario.strategy !== 'random')
  const lateFights = healthy(holdoutCompetent).flatMap(result => result.fights).filter(fight => !fight.boss && fight.threat >= 10)
  const stats = summarize(healthy(holdoutCompetent))
  const anomalies = [...unexpected(winning!.results), ...unexpected(evaluated), ...benchmark.flatMap(entry => unexpected(entry.runs))]
  const unresolved: string[] = []
  if (outside(stats.winRate, settings.winRate)) unresolved.push('Odsetek zwycięstw kompetentnych strategii poza docelowym zakresem.')
  if (outside(stats.economy.averagePurchasesWhenTradingAvailable, settings.purchases)) unresolved.push('Średnia zakupów przy dostępności handlarza poza zakresem.')
  const deckRates = benchmark.map(entry => entry.stats.winRate)
  const deckGap = round(Math.max(...deckRates) - Math.min(...deckRates))
  if (deckGap > settings.maxDeckGap) unresolved.push('Duża różnica skuteczności między rozmiarami talii.')
  if (anomalies.length) unresolved.push('Symulacje wykryły zapętlenie, niedozwoloną akcję lub rozgrywkę bez rozstrzygnięcia.')

  const detected: string[] = []
  if (outside(baseline!.winRate, settings.winRate)) detected.push('Początkowy odsetek zwycięstw poza zakresem.')
  if (outside(baseline!.economy.averagePurchasesWhenTradingAvailable, settings.purchases)) detected.push('Początkowa średnia zakupów poza zakresem.')
  if (deckGap > settings.maxDeckGap) detected.push('Przewaga jednej z mierzonej wielkości talii.')
  const defeats = evaluated.filter(result => result.outcome === 'defeat')
  const examples = [...anomalies.slice(0, 8), ...defeats.slice(0, 5)].map(result => ({
    ...result.scenario, outcome: result.outcome, cause: result.cause,
  }))
  const report = {
    status: unresolved.length ? 'FAIL' : 'PASS',
    engineVersion: rulesVersion,
    adventure: { id: candidate.id, sourceVersion: adventure.version, version: candidate.version },
    simulations: trainCount + evaluated.length + benchmark.reduce((sum, entry) => sum + entry.runs.length, 0),
    sample: { training: trainCount, holdout: evaluated.length, competentHoldout: holdoutCompetent.length,
      benchmarkPerSize: settings.deckRuns, trainSeed: settings.trainSeed, holdoutSeed: settings.holdoutSeed,
      mapValidationPerProfile: settings.validationSeeds,
      policies: { combat: settings.combatPolicy ?? 'strategy-default', expedition: settings.expeditionPolicy ?? 'strategy-default' } },
    targets: { winRate: settings.winRate, purchases: settings.purchases, maxDeckGap: settings.maxDeckGap },
    baseline: baseline!,
    holdout: headline(healthy(holdoutCompetent)),
    lateFights: { ...fightStats(lateFights), turnsAtLeastSeven: lateFights.filter(fight => fight.turns >= 7).length },
    byStrategy: Object.fromEntries(Object.entries(summarize(healthy(evaluated)).byStrategy).map(([strategy, value]) => [
      strategy, { simulations: value.simulations, winRate: value.winRate, bossRate: value.bossRate },
    ])),
    decks: Object.fromEntries(benchmark.map(entry => [entry.size, {
      simulations: entry.stats.simulations, winRate: entry.stats.winRate, bossRate: entry.stats.bossRate,
      outcomes: entry.stats.outcomes, winInterval95: entry.stats.winInterval95,
      starters: fixedDeckSize(candidate, entry.size).starters.map(({ id, cards }) => ({ id, cards })),
      byStartingDeck: Object.fromEntries([...new Set(entry.runs.map(run => run.starter ?? 'unset'))].map(id => {
        const stats = headline(entry.runs.filter(run => (run.starter ?? 'unset') === id))
        return [id, { simulations: stats.simulations, outcomes: stats.outcomes }]
      })),
    }])),
    deckGap,
    adjustments: Object.fromEntries(knobs.filter(key => tuning[key] !== neutral[key]).map(key => [key, { from: neutral[key], to: tuning[key] }])),
    resourceCheck: { boundedEnergyDrawAndHealing: resourceRisks(candidate).length === 0, cycles: anomalies.filter(run => run.outcome === 'cycle').length },
    detected, unresolved, examples,
  }
  return { candidate, report, details: { iterations, holdout: stats, random: summarize(evaluated.filter(run => run.scenario.strategy === 'random')),
    decks: Object.fromEntries(benchmark.map(entry => [entry.size, summarize(healthy(entry.runs))])),
  } }
}

function fixedBenchmark(adventure: Adventure, plan: Scenario[], deckSize: DeckSize) {
  return evaluate(adventure, plan.map(scenario => ({ ...scenario, deckSize })))
}
