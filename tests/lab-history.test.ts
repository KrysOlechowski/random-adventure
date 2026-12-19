import { describe, expect, it } from 'vitest'
import { aggregate, commonHistogram, paired, seedOverlap, variant, type ExperimentReport, type Trial } from '../balance-lab/history-data'

const trial = (map: number, outcome: Trial['outcome'], hp: number, combat = 17): Trial => ({
  seed: { map, combat, bot: 20 }, outcome, values: { hpAtEnd: hp }, fightTurns: [hp],
})
const report = (rows?: Trial[]): ExperimentReport => ({
  adventure: { id: 'test', version: 1 }, production: {},
  experiment: { seedTriples: rows?.map(row => row.seed) } as ExperimentReport['experiment'],
  experimentTrials: rows && { [variant]: rows },
})

describe('porównanie historii', () => {
  it('paruje pełne trójki niezależnie od kolejności i wyłącza anomalie oraz duplikaty', () => {
    const base = report([trial(1, 'win', 10), trial(2, 'defeat', 0), trial(3, 'cycle', 20),
      trial(4, 'win', 3), trial(4, 'win', 3), trial(5, 'win', 8)])
    const other = report([trial(5, 'win', 2, 18), trial(4, 'win', 3), trial(2, 'win', 5),
      trial(3, 'defeat', 0), trial(1, 'win', 12)])
    const result = paired(base, other)
    expect(seedOverlap(base, other)).toMatchObject({ shared: 4, same: false })
    expect(result).toMatchObject({ shared: 3, complete: 2, bothWin: 1, bothDefeat: 0, baseWin: 0, otherWin: 1,
      deltas: [{ label: 'Końcowe PŻ', n: 2, mean: 3.5, median: 3.5 }] })
  })

  it('odróżnia brak danych od zera i liczy histogramy w tych samych przedziałach', () => {
    const base = report([trial(1, 'defeat', 0), trial(2, 'win', 2)])
    const other = report([trial(3, 'win', 2)])
    const legacy = report()
    expect(paired(base, legacy)).toHaveProperty('reason')
    expect(paired(base, other)).toHaveProperty('reason')
    expect(aggregate(legacy, 'win').value).toBeUndefined()
    expect(commonHistogram([base, other, legacy], 'hpAtEnd').bins).toEqual([
      { from: 0, to: 0, counts: [1, 0, undefined] },
      { from: 1, to: 1, counts: [0, 0, undefined] },
      { from: 2, to: 2, counts: [1, 1, undefined] },
    ])
  })
})
