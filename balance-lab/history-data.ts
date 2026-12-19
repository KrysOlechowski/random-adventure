import { fields, number, type Fields } from './report.ts'
import type { ExperimentInput, ExperimentJob } from './experiment.ts'
import type { Run } from '../src/simulation/types.ts'

export type Triple = Pick<Run['scenario'], 'map' | 'combat' | 'bot'>
export const seedKey = ({ map, combat, bot }: Triple) => [map, combat, bot].join('/')
export type Trial = { seed: Triple; outcome: Run['outcome']; values: Record<string, number>; fightTurns: number[]; diagnostics?: string[] }
export type HistoryEntry = ExperimentJob & {
  adventure: { id: string; version: number; title?: string }; input: ExperimentInput; note?: string
  completedVariant?: number; winRate?: number; changed?: { key: string; label: string; base: number; value: number }[]
  policies: { combatPolicy?: string; expeditionPolicy?: string }; engineVersion?: number
}
export type ExperimentReport = {
  adventure: HistoryEntry['adventure']; production: Record<string, Fields>
  experiment: HistoryEntry & { seedTriples?: Triple[]; effective?: unknown }
  experimentTrials?: Record<string, Trial[]>
}
export const variant = 'Eksperymentalna'

export function compactTrial(run: Run): Trial {
  const { map, combat, bot } = run.scenario
  const { beforeBoss, gold, purchases, fights } = run
  const fightTurns = fights.map(fight => fight.turns)
  return { seed: { map, combat, bot }, outcome: run.outcome, fightTurns, values: {
    ...(beforeBoss && { hpBeforeBoss: beforeBoss.hp }), hpAtEnd: run.hp, fights: fights.length,
    ...(fights.length && { fightTurns: fightTurns.reduce((a, b) => a + b, 0) / fights.length }),
    damage: fights.reduce((sum, fight) => sum + fight.hpLost, 0),
    endedTurns: run.turns, cards: run.deck, goldEarned: gold.earned, goldSpent: gold.spent, goldLeft: gold.left,
    purchases: purchases.total, rooms: run.rooms,
  } }
}

export const metrics = [
  ['win', 'Wygrywalność', 'rate'], ['hpBeforeBoss', 'PŻ przed bossem'], ['hpAtEnd', 'Końcowe PŻ'],
  ['fights', 'Walki na wyprawę'], ['fightTurns', 'Tury na walkę'], ['damage', 'Utrata PŻ w walce na wyprawę'],
  ['endedTurns', 'Zakończone tury na wyprawę'], ['cards', 'Rozmiar końcowej talii'],
  ['goldEarned', 'Zdobyte złoto'], ['goldSpent', 'Wydane złoto'], ['goldLeft', 'Pozostałe złoto'],
  ['purchases', 'Zakupy'], ['rooms', 'Odwiedzone miejsca'], ['anomalies', 'Anomalie techniczne', 'count'],
  ['planning', 'Limit planera', 'rate'],
] as const
export const distributionKeys = ['hpBeforeBoss', 'hpAtEnd', 'fightTurns', 'endedTurns', 'cards', 'goldSpent', 'goldLeft']
const clean = (trial: Trial) => trial.outcome === 'win' || trial.outcome === 'defeat'
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export function aggregate(report: ExperimentReport, key: string): { value?: number; n?: number } {
  const group = fields(report.production[variant])
  const stats = fields(group.completed)
  const fights = fields(stats.fights)
  const economy = fields(stats.economy)
  const dist = fields(fields(group.distributions)[key])
  const n = number(stats.simulations)
  const total = number(fields(group.all).simulations)
  const size = number(fights.fights)
  const planning = fields(fields(group.all).planning)
  if (key === 'win') return { value: n ? number(stats.winRate) : undefined, n }
  if (key === 'anomalies') return { value: total === undefined || n === undefined ? undefined : total - n, n: total }
  if (key === 'planning') return { value: number(planning.limitedRate), n: number(planning.decisions) }
  if (key === 'fights') return { value: n && size !== undefined ? size / n : undefined, n }
  if (key === 'fightTurns') return { value: size ? number(fights.averageTurns) : undefined, n: size }
  if (key === 'goldEarned') return { value: n ? number(economy.averageGoldEarned) : undefined, n }
  return { value: number(dist.mean), n: number(dist.n) }
}

export function seedOverlap(a: ExperimentReport, b: ExperimentReport) {
  if (!a.experiment.seedTriples || !b.experiment.seedTriples) return undefined
  const left = new Set(a.experiment.seedTriples.map(seedKey))
  const right = new Set(b.experiment.seedTriples.map(seedKey))
  const shared = [...left].filter(key => right.has(key)).length
  return { shared, left: left.size, right: right.size, same: shared === left.size && shared === right.size }
}

function uniqueTrials(trials: Trial[]) {
  const index = new Map<string, Trial | null>()
  for (const trial of trials) {
    const key = seedKey(trial.seed)
    index.set(key, index.has(key) ? null : trial)
  }
  return index
}

export function paired(a: ExperimentReport, b: ExperimentReport) {
  if (a.adventure.id !== b.adventure.id) return { reason: 'Różne wyprawy.' } as const
  const left = a.experimentTrials?.[variant]
  const right = b.experimentTrials?.[variant]
  if (!left || !right) return { reason: 'Brak wyników jednostkowych co najmniej jednego raportu.' } as const
  const target = uniqueTrials(right)
  const matches = [...uniqueTrials(left)].flatMap(([key, base]) => {
    const other = target.get(key)
    return base && other ? [[base, other] as const] : []
  })
  if (!matches.length) return { reason: 'Brak wspólnych jednoznacznych trójek seedów w wykonanych wyprawach.' } as const
  const complete = matches.filter(([base, other]) => clean(base) && clean(other))
  const count = (x: string, y: string) => complete.filter(([a, b]) => a.outcome === x && b.outcome === y).length
  return { shared: matches.length, complete: complete.length, bothWin: count('win', 'win'), bothDefeat: count('defeat', 'defeat'),
    baseWin: count('win', 'defeat'), otherWin: count('defeat', 'win'),
    deltas: metrics.flatMap(([key, label]) => {
      const differences = complete.flatMap(([a, b]) => {
        const first = number(a.values[key])
        const second = number(b.values[key])
        return first === undefined || second === undefined ? [] : [second - first]
      })
      return differences.length ? [{ label, n: differences.length, mean: mean(differences), median: median(differences) }] : []
    }),
  } as const
}

export function commonHistogram(reports: ExperimentReport[], key: string) {
  const series = reports.map(report => report.experimentTrials?.[variant]?.filter(clean).flatMap(trial =>
    key === 'fightTurns' ? trial.fightTurns : trial.values[key] === undefined ? [] : [trial.values[key]]))
  const values = series.flatMap(points => points ?? [])
  if (!values.length) return { bins: [], series }
  const min = values.reduce((a, b) => Math.min(a, b), Infinity)
  const max = values.reduce((a, b) => Math.max(a, b), -Infinity)
  const width = Math.max(1, Math.ceil((max - min + 1) / 10))
  return { series, bins: Array.from({ length: Math.floor((max - min) / width) + 1 }, (_, index) => {
    const from = min + index * width
    const to = Math.min(max, from + width - 1)
    return { from, to, counts: series.map(points => points?.filter(value => value >= from && value <= to).length) }
  }) }
}

export function compareConfigurations(a: ExperimentReport, b: ExperimentReport) {
  const first = a.experiment
  const second = b.experiment
  const differences: [string, string, string][] = []
  const add = (label: string, a: unknown, b: unknown, unknown = false) => {
    if (a !== b || unknown) differences.push([label, String(a ?? 'brak danych'), String(b ?? 'brak danych')])
  }
  add('Wyprawa', a.adventure.id, b.adventure.id)
  add('Wersja wyprawy', a.adventure.version, b.adventure.version)
  add('Wersja reguł silnika', first.engineVersion, second.engineVersion, first.engineVersion === undefined || second.engineVersion === undefined)
  add('Strategia', first.input.strategy, second.input.strategy)
  add('Polityka walki', first.policies?.combatPolicy ?? (first.input.strategy === 'random' ? 'losowa' : undefined),
    second.policies?.combatPolicy ?? (second.input.strategy === 'random' ? 'losowa' : undefined))
  add('Polityka eksploracji', first.policies?.expeditionPolicy, second.policies?.expeditionPolicy)
  add('Zaplanowane symulacje na wariant', first.input.trials, second.input.trials)
  add('Wykonane symulacje wariantu', fields(fields(a.production[variant]).all).simulations, fields(fields(b.production[variant]).all).simulations)
  add('Status zadania', first.status, second.status)
  for (const change of new Map([...(first.changed ?? []), ...(second.changed ?? [])].map(change => [change.key, change])).values()) {
    const from = first.changed?.find(item => item.key === change.key)
    const to = second.changed?.find(item => item.key === change.key)
    add(change.label, from?.value ?? 'domyślna', to?.value ?? 'domyślna')
  }
  const hasEffective = Boolean(first.effective && second.effective)
  const effective: [string, string, string][] = []
  function compareValues(a: unknown, b: unknown, path: string) {
    if (a === b) return
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const left = a as Fields
      const right = b as Fields
      const keys = new Set([...Object.keys(left), ...Object.keys(right)])
      for (const key of keys) compareValues(left[key], right[key], path ? path + '.' + key : key)
      return
    }
    const display = (value: unknown) => value === undefined ? '—' : JSON.stringify(value)
    effective.push([path, display(a), display(b)])
  }
  if (hasEffective) compareValues(first.effective, second.effective, '')
  return { differences, effective, hasEffective }
}
