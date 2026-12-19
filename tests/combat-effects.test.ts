import { describe, expect, it } from 'vitest'
import { act, observe } from '../src/engine/game'
import type { Adventure, Card, Game, Intent } from '../src/engine/types'
import { run } from '../src/simulation/run'
import { summarize } from '../src/simulation/statistics'
import { assertRewards } from '../src/validation/rewards'
import { adventure, avoidableDefeat } from './fixtures/avoidable-defeat'

const sweep: Card = { id: 'sweep', name: 'Podwójne cięcie obszarowe', cost: 1, effect: 'sequence',
  effects: [{ kind: 'attack', target: 'all', amount: 3, hits: 2 }] }
const combo: Card = { id: 'combo', name: 'Energia i dobór', cost: 0, uses: 1, effect: 'sequence',
  effects: [{ kind: 'energy', target: 'self', amount: 1 }, { kind: 'draw', target: 'self', amount: 3 }] }
const definition: Adventure = { ...adventure, cards: [...adventure.cards, sweep, combo], items: [
  ...(adventure.items ?? []), { id: 'test-weapon', name: 'Broń testowa', slot: 'weapon', rarity: 'common', attack: 2, defense: 3 },
] }

function fight(ids: string[], intent: Intent = { kind: 'block', amount: 3 }): Game & { combat: NonNullable<Game['combat']> } {
  const base = avoidableDefeat()
  const foe = base.combat!.foes[0]
  return { ...base, hp: 15, equipment: { weapon: 'test-weapon' }, deck: ids,
    combat: { ...base.combat!, foes: [{ ...foe, hp: 20, enemy: { ...foe.enemy, hp: 25, intents: [intent] } }],
      hand: ids.map((cardId, key) => ({ cardId, key, used: 0 })) } }
}

const play = (game: Game, key = 0) => act(definition, game, { type: 'play', key })
const end = (game: Game) => act(definition, game, { type: 'endTurn' })

describe('złożone efekty walki', () => {
  it('rozdziela niszczenie obrony, przebicie i zwykłe obrażenia, a kolejność zmienia wynik', () => {
    const initial = fight(['joint', 'shear'])
    initial.combat.foes[0].block = 7
    const pierced = play(initial)
    expect(pierced.combat?.foes[0]).toMatchObject({ hp: 13, block: 3 })
    expect(play(pierced, 1).combat?.foes[0]).toMatchObject({ hp: 8, block: 0 })
    expect(play(play(initial, 1)).combat?.foes[0]).toMatchObject({ hp: 12, block: 0 })
    expect(initial.combat.foes[0]).toMatchObject({ hp: 20, block: 7 })
  })

  it('rozlicza obszar, oddzielne trafienia, premię wyposażenia i statusy zgodnie z podglądem', () => {
    const initial = fight(['sweep'])
    const first = initial.combat.foes[0]
    first.block = 5
    first.effects.exposed = { amount: 2, turns: 2 }
    initial.combat.foes.push({ ...first, key: 1, hp: 17, block: 2, effects: {}, enemy: { ...first.enemy, level: 4 } })
    initial.combat.effects.weak = { amount: 1, turns: 1 }
    const display = observe(definition, initial).combat!
    expect(display.foes.map(foe => foe.level)).toEqual([1, 4])
    expect(display.hand[0].damage).toBe(9)
    expect(display.hand[0].preview?.map(({ amount, blocked }) => [amount, blocked]))
      .toEqual([[1, 5], [4, 0], [2, 2], [2, 0]])
    expect(play(initial).combat?.foes.map(foe => [foe.hp, foe.block])).toEqual([[15, 0], [13, 0]])
  })

  it('po pełnym zamiarze kontruje raz, a śmiertelne trafienie zamyka walkę przed kontrą', () => {
    const attack: Intent = { kind: 'sequence', effects: [{ kind: 'attack', target: 'hero', amount: 4, hits: 2 },
      { kind: 'attack', target: 'hero', amount: 2 }] }
    const initial = fight([], attack)
    initial.combat.block = 5
    initial.combat.counter = 7
    const effects: number[] = []
    const after = act(definition, initial, { type: 'endTurn' }, event => {
      if (event.kind === 'counter') effects.push(event.amount)
    })
    expect(effects).toEqual([7])
    expect(after).toMatchObject({ hp: 10, combat: { counter: 0, block: 0, foes: [{ hp: 13 }] } })
    const lethal = { ...initial, hp: 5 }
    initial.combat.foes[0].hp = 3
    expect(act(definition, lethal, { type: 'endTurn' }, event => {
      if (event.kind === 'counter') effects.push(event.amount)
    })).toMatchObject({ phase: 'defeat', hp: 0, combat: null })
    expect(effects).toEqual([7])
  })

  it('nakłada opatrunek przed turą, rozlicza truciznę przed regeneracją i nie wskrzesza', () => {
    const initial = fight(['patch'])
    initial.combat.effects.poison = { amount: 3, turns: 2 }
    const patched = play(initial)
    expect(patched).toMatchObject({ hp: 17, combat: { effects: { regeneration: { amount: 2, turns: 2 } } } })
    const after = end(patched)
    expect(after).toMatchObject({ hp: 16, combat: { effects: { poison: { amount: 3, turns: 1 },
      regeneration: { amount: 2, turns: 1 } } } })
    expect(end(after)).toMatchObject({ hp: 15, combat: { effects: {}, hand: [] } })
    expect(end({ ...patched, hp: 3 })).toMatchObject({ hp: 0, phase: 'defeat', combat: null })
    expect(end({ ...initial, hp: 39, combat: { ...initial.combat, effects: { regeneration: { amount: 6, turns: 3 } } } }).hp)
      .toBe(40)
  })

  it('kumuluje truciznę do limitu, odnawia czas i jej śmiertelny takt wyprzedza regenerację wroga', () => {
    const initial = fight(['flush'])
    initial.combat.foes[0].effects = { poison: { amount: 7, turns: 1 }, regeneration: { amount: 6, turns: 3 } }
    initial.combat.foes[0].hp = 8
    initial.combat.foes[0].block = 20
    initial.combat.effects.regeneration = { amount: 5, turns: 2 }
    const poisoned = play(initial)
    expect(poisoned.combat?.foes[0].effects.poison).toEqual({ amount: 8, turns: 2 })
    expect(end(poisoned)).toMatchObject({ phase: 'reward', hp: 15, combat: null })
  })

  it('wrogi status odnawia się bez utraty tury nałożenia, a regeneracja wroga zaczyna się przed kolejnym zamiarem', () => {
    const intent: Intent = { kind: 'sequence', effects: [
      { kind: 'status', status: 'regeneration', target: 'self', amount: 2, duration: 2 },
      { kind: 'status', status: 'weak', target: 'hero', amount: 2, duration: 1 },
    ] }
    const initial = fight([], intent)
    const after = end(initial)
    expect(after.combat?.foes[0]).toMatchObject({ hp: 20, effects: { regeneration: { amount: 2, turns: 2 } } })
    expect(after.combat?.effects.weak).toEqual({ amount: 2, turns: 1 })
    expect(end(after).combat?.foes[0]).toMatchObject({ hp: 22, effects: { regeneration: { amount: 4, turns: 2 } } })
  })

  it('oczyszcza negatywne statusy, zachowuje dodatnie i dolicza pancerz do obrony', () => {
    const initial = fight(['rinse'])
    initial.combat.effects = { poison: { amount: 2, turns: 2 }, exposed: { amount: 2, turns: 1 }, weak: { amount: 3, turns: 1 },
      might: { amount: 1, turns: 2 }, regeneration: { amount: 1, turns: 1 } }
    const display = observe(definition, initial).combat?.hand[0].preview
    expect(display).toMatchObject([{ kind: 'cleanse', amount: 3 }, { kind: 'block', amount: 8 }, { kind: 'redirect', chance: 0 }])
    const after = play(initial)
    expect(after.combat?.effects).toEqual({ might: { amount: 1, turns: 2 }, regeneration: { amount: 1, turns: 1 } })
    expect(after.combat?.block).toBe(8)
  })

  it('pokazuje samą liczbę dobieranych kart, respektuje zużycie i nigdy nie dobiera właśnie rozgrywanej kopii', () => {
    const initial = fight(['combo'])
    initial.combat.draw = [{ key: 1, cardId: 'shear', used: 0 }, { key: 2, cardId: 'double', used: 0 }]
    initial.combat.discard = [{ key: 3, cardId: 'patch', used: 1 }]
    const other = { ...initial, rng: 990, combat: { ...initial.combat, draw: [...initial.combat.draw].reverse() } }
    expect(observe(definition, initial)).toEqual(observe(definition, other))
    expect(observe(definition, initial).combat?.hand[0].preview).toMatchObject([
      { kind: 'energy', amount: 1 }, { kind: 'draw', amount: 2 },
    ])
    const after = play(initial)
    expect(after.combat?.hand.map(card => card.cardId)).toEqual(['shear', 'double'])
    expect(after.combat?.energy).toBe(3)
    expect(end(after).combat?.hand.map(card => card.cardId).sort()).toEqual(['double', 'shear'])
    expect(() => assertRewards({ ...definition, cards: [...definition.cards, { ...combo, id: 'loop', uses: undefined }] }))
      .toThrow('Nielimitowane')
    expect(() => assertRewards({ ...definition, enemies: definition.enemies.map((foe, index) =>
      index === 0 ? { ...foe, level: undefined } : foe) })).toThrow('Nieprawidłowy poziom')
  })

  it('raportuje faktyczne trafienia i karty w ręce, włącznie z kartą poza budżetem energii', () => {
    const initial = fight(['sweep', 'rinse', 'lever'])
    const boss = initial.rooms.find(room => room.kind === 'boss')!
    initial.combat.foes[0].hp = 6
    initial.combat.energy = 1
    const result = run(definition, { ...initial.seeds, bot: 10, strategy: 'balanced' }, undefined, undefined,
      { ...initial, roomId: boss.id })
    expect(result).toMatchObject({ outcome: 'win', effects: { 'hero:attack': { occurrences: 2, amount: 6 } } })
    expect(result.cards.sweep).toMatchObject({ available: 1, playable: 1, uses: 1, damage: 6 })
    expect(result.cards.rinse).toMatchObject({ available: 1, playable: 1, uses: 0 })
    expect(result.cards.lever).toMatchObject({ available: 1, playable: 0, uses: 0 })
    expect(summarize([result])).toMatchObject({ enemyLevels: { 1: { fights: 1 } },
      cards: { sweep: { playRate: 1, playableRate: 1 }, rinse: { playRate: 0, playableRate: 0 } } })
  })
})
