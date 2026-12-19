import { summarize } from '../src/simulation/statistics.ts'
import type { ExperimentJob } from './experiment.ts'
import type { Run } from '../src/simulation/types'

export type Fields = Record<string, unknown>
export const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {}
export const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined
export const string = (value: unknown) => typeof value === 'string' ? value : undefined
export const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
export const sections = ['production', 'synthetic'] as const
const outcomes = ['win', 'defeat', 'stalled', 'cycle', 'limit', 'invalid']

export class ReportFormatError extends Error {}

export function readReport(value: unknown, filename: string) {
  const data = fields(value)
  const adventure = fields(data.adventure)
  const id = string(adventure.id)
  const version = number(adventure.version) ?? number(adventure.sourceVersion)
  if (!id || version === undefined) throw new ReportFormatError('Brak identyfikatora lub wersji wyprawy.')
  if (filename === 'summary.json') {
    const groups = sections.flatMap(section => Object.entries(fields(data[section])).map(([name, value]) => {
      const group = fields(value)
      const total = number(fields(group.all).simulations)
      const counts = fields(group.counts)
      const wins = number(counts.wins)
      const defeats = number(counts.defeats)
      const completed = number(counts.completed)
      if (![total, wins, defeats, completed].every(count => count !== undefined && Number.isSafeInteger(count) && count >= 0)
          || wins! + defeats! !== completed || completed! > total!) {
        throw new ReportFormatError('Niespójna liczebność grupy w raporcie jakości.')
      }
      return { section, name, key: section + '/' + name, total: total!, wins: wins!, defeats: defeats!, completed: completed!, group }
    }))
    if (data.schemaVersion !== 1 || (!groups.length && !string(fields(data.experiment).id))) throw new ReportFormatError('Nieobsługiwana wersja raportu jakości.')
    return { kind: 'quality' as const, id, version, groups, data, cardNames: undefined as Record<string, string> | undefined }
  }
  if (filename !== 'balance-report.json' || !['PASS', 'FAIL'].includes(String(data.status))
      || (number(fields(data.holdout).simulations) === undefined && !list(data.unresolved).length)) {
    throw new ReportFormatError('Nieobsługiwany format raportu balansu.')
  }
  return { kind: 'balance' as const, id, version, data, cardNames: undefined as Record<string, string> | undefined, details: undefined as BalanceDetails | undefined, detailStatus: undefined as string | undefined }
}

export type Report = ReturnType<typeof readReport>
export type Group = Extract<Report, { kind: 'quality' }>['groups'][number]

export function readRun(value: unknown): Run {
  const run = fields(value)
  const scenario = fields(run.scenario)
  if (!outcomes.includes(String(run.outcome)) || ![run.hp, run.turns, run.rooms, run.deck, run.visits, run.repeatedMapMoves,
    scenario.map, scenario.combat, scenario.bot].every(value => number(value) !== undefined)
    || !string(scenario.strategy) || !Array.isArray(run.fights)
    || ![run.cards, run.healing, run.quests, run.gold, run.purchases, run.skippedRewards, run.loot]
      .every(value => value && typeof value === 'object' && !Array.isArray(value))
    || !Array.isArray(run.modifiers)) throw new ReportFormatError('Niezgodny format zapisu symulacji.')
  return run as unknown as Run
}

export function histogram(values: number[], maxBins = 9) {
  if (!values.length) return []
  const min = values.reduce((low, value) => Math.min(low, value), Infinity)
  const max = values.reduce((high, value) => Math.max(high, value), -Infinity)
  const width = Math.max(1, Math.ceil((max - min + 1) / maxBins))
  const bins = Array.from({ length: Math.floor((max - min) / width) + 1 }, (_, index) => {
    const from = min + index * width
    return { from, to: Math.min(max, from + width - 1), count: 0 }
  })
  for (const value of values) bins[Math.floor((value - min) / width)].count++
  return bins
}

export function analyzeRuns(group: Group, runs: Run[], visited: { map: number; rooms: string[] }[] = []) {
  const completed = runs.filter(run => run.outcome === 'win' || run.outcome === 'defeat')
  if (runs.length !== group.total || completed.length !== group.completed
      || completed.filter(run => run.outcome === 'win').length !== group.wins) {
    throw new ReportFormatError('Liczebności w runs.jsonl różnią się od summary.json.')
  }
  const decks = new Map<number, { runs: number; wins: number }>()
  const repeatedMoves = new Map<number, number>()
  const policies = new Map<string, number>()
  for (const run of runs) {
    const { strategy, combatPolicy, expeditionPolicy, deckSize, map } = run.scenario
    const policy = [strategy, combatPolicy ?? 'domyślna', expeditionPolicy ?? 'domyślna', deckSize ?? '—'].join(' / ')
    policies.set(policy, (policies.get(policy) ?? 0) + 1)
    if (run.repeatedMapMoves > 0) repeatedMoves.set(map, run.repeatedMapMoves)
  }
  for (const run of completed) {
    const row = decks.get(run.deck) ?? { runs: 0, wins: 0 }
    row.runs++
    if (run.outcome === 'win') row.wins++
    decks.set(run.deck, row)
  }
  return {
    stats: summarize(completed),
    decks: [...decks].sort(([a], [b]) => a - b),
    policies: [...policies],
    repeatedMoves: [...repeatedMoves],
    visited,
    sampleSeeds: runs[0]?.scenario,
    charts: {
      hp: histogram(completed.map(run => run.hp)),
      beforeBoss: histogram(completed.flatMap(run => run.beforeBoss ? [run.beforeBoss.hp] : [])),
      turns: histogram(completed.map(run => run.turns)),
      rooms: histogram(completed.map(run => run.rooms)),
      deck: histogram(completed.map(run => run.deck)),
      damage: histogram(completed.map(run => run.fights.reduce((sum, fight) => sum + fight.hpLost, 0))),
    },
  }
}

export type RunAnalysis = ReturnType<typeof analyzeRuns>
export type CatalogEntry = { path: string; id?: string; version?: number; kind?: Report['kind']; problem?: string;
  name?: string; date?: string; verdict?: string; experiment?: ExperimentJob }
export type BalanceDetails = ReturnType<typeof summarize>
export type RunResponse = { analysis?: RunAnalysis; problem?: string }
