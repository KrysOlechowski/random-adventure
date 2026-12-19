import { describe, expect, it } from 'vitest'
import pumpsV7 from '../adventures/legacy/sluice-below-v7.json'
import { act } from '../src/engine/game'
import { recordReplay, replayCommands, type Replay } from '../src/engine/replay'
import { upgradeSave } from '../src/engine/save'
import type { Adventure, Game } from '../src/engine/types'
import { run } from '../src/simulation/run'
import { adventure, avoidableDefeat, winningActions } from './fixtures/avoidable-defeat'

const scenario = { map: 1280785754, combat: 2784433632, bot: 17, strategy: 'balanced' } as const
const archivedAdventure = pumpsV7 as unknown as Adventure

async function recorded(deckSize?: 4) {
  let recording!: ReturnType<typeof recordReplay>
  const states: Game[] = []
  const result = run(archivedAdventure, { ...scenario, deckSize }, undefined, (configuration, initial) => {
    recording = recordReplay(configuration, initial, { kind: 'bot', seed: scenario.bot, strategy: scenario.strategy, deckSize }, 'seeds')
    states.push(initial)
    return (action, after) => {
      recording.append(action, after)
      states.push(after)
    }
  })
  const replay: Replay = JSON.parse(JSON.stringify(await recording.finish()))
  return { replay, states, result }
}

describe('zapis i odtwarzanie komend', () => {
  it('odtwarza całą wyprawę i przerywa we wskazanym kroku walki lub nagrody', async () => {
    const { replay, states, result } = await recorded()
    expect(result.outcome).toBe('win')
    expect(await replayCommands(replay)).toEqual({ step: result.steps, total: result.steps, game: states.at(-1) })
    for (const step of [0, states.findIndex(game => game.phase === 'combat'), states.findIndex(game => game.phase === 'reward')]) {
      const prefix = await replayCommands(replay, step)
      expect(prefix.game).toEqual(states[step])
      const resumed: Game = JSON.parse(JSON.stringify(prefix.game))
      const remainder = replay.steps.slice(step).reduce((game, { action }) => act(archivedAdventure, game, action), resumed)
      expect(remainder).toEqual(states.at(-1))
    }
  })

  it('przechowuje efektywną konfigurację wariantu talii i seed bota', async () => {
    const { replay, states } = await recorded(4)
    expect(replay.adventure.configuration.rules.deck).toMatchObject({ min: 4, max: 4 })
    expect(replay.source).toMatchObject({ kind: 'bot', seed: 17, deckSize: 4 })
    expect((await replayCommands(replay)).game).toEqual(states.at(-1))
  })

  it('wskazuje pierwszą rozbieżność stanu, nielegalną komendę i złą kolejność', async () => {
    const { replay } = await recorded()
    const changed = structuredClone(replay)
    changed.steps[2].checksum = 'inna'
    changed.steps[5].checksum = 'inna'
    await expect(replayCommands(changed)).rejects.toMatchObject({ step: 3, message: expect.stringContaining('Rozbieżność stanu') })
    await expect(replayCommands(changed, 2)).resolves.toMatchObject({ step: 2 })
    changed.steps[2].action = { type: 'move', room: 'missing' }
    await expect(replayCommands(changed)).rejects.toMatchObject({ step: 3, message: expect.stringContaining('Odrzucona komenda') })
    changed.steps[2].step = 4
    await expect(replayCommands(changed)).rejects.toMatchObject({ step: 3, message: expect.stringContaining('numer kroku') })
  })

  it('odrzuca nieobsługiwane wersje, zmienioną konfigurację i różne seedy', async () => {
    const { replay } = await recorded()
    await expect(replayCommands({ ...replay, formatVersion: 999 })).rejects.toMatchObject({ step: 0 })
    await expect(replayCommands({ ...replay, rulesVersion: 999 })).rejects.toMatchObject({ step: 0 })
    await expect(replayCommands({ ...replay, adventure: { ...replay.adventure, version: 999 } })).rejects.toMatchObject({ step: 0 })
    const changed = structuredClone(replay)
    changed.adventure.configuration.rules.energy++
    await expect(replayCommands(changed)).rejects.toMatchObject({ step: 0, message: expect.stringContaining('Konfiguracja') })
    changed.adventure.configuration.rules.energy--
    if (changed.start.kind === 'seeds') changed.start.seeds.combat++
    await expect(replayCommands(changed)).rejects.toMatchObject({ step: 0, message: expect.stringContaining('stanu początkowego') })
    await expect(replayCommands(replay, replay.steps.length + 1)).rejects.toMatchObject({ step: 0 })
  })

  it('wygrywa przypadek diagnostyczny dwoma atakami i odtwarza go z migawki walki', async () => {
    let game = avoidableDefeat()
    const recording = recordReplay(adventure, game, { kind: 'diagnostic' })
    for (const action of winningActions) {
      game = act(adventure, game, action)
      recording.append(action, game)
    }
    const replay = JSON.parse(JSON.stringify(await recording.finish()))
    expect(await replayCommands(replay, 1)).toMatchObject({ game: { phase: 'combat', combat: { energy: 1 } } })
    expect(game).toMatchObject({ phase: 'reward', hp: 3 })
    expect((await replayCommands(replay)).game).toEqual(game)
  })

  it('migruje dawny format pojedynczego przeciwnika na generycznych danych', () => {
    const game = avoidableDefeat()
    const { foes: [foe], ...combat } = game.combat!
    const old = { game: { ...game, combat: { ...combat, enemy: foe.enemy, enemyHp: foe.hp, enemyBlock: foe.block,
      intent: foe.enemy.intents[0], intentIndex: foe.intentIndex, secondPhase: foe.secondPhase } } }
    expect(upgradeSave(old, 1)).toMatchObject({ game: { hp: game.hp, equipment: {}, reward: null,
      combat: { target: 0, gold: foe.enemy.gold, foes: [foe] } } })
  })
})
