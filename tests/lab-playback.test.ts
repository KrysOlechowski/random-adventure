import { describe, expect, it } from 'vitest'
import { frame, inspectDecision, preparePlayback, reconstruct } from '../balance-lab/playback-data'
import { compactTrial } from '../balance-lab/history-data'
import { act } from '../src/engine/game'
import { recordReplay, replayCommands, rulesVersion } from '../src/engine/replay'
import { run } from '../src/simulation/run'
import { adventure, avoidableDefeat } from './fixtures/avoidable-defeat'

const scenario = { map: 1280785754, combat: 2784433632, bot: 17, strategy: 'balanced',
  combatPolicy: 'greedy', expeditionPolicy: 'legacy' } as const

describe('odtwarzanie Balance Lab', () => {
  it('weryfikuje 87 komend i zachowuje zgodność klatek ze stanem replay', async () => {
    const expected = compactTrial(run(adventure, scenario))
    const { tape, comparison } = await reconstruct({ config: adventure, scenario, expected, engineVersion: rulesVersion })
    expect(comparison).toEqual({ hasExpected: true, differences: [], engineKnown: true })
    expect(tape.steps).toHaveLength(87)
    const result = await preparePlayback({ kind: 'original', title: 'Próba', data: tape })
    for (const step of [0, 3, 43, 87]) {
      const prefix = await replayCommands(tape, step)
      expect(result.states[step]).toEqual(prefix.game)
      expect(frame(result, step).view.hp).toBe(prefix.game.hp)
    }
    expect(result.timeline.some(row => row.mark === 'boss')).toBe(true)
    const broken = structuredClone(tape)
    broken.steps[9].checksum = 'niezgodna'
    await expect(preparePlayback({ kind: 'original', title: '', data: broken })).rejects.toMatchObject({ step: 10 })
    const changed = await reconstruct({ config: adventure, scenario, expected: { ...expected, outcome: 'defeat' } })
    expect(changed.comparison.differences).toContain('wynik rozgrywki')
  })

  it('oddziela decyzję gracza od rzeczywistej propozycji planera i audytu', async () => {
    const initial = avoidableDefeat()
    const command = { type: 'endTurn' } as const
    const recording = recordReplay(adventure, initial, { kind: 'player' })
    recording.append(command, act(adventure, initial, command))
    const result = await preparePlayback({ kind: 'original', title: '', data: await recording.finish() })
    expect(result.states[1].phase).toBe('defeat')
    expect(inspectDecision(result, 0)).toMatchObject({
      original: 'Zakończ turę', same: false, fresh: true,
      plan: { alternatives: expect.arrayContaining([expect.objectContaining({ outcome: 'win', hp: 3 })]) },
      audit: { certified: true },
    })
    expect(result.states[1].phase).toBe('defeat')
  })
})
