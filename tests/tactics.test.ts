import { expect, it } from 'vitest'
import definition from '../adventures/legacy/sluice-below-v6.json'
import { act, createGame, observe } from '../src/engine/game'
import { startCombat } from '../src/engine/combat'
import { next } from '../src/engine/random'
import { recordReplay, replayCommands } from '../src/engine/replay'
import type { Adventure, Intent, Game } from '../src/engine/types'
import { planTurn } from '../src/simulation/turn-planner'

const pumps = definition as unknown as Adventure

function battle(chapter: string, deck: string[]) {
  const initial = createGame(pumps, { map: 45, combat: 17 })
  const room = initial.rooms.find(room => room.chapter === chapter)!
  const game = { ...initial, roomId: room.id, phase: 'combat' as const, deck }
  return { ...game, ...startCombat(pumps, game, room, { bossHp: 0, enemyAttack: 0, startBlock: 0 }) }
}

const end = (game: Game) => act(pumps, game, { type: 'endTurn' })
const oneRoll = (predicate: (roll: number) => boolean) =>
  Array.from({ length: 20 }, (_, seed) => seed).find(seed => predicate(next(seed)[0]))!

it('pokazuje szansę przerwania i odtwarza obie gałęzie bez powtórnej próby', async () => {
  const opened = battle('drive', ['hook', 'rinse', 'vent'])
  const charged = end(opened)
  const hook = observe(pumps, charged).combat!.hand.find(card => card.id === 'hook')!
  expect(hook.control).toMatchObject([{ kind: 'interrupt', chance: 70, target: 'Automat windy' }])
  const action = { type: 'play', key: hook.key } as const
  for (const success of [true, false]) {
    const start = { ...charged, rng: oneRoll(roll => (roll < .7) === success) }
    const recorder = recordReplay(pumps, start, { kind: 'player' })
    const applied = act(pumps, start, action)
    recorder.append(action, applied)
    expect(applied.rng).toBe(next(start.rng)[1])
    expect(applied.combat!.foes[0].controlUsed).toBe(true)
    expect(applied.combat!.foes[0].control).toBe(success ? 'interrupt' : undefined)
    const vent = observe(pumps, applied).combat!.hand.find(card => card.id === 'vent')!
    expect(vent.control).toMatchObject([{ chance: 0 }])
    const resolved = end(applied)
    recorder.append({ type: 'endTurn' }, resolved)
    expect(resolved.combat!.objective?.status).toBe(success ? 'success' : 'failure')
    expect(resolved.combat!.foes[0].control).toBeUndefined()
    expect(resolved.combat!.foes[0].intentIndex).toBe(2)
    expect((await replayCommands(await recorder.finish())).game).toEqual(resolved)
    const weakest = { ...resolved, combat: { ...resolved.combat!, foes: resolved.combat!.foes.map(foe => ({ ...foe, hp: 1 })) } }
    const finishing = weakest.combat.hand.find(card => card.cardId === 'hook')!
    const won = act(pumps, weakest, { type: 'play', key: finishing.key })
    expect(won.gold - weakest.gold).toBe(weakest.combat.gold + (success ? 6 : 0))
    expect(won.objectives?.[won.roomId]).toBe(success ? 'success' : 'failure')
  }
})

it('osłania i wzmacnia sojusznika, a użyty rozkaz i przywołanie nie są ponawiane', () => {
  const opened = battle('relay', ['shear', 'brace', 'rinse'])
  const cover = end(opened)
  expect(cover.combat!.foes[1]).toMatchObject({ block: 3, effects: { might: { amount: 2 } } })
  expect(opened.hp - cover.hp).toBe(14)
  const reinforced = end(cover)
  expect(reinforced.combat!.foes).toHaveLength(3)
  const twice = { ...reinforced, hp: reinforced.maxHp, combat: { ...reinforced.combat!, foes: reinforced.combat!.foes.map((foe, index) =>
    ({ ...foe, hp: index === 2 ? 0 : foe.hp, intentIndex: index === 0 ? 1 : foe.intentIndex })) } }
  expect(observe(pumps, twice).combat!.foes[0].intent).toMatchObject({ kind: 'attack', amount: 7 })
  expect(end(twice).combat!.foes).toHaveLength(2)
  expect(reinforced.combat!.objective?.status).toBe('failure')
})

it('leczy najbardziej rannego sojusznika raz, a później wykonuje atak zastępczy', () => {
  const started = end(battle('patrol', ['shear', 'brace', 'rinse']))
  const wounded = { ...started, combat: { ...started.combat!, foes: started.combat!.foes.map((foe, index) =>
    index === 1 ? { ...foe, hp: foe.hp - 6 } : foe) } }
  const healed = end(wounded)
  expect(healed.combat!.foes[1].hp - wounded.combat.foes[1].hp).toBe(4)
  const repeated = { ...healed, combat: { ...healed.combat!, foes: healed.combat!.foes.map((foe, index) =>
    index === 0 ? { ...foe, intentIndex: 1 } : foe) } }
  expect(observe(pumps, repeated).combat!.foes[0].intent).toMatchObject({ kind: 'attack', amount: 8 })
  expect(end(repeated).combat!.foes[1].hp).toBe(healed.combat!.foes[1].hp)
})

it('osłania cel poboczny przez pokonanie źródła, a porażka pozwala kontynuować walkę', () => {
  const opened = battle('patrol', ['lever', 'shear', 'brace'])
  const wounded = end(opened)
  expect(wounded.combat!.objective).toMatchObject({ hp: 5, status: 'active' })
  const failed = end(wounded)
  expect(failed.combat!.objective).toMatchObject({ hp: 0, status: 'failure' })
  expect(failed.phase).toBe('combat')

  const fragile = { ...opened, combat: { ...opened.combat!, foes: opened.combat!.foes.map((foe, index) =>
    index === 0 ? { ...foe, hp: 1 } : foe) } }
  const action = { type: 'play', key: fragile.combat.hand.find(card => card.cardId === 'shear')!.key } as const
  const won = end(end(act(pumps, fragile, action)))
  expect(won.combat!.objective).toMatchObject({ hp: 12, status: 'success' })
})

it('przekierowuje tylko pierwszy cios, respektuje osłonę i ogranicza obrażenia do 10', () => {
  const opened = battle('patrol', ['shear', 'rinse', 'brace'])
  const attack: Intent = { kind: 'sequence', effects: [{ kind: 'attack', target: 'hero', amount: 15, hits: 2 }] }
  const initial = { ...opened, rng: oneRoll(roll => roll < .6), combat: { ...opened.combat!, target: 0,
    foes: opened.combat!.foes.map((foe, index) => index === 0 ?
      { ...foe, enemy: { ...foe.enemy, intents: [attack] } }
      : { ...foe, block: 3, enemy: { ...foe.enemy, intents: [{ kind: 'block' as const, amount: 1 }] } }) } }
  const rinse = initial.combat.hand.find(card => card.cardId === 'rinse')!
  const resolved = end(act(pumps, initial, { type: 'play', key: rinse.key }))
  expect(initial.hp - resolved.hp).toBe(10)
  expect(initial.combat.foes[1].hp - resolved.combat!.foes[1].hp).toBe(7)
})

it('wybiera pewną obronę zamiast ryzykownego ogłuszenia, a boss jest odporny na ogłuszenie', () => {
  const opened = battle('drive', ['safe', 'vent', 'shear'])
  const initial = { ...opened, hp: 5, combat: { ...opened.combat!, energy: 1, objective: undefined, foes: opened.combat!.foes.map(foe =>
    ({ ...foe, enemy: { ...foe.enemy, intents: [{ kind: 'attack' as const, amount: 12 }] } })) } }
  const view = observe(pumps, initial)
  const vent = view.combat!.hand.find(card => card.id === 'vent')!
  expect(vent.control[0].chance).toBeGreaterThan(0)
  expect(planTurn(view, view.copies.map(copy => copy.card)).action).toEqual({
    type: 'play', key: view.combat!.hand.find(card => card.id === 'safe')!.key,
  })
  const boss = { ...initial, combat: { ...initial.combat, foes: initial.combat.foes.map(foe =>
    ({ ...foe, enemy: { ...foe.enemy, level: 5 as const } })) } }
  expect(observe(pumps, boss).combat!.hand.find(card => card.id === 'vent')!.control).toMatchObject([{ chance: 0 }])
})
