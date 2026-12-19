import { expect, it } from 'vitest'
import definition from '../adventures/legacy/sluice-below-v6.json'
import { act, createGame, observe } from '../src/engine/game'
import { newDeckState } from '../src/engine/upgrades'
import { recordReplay, replayCommands } from '../src/engine/replay'
import type { Adventure, Game } from '../src/engine/types'

const pumps = definition as unknown as Adventure
const seeds = { map: 45, combat: 17 }
const start = () => act(pumps, createGame(pumps, seeds), { type: 'start', starter: 'mechanic' })

it('zdobywa kartę i energię w wydarzeniach, ogranicza energię i odnawia ją w kolejnych turach', () => {
  const started = start()
  const logbook = started.rooms.find(room => room.chapter === 'logbook')!
  const routing = started.rooms.find(room => room.chapter === 'routing')!
  const early = { ...started, roomId: logbook.id }
  const action = { type: 'event', choice: 'sketch' } as const
  const alternate = act(pumps, early, { type: 'event', choice: 'supply' })
  expect(alternate.deck).toContain('surge')
  expect(observe(pumps, alternate).battleRules.energy).toBe(2)
  const powered = act(pumps, early, action)
  expect(powered).toMatchObject({ baseEnergy: 3, gold: started.gold - 5 })
  expect(powered.deck).toContain('surge')
  expect(act(pumps, powered, action)).toBe(powered)
  const late = { type: 'event', choice: 'cistern' } as const
  const ready = { ...powered, roomId: routing.id, gold: 20 }
  const upgraded = act(pumps, ready, late)
  expect(upgraded.baseEnergy).toBe(4)
  expect(act(pumps, { ...ready, baseEnergy: 4 }, late).baseEnergy).toBe(4)
  const resumed: Game = JSON.parse(JSON.stringify(upgraded))
  const battle = resumed.rooms.find(room => room.kind === 'battle' && !room.chapter)!
  const fighting = act(pumps, { ...resumed, roomId: battle.links[0] }, { type: 'move', room: battle.id })
  expect(fighting.combat!.energy).toBe(4)
  expect(act(pumps, { ...fighting, combat: { ...fighting.combat!, energy: 0 } },
    { type: 'endTurn' }).combat!.energy).toBe(4)
})

it('poświęca jedną kopię z ręki, zachowuje drugą i odtwarza usunięcie w zapisie oraz następnej walce', async () => {
  const started = start()
  const deck = ['drench', 'drench', 'surge', 'shear', 'brace']
  const deckState = newDeckState(deck.length)
  deckState.copies[0].upgrades = ['concentrated']
  deckState.copies[1].upgrades = ['concentrated']
  const battle = started.rooms.find(room => room.kind === 'battle' && !room.chapter)!
  const fighting = act(pumps, { ...started, deck, deckState, roomId: battle.links[0] }, { type: 'move', room: battle.id })
  const combat = fighting.combat!
  const ready = { ...fighting, combat: { ...combat, energy: 0, foes: combat.foes.map(foe => ({ ...foe, hp: 30, block: 6 })) } }
  const sacrifice = { type: 'sacrifice', key: 0 } as const
  expect(act(pumps, ready, { type: 'sacrifice', key: 3 })).toBe(ready)
  const missing = { ...ready, combat: { ...ready.combat, hand: ready.combat.hand.filter(card => card.key !== 0) } }
  expect(act(pumps, missing, sacrifice)).toBe(missing)
  const minimum = { ...ready, deck: ['drench', 'shear', 'brace'], deckState: { nextKey: 5,
    copies: [deckState.copies[0], deckState.copies[3], deckState.copies[4]] } }
  expect(act(pumps, minimum, sacrifice)).toBe(minimum)

  const tape = recordReplay(pumps, ready, { kind: 'player' })
  const sacrificed = act(pumps, ready, sacrifice)
  tape.append(sacrifice, sacrificed)
  expect(sacrificed.combat).toMatchObject({ energy: 0, sacrificed: true })
  expect(sacrificed.combat!.foes.every(foe => foe.hp === 18 && foe.block === 6 && foe.effects.poison?.amount === 3)).toBe(true)
  expect(sacrificed.deck).toEqual(['drench', 'surge', 'shear', 'brace'])
  expect(sacrificed.deckState!.copies[0]).toEqual({ key: 1, upgrades: ['concentrated'] })
  expect(sacrificed.combat!.variants?.[0]).toBeUndefined()
  expect(sacrificed.combat!.variants?.[1]?.upgrades).toEqual(['concentrated'])
  expect(sacrificed.combat!.hand.some(card => card.key === 0)).toBe(false)
  const resumed: Game = JSON.parse(JSON.stringify(sacrificed))
  expect(act(pumps, resumed, { type: 'sacrifice', key: 1 })).toBe(resumed)
  expect(observe(pumps, resumed).combat?.hand.find(card => card.key === 1)?.canSacrifice).toBe(false)

  const later = { ...resumed, phase: 'map' as const, combat: null, roomId: battle.links[0] }
  const next = act(pumps, later, { type: 'move', room: battle.id })
  expect(observe(pumps, next).combat?.hand.find(card => card.key === 0)).toBeUndefined()
  expect(observe(pumps, next).combat?.hand.find(card => card.key === 1)?.canSacrifice).toBe(true)
  expect((await replayCommands(await tape.finish())).game).toEqual(sacrificed)
})
