import { describe, expect, it } from 'vitest'
import { analyzeRuns, histogram, readReport, ReportFormatError } from '../balance-lab/report'
import { headline } from '../src/simulation/statistics'
import { run } from '../src/simulation/run'
import { defaultAdventure } from '../src/worlds'

describe('raporty Balance Lab', () => {
  it('grupuje całkowite wartości w zakresie bez utraty prób lub ukrywania zera', () => {
    expect(histogram([])).toEqual([])
    expect(histogram([0, 0, 3], 3)).toEqual([
      { from: 0, to: 1, count: 2 },
      { from: 2, to: 3, count: 1 },
    ])
    expect(histogram([0, 3])).toEqual([0, 1, 2, 3].map(from => ({ from, to: from, count: Number(from === 0 || from === 3) })))
  })

  it('oddziela serie, waliduje liczebności i wyklucza anomalię z rozkładów', () => {
    const runResult = run(defaultAdventure, { strategy: 'balanced', map: 830500, combat: 2377824373, bot: 571373983 })
    const runs = [runResult, { ...runResult, outcome: 'cycle' as const }]
    const stats = headline([runResult])
    const wins = stats.outcomes.win ?? 0
    const group = { all: headline(runs), completed: stats, counts: { wins, defeats: 1 - wins, completed: 1 } }
    const document = { schemaVersion: 1, adventure: { id: 'sluice-below', version: 2 },
      production: { sample: group }, synthetic: { sample: group } }
    const report = readReport(document, 'summary.json')
    if (report.kind !== 'quality') throw new Error('Oczekiwano raportu 3C')
    expect(report.groups.map(row => row.key)).toEqual(['production/sample', 'synthetic/sample'])
    const analysis = analyzeRuns(report.groups[0], runs)
    expect(analysis.stats.simulations).toBe(1)
    expect(analysis.charts.hp).toEqual([{ from: runResult.hp, to: runResult.hp, count: 1 }])
    expect(analysis.decks).toEqual([[runResult.deck, { runs: 1, wins }]])
    expect(() => analyzeRuns(report.groups[0], [runResult])).toThrow(ReportFormatError)
    expect(() => readReport({ ...document, schemaVersion: 2 }, 'summary.json')).toThrow(ReportFormatError)
  })

  it('rozpoznaje nieukończony prepare z informacją o błędzie wykonania', () => {
    const report = readReport({ status: 'FAIL', adventure: { id: 'sluice-below', sourceVersion: 2 },
      unresolved: ['Niedostępna konfiguracja.'] }, 'balance-report.json')
    expect(report.kind).toBe('balance')
    expect(report.data.holdout).toBeUndefined()
  })
})
