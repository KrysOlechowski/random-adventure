import { describe, expect, it } from 'vitest'
import pumpsJson from '../adventures/sluice-below.json'
import { act, createGame, observe } from '../src/engine/game'
import type { Action, Adventure, Card, Game, MerchantOffer, Room } from '../src/engine/types'
import { makeBot } from '../src/simulation/bot'
import type { ExpeditionDecision } from '../src/simulation/expedition-policy'
import { fixedAdventure, rewardAdventure } from './fixtures/adventure'
import { distantAid, trapBudget } from './fixtures/quality-route'

const seeds = { map: 45, combat: 17 }
const pumps = pumpsJson as unknown as Adventure
const spare: Card = { id: 'weak-hit', name: 'Słaby cios', cost: 2, effect: 'attack', amount: 1 }
const cards = [...fixedAdventure.cards, spare]

function atShop(hp: number, stock: MerchantOffer[], equipment: Game['equipment'] = {}, gold = 24) {
  const config: Adventure = { ...fixedAdventure, cards, items: rewardAdventure.items,
    rules: { ...fixedAdventure.rules, deck: { min: 3, rewards: cards.map(card => card.id) } },
    expedition: { quests: [], ...(stock.length && { merchant: { afterWins: [], stock } }) } }
  const game = act(config, createGame(config, seeds), { type: 'start', starter: 'scout' })
  return { config, game: { ...game, hp, gold, equipment, world: { quests: {}, modifiers: [],
    merchant: { roomId: game.roomId, bought: [] } } } }
}

function context(config: Adventure, game: Game) {
  const view = observe(config, game)
  return { view, deck: view.deck.map(id => config.cards.find(card => card.id === id)!), starters: [] }
}

function decide(config: Adventure, game: Game) {
  const choose = makeBot('balanced', 17, { expeditionPolicy: 'competent' })
  return choose(context(config, game))
}

function setRoom(game: Game, changes: Partial<Room>) {
  return game.rooms.map(room => room.id === game.roomId ? { ...room, ...changes } : room)
}

const heal = { id: 'aid', kind: 'heal', amount: 10, price: 8 } as const
const buckler = { id: 'shield', kind: 'item', item: 'buckler', price: 10 } as const
const weaker = { id: 'weak', kind: 'item', item: 'sabre', price: 3 } as const

describe('polityka decyzji poza walką', () => {
  it('zmienia wybór przy odległym leczeniu i za małej kwocie na bezpieczne przejście', () => {
    expect(distantAid(5)).toMatchObject({ endHp: 17, distance: 3, actions: [
      { type: 'move', room: 'near-hall' }, { type: 'move', room: 'far-hall' },
      { type: 'move', room: 'camp' }, { type: 'rest' },
    ] })
    expect(distantAid(40).actions).toEqual([{ type: 'move', room: 'throne' }])
    expect(trapBudget(8)).toMatchObject({ action: { type: 'trap', choice: 'pay' }, hp: 5 })
    expect(trapBudget(0)).toMatchObject({ action: { type: 'trap', choice: 'risk' }, hp: 1 })
  })

  it('kupuje leczenie przy krytycznym zdrowiu i odkłada pieniądze przy pełnym zdrowiu', () => {
    const { config, game } = atShop(5, [heal])
    expect(decide(config, game)).toEqual({ type: 'visitShop', offer: heal.id })
    expect(decide(config, { ...game, hp: game.maxHp })?.type).toBe('move')
  })

  it('odrzuca słabsze wyposażenie także po otwarciu okna zakupu', () => {
    const { config, game } = atShop(40, [weaker], { weapon: 'war-axe' })
    expect(decide(config, game)?.type).toBe('move')
    const quote = act(config, game, { type: 'visitShop', offer: weaker.id })
    expect(decide(config, quote)).toEqual({ type: 'skipReward' })
    expect(decide(config, { ...quote, reward: { kind: 'item', item: 'sabre' } })).toEqual({ type: 'skipReward' })
  })

  it('wybiera korzystniejszą ofertę i objaśnia możliwy drugi zakup', () => {
    const expensive = { ...heal, id: 'expensive', price: 12 }
    const { config, game } = atShop(5, [expensive, heal, { ...buckler, price: 2 }], {}, 10)
    const decisions: ExpeditionDecision[] = []
    const choose = makeBot('balanced', 17, { onExpeditionDecision: decision => decisions.push(decision) })
    const action = choose(context(config, game))
    expect(action).toEqual({ type: 'visitShop', offer: heal.id })
    expect(decisions[0].selected?.nextPurchase).toBe(buckler.id)
    expect(decisions[0].options.some(option => option.destination)).toBe(true)
    const after = act(config, game, action!)
    expect(choose(context(config, after))).toEqual({ type: 'visitShop', offer: buckler.id })
  })

  it('wycenia dalszy zakup tak samo przy odwróconej kolejności ofert', () => {
    const stock = [heal, { ...buckler, price: 2 }]
    function contributions(offers: MerchantOffer[]) {
      const { config, game } = atShop(5, offers, {}, 10)
      let decision: ExpeditionDecision | undefined
      makeBot('balanced', 17, { onExpeditionDecision: value => { decision = value } })(context(config, game))
      return Object.fromEntries(decision!.options.flatMap(({ action, factors }) =>
        action.type === 'visitShop' ? [[action.offer, factors.followUp]] : []))
    }
    const forward = contributions(stock)
    expect(forward.aid).toBeGreaterThan(0)
    expect(forward).toEqual(contributions([...stock].reverse()))
  })

  it('rezygnuje z kosztownej oferty o małej wartości i z karty pogarszającej dobór', () => {
    const { config, game } = atShop(40, [{ ...buckler, price: 22 }])
    const deck = ['strike', 'cleave', 'guard', 'bastion', 'double', 'salve']
    expect(decide(config, { ...game, deck })?.type).toBe('move')
    const reward = { ...game, phase: 'reward' as const, deck,
      reward: { kind: 'cards' as const, offers: [spare.id] } }
    expect(decide(config, reward)).toEqual({ type: 'skipReward' })
  })

  it('zmienia wybór tych samych kart zależnie od luki w bieżącej talii', () => {
    const { config, game } = atShop(25, [])
    const reward = { ...game, phase: 'reward' as const,
      reward: { kind: 'cards' as const, offers: ['double', 'bastion'] } }
    const poorAttack = ['strike', 'guard', 'guard', 'bastion', 'salve', 'guard']
    const poorDefense = ['strike', 'cleave', 'double', 'guard', 'strike', 'salve']
    expect(decide(config, { ...reward, deck: poorAttack })).toEqual({ type: 'takeCard', card: 'double' })
    expect(decide(config, { ...reward, deck: poorDefense })).toEqual({ type: 'takeCard', card: 'bastion' })
  })

  it('uwzględnia koszt energii i możliwość wykorzystania premii sprzętu w talii', () => {
    const expensive: Card = { id: 'heavy', name: 'Ciężki cios', cost: 3, effect: 'attack', amount: 21 }
    const { config, game } = atShop(30, [])
    const variant = { ...config, cards: [...config.cards, expensive] }
    const reward = { ...game, phase: 'reward' as const,
      reward: { kind: 'cards' as const, offers: ['heavy'] } }
    expect(decide(variant, reward)).toEqual({ type: 'skipReward' })
    const highDraw = { ...variant, rules: { ...variant.rules, draw: 6 } }
    expect(decide(highDraw, reward)).toEqual({ type: 'skipReward' })
    expect(decide(highDraw, { ...reward, deck: [...game.deck, 'rush'] })).toEqual({ type: 'takeCard', card: 'heavy' })
    const weapon: Game = { ...game, phase: 'reward', reward: { kind: 'item', item: 'war-axe' } }
    expect(decide(config, weapon)).toEqual({ type: 'equip' })
  })

  it('waży zdrowie i konsekwencje porażki przy pułapce i wydarzeniu', () => {
    const { config, game } = atShop(5, [])
    const event = setRoom(game, { kind: 'event', event: [
      { id: 'risky', label: 'Kosztowny wysiłek', hp: -4, gold: 30 }, { id: 'safe', label: 'Odpoczynek', hp: 2 },
    ] })
    const state = { ...game, resolved: [], rooms: event }
    expect(decide(config, state)).toEqual({ type: 'event', choice: 'safe' })
    expect(decide(config, { ...state, hp: game.maxHp })).toEqual({ type: 'event', choice: 'risky' })
    const trap = { ...game, resolved: [], rooms: setRoom(game, { kind: 'trap', trap: {
      damage: 8, toll: 4, mechanism: { clue: 'Zagadkowy mechanizm.', parts: ['Lewo', 'Prawo'], safe: 0 },
    } }) }
    expect(decide(config, trap)).toEqual({ type: 'trap', choice: 'pay' })
  })

  it('wraca po znane leczenie przy krytycznym zdrowiu, a następnie rusza ku finałowi bez zapętlenia', () => {
    const game = act(fixedAdventure, createGame(fixedAdventure, seeds), { type: 'start', starter: 'scout' })
    const start = { ...game, roomId: 'camp', visited: ['entry', 'camp', 'guardroom'], resolved: ['entry', 'guardroom'] }
    const choose = makeBot('balanced', 17)
    expect(choose(context(fixedAdventure, start))).toEqual({ type: 'move', room: 'entry' })
    let current = { ...start, roomId: 'guardroom', hp: 5 }
    const actions = [
      { type: 'move', room: 'entry' }, { type: 'move', room: 'camp' }, { type: 'rest' },
      { type: 'move', room: 'entry' }, { type: 'move', room: 'guardroom' }, { type: 'move', room: 'throne' },
    ]
    for (const expected of actions) {
      const action = choose(context(fixedAdventure, current))
      expect(action).toEqual(expected)
      const after = act(fixedAdventure, current, action!)
      expect(after).not.toBe(current)
      current = after
    }
    expect(current.phase).toBe('combat')
    expect(decide(fixedAdventure, { ...start, roomId: 'guardroom' })).toEqual({ type: 'move', room: 'throne' })
  })

  it('podąża za śladem celu wymaganej misji, choć obok jest bliższa według kolejności mapy odnoga', () => {
    const { config, game } = atShop(35, [])
    const quest = { id: 'key-quest', name: 'Odnajdź skrytkę', description: '', gold: 10,
      goal: { kind: 'visit' as const, site: 'hidden-cache' } }
    const variant = { ...config, expedition: { quests: [quest], gate: { requires: [quest.id] } } }
    const state = { ...game, rooms: game.rooms.map(room => room.id === 'guardroom' ? { ...room, site: quest.goal.site } : room),
      world: { quests: { [quest.id]: { started: 0, status: 'active' as const } }, modifiers: [], merchant: null } }
    expect(observe(variant, state).expedition?.quests[0].goal).toEqual({ kind: 'visit' })
    expect(decide(variant, state)).toEqual({ type: 'move', room: 'guardroom' })
    const after = act(variant, state, { type: 'move', room: 'guardroom' })
    expect(after.world?.quests[quest.id]?.status).toBe('complete')
  })

  it('przerywa powtarzanie kierunku podczas marszu bez odkryć i innych zmian stanu', () => {
    const { config, game } = atShop(40, [])
    const room = (id: string, x: number, links: string[]): Room => ({ id, x, y: 0, links, kind: 'empty', name: id, description: '' })
    const rooms = [
      room('fork', 0, ['west', 'east']), room('west', -1, ['fork', 'westFrontier']),
      room('east', 1, ['fork', 'eastFrontier']), room('westFrontier', -2, ['west']), room('eastFrontier', 2, ['east']),
    ]
    const state = { ...game, roomId: 'fork', rooms, visited: ['fork', 'west', 'east'], resolved: ['fork'],
      world: { ...game.world, merchant: null, quests: {}, modifiers: [] } }
    const choose = makeBot('balanced', 17)
    expect(choose(context(config, state))).toEqual({ type: 'move', room: 'west' })
    choose(context(config, { ...state, roomId: 'west' }))
    // Replay a return without progress and verify the alternative frontier is used.
    expect(choose(context(config, state))).toEqual({ type: 'move', room: 'east' })
    expect(choose(context(config, { ...state, roomId: 'east' }))).toEqual({ type: 'move', room: 'eastFrontier' })
  })
})

describe('granica jawnych danych poza walką', () => {
  it('zachowuje wskazany kierunek przy zmianach ukrytego rozdziału, mapy, RNG, przyszłych nagród i ofert', () => {
    const game = createGame(pumps, seeds)
    const started = act(pumps, game, { type: 'start', starter: pumps.starters[0].id })
    const visible = observe(pumps, started)
    expect(visible.story?.next?.roomId).toBeUndefined()
    const chapter = started.rooms.find(room => room.chapter === visible.story?.next?.id)!
    expect(visible.map.some(tile => tile.id === chapter.id)).toBe(false)
    const rename = (id: string) => id === chapter.id ? 'hidden-id' : id
    const altered = { ...started, seeds: { map: 1, combat: 99 }, rng: 700,
      rooms: started.rooms.map(room => ({ ...room, id: rename(room.id), links: room.links.map(rename),
        ...(room.id === chapter.id && { enemy: 'hidden-enemy', loot: { gold: 90 }, description: 'hidden' }) })),
    }
    const variant: Adventure = { ...pumps, rules: { ...pumps.rules, deck: { ...pumps.rules.deck!, rewards: ['shear'] } },
      expedition: { ...pumps.expedition!, merchant: { afterWins: [1], stock: pumps.expedition!.merchant!.stock.slice(0, 1) } } }
    expect(observe(variant, altered)).toEqual(visible)
    const decision = decide(pumps, started)
    expect(decision).toEqual({ type: 'move', room: visible.story?.trail })
    expect(decide(variant, altered)).toEqual(decision)
  })

  it('pomija kolejność wewnętrznej listy komnat i odkrytych połączeń', () => {
    const game = act(fixedAdventure, createGame(fixedAdventure, seeds), { type: 'start', starter: 'scout' })
    const altered = { ...game, rooms: [...game.rooms].reverse().map(room => ({ ...room, links: [...room.links].reverse() })) }
    expect(decide(fixedAdventure, altered)).toEqual(decide(fixedAdventure, game))
  })

  it('wybiera tę samą próbę rozbrojenia przy przeciwnej ukrytej odpowiedzi', () => {
    const { config, game } = atShop(24, [])
    const trap = (safe: 0 | 1) => ({ ...game, resolved: [], rooms: setRoom(game, {
      kind: 'trap', trap: { damage: 6, mechanism: { clue: 'Wybierz dźwignię.', parts: ['Lewa', 'Prawa'], safe } },
    }) })
    const first = trap(0)
    const second = trap(1)
    expect(observe(config, first)).toEqual(observe(config, second))
    const action = decide(config, first)!
    expect(action).toMatchObject({ type: 'trap' })
    expect(decide(config, second)).toEqual(action)
    expect(act(config, first, action).hp).not.toBe(act(config, second, action).hp)
  })

  it('ukrywa przyszły epilog wydarzenia mimo widocznej konsekwencji dla finału', () => {
    const { config, game } = atShop(24, [])
    const event = (epilogue: string) => ({ ...game, resolved: [], rooms: setRoom(game, { kind: 'event', event: [
      { id: 'test', label: 'Pociągnij dźwignię', finale: { bossHp: 3, epilogue } },
    ] }) })
    expect(observe(config, event('A'))).toEqual(observe(config, event('B')))
    expect(decide(config, event('A'))).toEqual(decide(config, event('B')))
  })
})
