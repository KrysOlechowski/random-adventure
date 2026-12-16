import { describe, expect, it } from 'vitest'
import definition from '../adventures/legacy/iron-keep-v3.json'
import pumpDefinition from '../adventures/sluice-below.json'
import { act, createGame, observe } from '../src/engine/game'
import { layoutBudget } from '../src/validation/layout'
import { buildLayout } from '../src/generator/layout'
import type { Adventure, Game, Room } from '../src/engine/types'

const adventure = definition as unknown as Adventure
const game = act(adventure, createGame(adventure, { map: 45, combat: 17 }), { type: 'start', starter: 'scout' })

function enter(room: Room, state = game): Game {
  return act(adventure, { ...state, roomId: room.links[0] }, { type: 'move', room: room.id })
}

function giveCards(state: Game, ids: string[]): Game {
  return { ...state, combat: { ...state.combat!, hand: ids.map((cardId, key) => ({ cardId, key, used: 0 })) } }
}

const group = game.rooms.find(room => room.enemies?.length === 3)!
const chest = game.rooms.find(room => room.kind === 'chest' && room.loot?.item === 'sabre')!
const boss = game.rooms.find(room => room.kind === 'boss')!

describe('walka kilku przeciwników', () => {
  it('wybiera pojedynczy cel i dolicza broń raz na cel dla kilku trafień i ataku obszarowego', () => {
    const initial = enter(group, { ...game, equipment: { weapon: 'sabre' } })
    const foes = initial.combat!.foes.map(foe => ({ ...foe, hp: 20 }))
    const ready = giveCards({ ...initial, combat: { ...initial.combat!, foes } }, ['double', 'sweep'])
    const selected = act(adventure, ready, { type: 'target', key: 1 })
    expect(act(adventure, selected, { type: 'target', key: 19 })).toBe(selected)
    const doubled = act(adventure, selected, { type: 'play', key: 0 })
    expect(doubled.combat?.foes.map(foe => foe.hp)).toEqual([20, 10, 20])
    const swept = act(adventure, { ...ready, combat: { ...ready.combat!, foes: foes.map((foe, index) => ({ ...foe, block: index })) } }, { type: 'play', key: 1 })
    expect(swept.combat?.foes.map(foe => [foe.hp, foe.block])).toEqual([[10, 0], [11, 0], [12, 0]])
    expect(observe(adventure, swept).combat?.foes).toHaveLength(3)
  })

  it('trucizna pokonuje cel przed akcją, a premiowana obrona działa na całą turę', () => {
    const initial = enter(group, { ...game, equipment: { shield: 'buckler' } })
    const combat = initial.combat!
    const foes = combat.foes.map((foe, index) => ({ ...foe, hp: index === 1 ? 2 : 8,
      enemy: { ...foe.enemy, intents: [{ kind: 'attack' as const, amount: 5 }] } }))
    let state = giveCards({ ...initial, combat: { ...combat, foes, target: 1 } }, ['guard', 'venom'])
    state = act(adventure, state, { type: 'play', key: 1 })
    state = act(adventure, state, { type: 'play', key: 0 })
    expect(state.combat?.block).toBe(9)
    state = act(adventure, state, { type: 'endTurn' })
    expect(state.hp).toBe(39)
    expect(state.combat?.foes.map(foe => foe.key)).toEqual([0, 2])
    expect(state.combat?.target).toBe(0)
    expect(state.combat?.block).toBe(0)
  })

  it('wezwanie nie przekracza trzech aktywnych przeciwników i nie dodaje złota za pomocnika', () => {
    const initial = enter(boss)
    const leader = { ...initial.combat!.foes[0], secondPhase: true, intentIndex: 1 }
    const turn = act(adventure, { ...initial, combat: { ...initial.combat!, foes: [leader] } }, { type: 'endTurn' })
    expect(turn.combat?.foes).toHaveLength(2)
    expect(turn.combat?.gold).toBe(20)
    const thrice = { ...leader, summoned: false }
    const support = { ...turn.combat!.foes[1], key: 2 }
    const full = { ...turn, combat: { ...turn.combat!, foes: [thrice, turn.combat!.foes[1], support] } }
    expect(act(adventure, full, { type: 'endTurn' }).combat?.foes).toHaveLength(3)
  })

  it('losuje trzy różne karty po pokonaniu całej grupy, a powrót nie wznawia starcia', () => {
    const initial = enter(group)
    const ready = giveCards({ ...initial, combat: { ...initial.combat!, foes: initial.combat!.foes.map(foe => ({ ...foe, hp: 1 })) } }, ['sweep'])
    const reward = act(adventure, ready, { type: 'play', key: 0 })
    expect(reward.phase).toBe('reward')
    expect(new Set(reward.reward?.kind === 'cards' && reward.reward.offers || []).size).toBe(3)
    expect(reward).toEqual(act(adventure, ready, { type: 'play', key: 0 }))
    expect(reward.gold).toBe(game.gold + initial.combat!.gold)
    expect(act(adventure, reward, { type: 'move', room: group.links[0] })).toBe(reward)
    const skipped = act(adventure, reward, { type: 'skipReward' })
    const revisit = enter(group, skipped)
    expect(revisit.combat).toBeNull()
    expect(revisit.gold).toBe(reward.gold)
    expect(revisit.reward).toBeNull()
  })

  it('dobieranie i energia z limitem nie są dostępne po zużyciu', () => {
    const fight = enter(group)
    const draw = giveCards({ ...fight, combat: { ...fight.combat!, discard: [], draw: [
      { cardId: 'rush', key: 1, used: 0 }, { cardId: 'strike', key: 2, used: 0 },
    ] } }, ['plan'])
    const planned = act(adventure, draw, { type: 'play', key: 0 })
    expect(planned.combat?.hand.map(card => card.cardId)).toEqual(['rush', 'strike'])
    const surged = act(adventure, planned, { type: 'play', key: 1 })
    expect(surged.combat?.energy).toBe(3)
    const turn = act(adventure, surged, { type: 'endTurn' })
    expect(turn.combat?.hand.map(card => card.cardId)).toEqual(['strike'])
    expect(turn.combat?.discard.map(card => card.used)).toEqual([1, 1])
  })
})

describe('talia i skrzynie', () => {
  it('po walce niezależnie dodaje kartę, usuwa ją za opłatą lub pomija obie decyzje', () => {
    const pumps = pumpDefinition as unknown as Adventure
    const initial = createGame(pumps, { map: 906341308, combat: 1879268575 })
    const deck = ['shear', 'brace', 'brace', 'gauge', 'gauge', 'gauge']
    const ready: Game = { ...initial, phase: 'reward', deck, gold: 20,
      reward: { kind: 'cards', offers: ['joint', 'gauge', 'brace'] } }
    const take = { type: 'takeCard', card: 'gauge' } as const
    const remove = { type: 'removeCard', index: 1 } as const
    const finish = { type: 'skipReward' } as const
    const added = act(pumps, ready, take)
    const removed = act(pumps, ready, remove)
    expect(act(pumps, ready, finish)).toMatchObject({ deck, gold: 20, phase: 'map' })
    expect(act(pumps, added, finish)).toMatchObject({ deck: [...deck, 'gauge'], gold: 20, phase: 'map' })
    expect(act(pumps, removed, finish)).toMatchObject({ deck: ['shear', 'brace', 'gauge', 'gauge', 'gauge'], gold: 11, phase: 'map' })
    expect(act(pumps, added, remove)).toEqual(expect.objectContaining({
      deck: act(pumps, removed, take).deck, gold: 11, phase: 'reward',
    }))
    expect(act(pumps, added, take)).toBe(added)
    expect(act(pumps, removed, remove)).toBe(removed)
    expect(act(pumps, ready, { ...take, replace: 1 })).toBe(ready)
    expect(act(pumps, ready, { ...remove, index: 0 })).toBe(ready)
    expect(act(pumps, removed, { ...remove, index: 1 })).toBe(removed)
    const small = { ...ready, deck: ['shear', 'brace', 'gauge'] }
    expect(act(pumps, small, { ...remove, index: 2 })).toBe(small)
    const poor = { ...ready, gold: 8 }
    expect(act(pumps, poor, remove)).toBe(poor)
    expect(observe(pumps, poor).reward).toMatchObject({ removal: { price: 9, affordable: false } })
  })

  it('dodaje piątą kartę, wymaga wymiany i chroni podstawową obronę oraz atak', () => {
    const ready: Game = { ...game, phase: 'reward', reward: { kind: 'cards', offers: ['double', 'venom', 'bastion'] } }
    const added = act(adventure, ready, { type: 'takeCard', card: 'double' })
    expect(added.deck).toEqual([...game.deck, 'double'])
    expect(act(adventure, ready, { type: 'takeCard', card: 'feint' })).toBe(ready)
    const next = { ...ready, deck: added.deck }
    expect(act(adventure, next, { type: 'takeCard', card: 'venom' })).toBe(next)
    expect(act(adventure, next, { type: 'takeCard', card: 'venom', replace: 2 })).toBe(next)
    expect(act(adventure, next, { type: 'takeCard', card: 'venom', replace: 3 }).deck).toEqual(['strike', 'cleave', 'guard', 'venom', 'double'])
    const lastAttack = { ...next, deck: ['strike', 'guard', 'bastion', 'salve', 'rush'] }
    expect(act(adventure, lastAttack, { type: 'takeCard', card: 'venom', replace: 0 })).toBe(lastAttack)
    const started = enter(group, added)
    const allCards = [...started.combat!.draw, ...started.combat!.hand]
    expect(allCards.some(card => card.cardId === 'double')).toBe(true)
  })

  it('przyznaje zawartość skrzyni raz i porównuje przedmiot z założonym', () => {
    const item = adventure.items!.find(item => item.id === 'sabre')!
    expect(chest).toBeDefined()
    const inRoom = enter(chest, { ...game, equipment: { weapon: item.id } })
    const opened = act(adventure, inRoom, { type: 'openChest' })
    expect(opened.gold).toBe(game.gold + chest.loot!.gold!)
    expect(observe(adventure, opened).reward).toMatchObject({ kind: 'item', current: item, item })
    expect(act(adventure, opened, { type: 'openChest' })).toBe(opened)
    const equipped = act(adventure, opened, { type: 'equip' })
    expect(equipped.equipment.weapon).toBe(item.id)
    expect(equipped.deck).toEqual(game.deck)
    const returned = enter(chest, equipped)
    expect(act(adventure, returned, { type: 'openChest' })).toBe(returned)
    const axeChest = game.rooms.find(room => room.loot?.item === 'war-axe')!
    const second = act(adventure, enter(axeChest, equipped), { type: 'openChest' })
    expect(observe(adventure, second).reward).toMatchObject({ kind: 'item', current: { id: 'sabre' }, item: { id: 'war-axe' } })
    expect(act(adventure, second, { type: 'skipReward' }).equipment.weapon).toBe('sabre')
    const swapped = act(adventure, second, { type: 'equip' })
    expect(swapped.equipment).toEqual({ weapon: 'war-axe' })
    expect(observe(adventure, swapped).stats.attack).toBe(3)
    const armor = { ...equipped, hp: 21, phase: 'reward' as const, reward: { kind: 'item' as const, item: 'mail' } }
    expect(act(adventure, armor, { type: 'equip' })).toMatchObject({ hp: 27, maxHp: 46 })
  })

  it('rozmieszcza 3–4 skrzynie z różnymi slotami i grupy do trzech przeciwników', () => {
    for (let seed = 0; seed < 100; seed++) {
      const layout = buildLayout(adventure, seed)
      const budget = layoutBudget(adventure, layout)
      expect(budget.chests).toBeGreaterThanOrEqual(3)
      expect(budget.chests).toBeLessThanOrEqual(4)
      expect(new Set(layout.filter(room => room.kind === 'chest').map(room => room.loot?.item)).size).toBe(budget.chests)
      const slots = layout.filter(room => room.kind === 'chest').map(room => adventure.items!.find(item => item.id === room.loot?.item)!.slot)
      expect(new Set(slots).size).toBeGreaterThanOrEqual(budget.chests - 1)
      expect(layout.some(room => room.enemies?.length === 3)).toBe(true)
    }
  })
})
