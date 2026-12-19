import { describe, expect, it } from 'vitest'
import { act, observe } from '../src/engine/game'
import type { Adventure, Card, Fighter, Game, Intent } from '../src/engine/types'
import { makeBot } from '../src/simulation/bot'
import { planTurn, type TurnPlan } from '../src/simulation/turn-planner'
import { adventure, avoidableDefeat, botSeed } from './fixtures/avoidable-defeat'
import { checkTurn } from './fixtures/turn-oracle'

const cards = [
  { id: 'hit', name: 'Cios testowy', effect: 'attack', cost: 1, amount: 5 },
  { id: 'hard', name: 'Ciężki cios', effect: 'attack', cost: 2, amount: 11 },
  { id: 'guard-test', name: 'Osłona testowa', effect: 'block', cost: 1, amount: 9 },
  { id: 'mend', name: 'Leczenie testowe', effect: 'heal', cost: 1, amount: 5, uses: 1 },
  { id: 'power', name: 'Siła testowa', effect: 'status', status: 'might', target: 'self', cost: 1, amount: 3, duration: 1 },
  { id: 'spark', name: 'Energia testowa', effect: 'energy', cost: 0, amount: 1, uses: 1 },
  { id: 'insight', name: 'Dobranie testowe', effect: 'draw', cost: 0, amount: 1, uses: 1 },
  { id: 'riposte', name: 'Kontra testowa', effect: 'block', cost: 1, amount: 6, riposte: 5 },
  { id: 'weak-test', name: 'Osłabienie testowe', effect: 'status', status: 'weak', cost: 1, amount: 4, duration: 2 },
  { id: 'strip', name: 'Próba rozbrojenia osłony', effect: 'sequence', cost: 1,
    effects: [{ kind: 'breakBlock', target: 'target', amount: 8 }] },
] satisfies Card[]
const definition: Adventure = { ...adventure, cards: [...adventure.cards, ...cards] }

const attack = (amount: number): Intent => ({ kind: 'attack', amount })
const defend: Intent = { kind: 'block', amount: 2 }

function combat(hand: string[], enemies: [number, Intent][], options: { hp?: number; energy?: number; draw?: string[] } = {}): Game {
  const base = avoidableDefeat()
  const draw = options.draw ?? []
  const foes: Fighter[] = enemies.map(([hp, intent], key) => ({
    ...base.combat!.foes[0], hp, key, enemy: { ...base.combat!.foes[0].enemy, id: `test-${key}`, hp, intents: [intent] },
  }))
  return { ...base, hp: options.hp ?? 20, deck: [...hand, ...draw], combat: {
    ...base.combat!, foes, energy: options.energy ?? 2,
    hand: hand.map((cardId, key) => ({ cardId, key, used: 0 })),
    draw: draw.map((cardId, index) => ({ cardId, key: index + hand.length, used: 0 })),
  } }
}

function context(game: Game, config = definition) {
  return { view: observe(config, game), deck: game.deck.map(id => config.cards.find(card => card.id === id)!), starters: [] }
}

function playTurn(initial: Game, config = definition) {
  const plans: TurnPlan[] = []
  const choose = makeBot('balanced', botSeed, { onPlan: plan => plans.push(plan) })
  let after = initial
  for (let step = 0; after.combat?.turn === initial.combat!.turn && step < 20; step++) {
    const action = choose(context(after, config))!
    const next = act(config, after, action)
    expect(next).not.toBe(after)
    after = next
  }
  expect(after.combat?.turn).not.toBe(initial.combat!.turn)
  return { after, plans }
}

describe('planowanie tury', () => {
  it('wygrywa przypadek z audytu dwoma atakami i zachowuje 3 PŻ', () => {
    const initial = avoidableDefeat()
    expect(checkTurn(adventure, initial)).toMatchObject({ wins: true, complete: true })
    expect(playTurn(initial, adventure).after).toMatchObject({ phase: 'reward', hp: 3 })
  })

  it('znajduje zwycięstwo zależne od kolejności dwóch kart', () => {
    const initial = combat(['hit', 'power'], [[8, attack(15)]], { hp: 3 })
    const reversed = [0, 1].reduce((state, key) => act(definition, state, { type: 'play', key }), initial)
    expect(reversed.combat?.foes[0].hp).toBe(3)
    expect(checkTurn(definition, initial).wins).toBe(true)
    expect(playTurn(initial).after).toMatchObject({ phase: 'reward', hp: 3 })
  })

  it('broni się przed śmiertelnym atakiem i może równocześnie zadać obrażenia', () => {
    const initial = combat(['hit', 'guard-test'], [[20, attack(11)]], { hp: 4 })
    expect(act(definition, initial, { type: 'endTurn' }).phase).toBe('defeat')
    expect(checkTurn(definition, initial)).toMatchObject({ wins: false, survives: true, complete: true })
    expect(playTurn(initial).after).toMatchObject({ hp: 2, combat: { foes: [{ hp: 15 }] } })
  })

  it('eliminuje napastnika zamiast łatwiejszego celu, który nie atakuje', () => {
    const initial = combat(['hit'], [[2, defend], [5, attack(12)]], { hp: 4, energy: 1 })
    expect(playTurn(initial).after).toMatchObject({ hp: 4, combat: { foes: [{ key: 0, hp: 2 }] } })
  })

  it('powstrzymuje wezwanie wsparcia przez wyeliminowanie jego źródła', () => {
    const initial = combat(['hit'], [[5, defend], [5, { kind: 'summon', enemy: 'clamp' }]], { energy: 1 })
    const { after } = playTurn(initial)
    expect(after.combat?.foes.map(foe => [foe.key, foe.hp])).toEqual([[0, 5]])
  })

  it('nie wydaje zasobów na niepotrzebną obronę i leczenie', () => {
    const initial = combat(['guard-test', 'mend'], [[20, defend]], { hp: 40 })
    const { plans, after } = playTurn(initial)
    expect(plans[0].chosen.actions).toEqual([{ type: 'endTurn' }])
    expect(after.hp).toBe(40)
    expect(after.combat?.hand.find(card => card.cardId === 'mend')?.used).toBe(0)
  })

  it('korzysta z leczenia, gdy ratuje turę', () => {
    const initial = combat(['mend'], [[20, attack(7)]], { hp: 4 })
    expect(playTurn(initial).after.hp).toBe(2)
  })

  it('porównuje pewne zwycięstwa według PŻ po zakończeniu walki', () => {
    const initial = combat(['brass', 'patch', 'shear'], [[1, attack(13)]], { hp: 39 })
    initial.combat!.effects = { weak: { amount: 2, turns: 1 } }
    expect(playTurn(initial).after).toMatchObject({ phase: 'reward', hp: 40 })
  })

  it('uwzględnia pewną śmierć od trucizny przed zamiarami ostatniego wroga', () => {
    const initial = combat(['double', 'patch'], [[5, attack(13)]], { hp: 37 })
    initial.combat!.effects = { weak: { amount: 2, turns: 1 } }
    initial.combat!.foes[0].effects = { poison: { amount: 3, turns: 1 } }
    expect(playTurn(initial).after).toMatchObject({ phase: 'reward', hp: 39 })
  })

  it('korzysta z obrażeń kontry w fazie wrogów', () => {
    const initial = combat(['guard-test', 'riposte'], [[5, attack(8)]], { hp: 5, energy: 1 })
    expect(checkTurn(definition, initial).wins).toBe(true)
    expect(playTurn(initial).after).toMatchObject({ phase: 'reward', hp: 3 })
  })

  it('najpierw niszczy obronę, aby pewnie wygrać tańszym ciosem', () => {
    const initial = combat(['hit', 'hard', 'strip'], [[5, attack(15)]], { hp: 3 })
    initial.combat!.foes[0].block = 8
    const { plans, after } = playTurn(initial)
    expect(plans[0].action).toEqual({ type: 'play', key: 2 })
    expect(after).toMatchObject({ phase: 'reward', hp: 3 })
  })

  it('korzysta z osłabienia na każde uderzenie i unika śmierci od serii', () => {
    const initial = combat(['hit', 'weak-test'], [[20, { kind: 'sequence', effects: [
      { kind: 'attack', target: 'hero', amount: 5, hits: 3 },
    ] }]], { hp: 4, energy: 1 })
    expect(checkTurn(definition, initial)).toMatchObject({ survives: true, wins: false })
    const { plans, after } = playTurn(initial)
    expect(plans[0].action).toEqual({ type: 'play', key: 1 })
    expect(after.hp).toBe(1)
  })

  it('usuwa dawkę trucizny przed jej śmiertelnym taktem', () => {
    const initial = combat(['hit', 'rinse'], [[20, defend]], { hp: 3, energy: 1 })
    initial.combat!.effects.poison = { amount: 3, turns: 2 }
    expect(checkTurn(definition, initial)).toMatchObject({ survives: true })
    const { plans, after } = playTurn(initial)
    expect(plans[0].action).toEqual({ type: 'play', key: 1 })
    expect(after).toMatchObject({ hp: 3, combat: { effects: {} } })
  })

  it('liczy pozostały takt regeneracji przy wyborze zagrania', () => {
    const initial = combat(['hit', 'patch'], [[20, defend]], { hp: 6, energy: 1 })
    const { plans, after } = playTurn(initial)
    expect(plans[0].action).toEqual({ type: 'play', key: 1 })
    expect(after).toMatchObject({ hp: 10, combat: { effects: { regeneration: { amount: 2, turns: 1 } } } })
  })

  it('korzysta z energii, aby umożliwić zagranie droższej karty', () => {
    const initial = combat(['hard', 'spark'], [[11, attack(8)]], { hp: 4, energy: 1 })
    expect(checkTurn(definition, initial).wins).toBe(true)
    expect(playTurn(initial).after).toMatchObject({ phase: 'reward', hp: 4 })
  })

  it('wybiera dobranie przed poznaniem wyniku i ponownie planuje po dobraniu', () => {
    const initial = combat(['insight', 'hard'], [[11, attack(8)]], { hp: 4, energy: 1, draw: ['spark', 'guard-test'] })
    const other = { ...initial, rng: 12345, combat: { ...initial.combat!, draw: [...initial.combat!.draw].reverse() } }
    const before = structuredClone(initial)
    const a = context(initial)
    const b = context(other)
    expect(a).toEqual(b)
    const choose = makeBot('balanced', botSeed)
    const beforeDraw = choose(a)
    expect(beforeDraw).toEqual(choose(b))
    expect(initial).toEqual(before)
    expect(beforeDraw).toEqual({ type: 'play', key: 0 })
    const drawnSpark = act(definition, initial, beforeDraw!)
    const drawnGuard = act(definition, other, beforeDraw!)
    expect(playTurn(drawnSpark).after).toMatchObject({ phase: 'reward', hp: 4 })
    expect(playTurn(drawnGuard).after).toMatchObject({ phase: 'combat', hp: 4 })
  })

  it('nie uwzględnia nieogłoszonej fazy ani przyszłych zamiarów', () => {
    const initial = combat(['hit', 'guard-test'], [[10, defend]], { hp: 4 })
    const changed = structuredClone(initial)
    changed.combat!.foes[0].enemy.intents.push(attack(20))
    changed.combat!.foes[0].enemy.phase = { atHp: 8, intents: [attack(18)] }
    const a = context(initial)
    const b = context(changed)
    expect(a).toEqual(b)
    expect(makeBot('balanced', botSeed)(a)).toEqual(makeBot('balanced', botSeed)(b))
  })

  it('rozlicza aktywne osłabienie, zapowiedziany atak i wyposażenie tą samą mechaniką', () => {
    const initial = combat(['hit', 'weak-test'], [[20, attack(9)]], { hp: 6 })
    initial.combat!.effects.weak = { amount: 1, turns: 2 }
    initial.equipment.weapon = 'valve-test'
    const config: Adventure = { ...definition, items: [...definition.items!, {
      id: 'valve-test', name: 'Narzędzie testowe', slot: 'weapon', rarity: 'common', attack: 2,
    }] }
    const { after } = playTurn(initial, config)
    expect(after).toMatchObject({ hp: 1, combat: { foes: [{ hp: 14 }] } })
  })

  it('rozpoznaje nieuniknioną porażkę i kończy turę mimo braku legalnych kart', () => {
    const initial = combat(['hard'], [[20, attack(12)]], { hp: 4, energy: 1 })
    expect(checkTurn(definition, initial)).toMatchObject({ survives: false, complete: true })
    const { after, plans } = playTurn(initial)
    expect(plans[0].chosen.outcome).toBe('defeat')
    expect(after.phase).toBe('defeat')
  })

  it('trzyma limit także przy darmowej energii i daje deterministyczny wynik', () => {
    const initial = combat(['spark', 'spark', 'hit', 'guard-test'], [[20, attack(11)]])
    const { view, deck } = context(initial)
    const plan = planTurn(view, deck, 0, true, 3)
    expect(plan).toMatchObject({ states: 3, limited: true })
    expect(planTurn(view, deck, 0, true, 3)).toEqual(plan)
    expect(act(definition, initial, plan.action)).not.toBe(initial)
  })
})
