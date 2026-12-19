import { describe, expect, it } from 'vitest'
import definition from '../adventures/sluice-below.json'
import { openMerchant } from '../src/engine/expedition'
import { act, createGame, observe } from '../src/engine/game'
import type { Adventure, Game, Room } from '../src/engine/types'

const pumps = definition as unknown as Adventure
const start = (map = 45) => act(pumps, createGame(pumps, { map, combat: 17 }), { type: 'start', starter: 'mechanic' })
const at = (game: Game, room: Room): Game => ({ ...game, roomId: room.id, visited: [...new Set([...game.visited, room.id])] })
const find = (game: Game, match: (room: Room) => boolean) => game.rooms.find(match)!
const move = (game: Game, room: string) => act(pumps, game, { type: 'move', room })
const reload = (game: Game): Game => JSON.parse(JSON.stringify(game))

describe('Gdy stanęły pompy 5E', () => {
  it('ogranicza bazową energię do trzech i zachowuje wartość wyboru w rozdzielni', () => {
    const initial = { ...start(), hp: 20, gold: 40 }
    const logbook = find(initial, room => room.chapter === 'logbook')
    const routing = find(initial, room => room.chapter === 'routing')
    const charged = act(pumps, at(initial, logbook), { type: 'event', choice: 'sketch' })
    expect(observe(pumps, initial).battleRules.energy).toBe(2)
    expect(charged.baseEnergy).toBe(3)

    const atRouting = at(charged, routing)
    const cistern = { type: 'event', choice: 'cistern' } as const
    expect(observe(pumps, atRouting).expedition?.event.find(option => option.id === 'cistern')).toMatchObject({
      energy: 0, hp: 12, finale: { startBlock: 10 },
    })
    const healed = act(pumps, atRouting, cistern)
    expect(healed).toMatchObject({ baseEnergy: 3, hp: charged.hp + 12 })
    expect(act(pumps, at(initial, routing), cistern).baseEnergy).toBe(3)

    const battery = find(initial, room => room.name === 'Szafa akumulatorów')
    expect(act(pumps, at(healed, battery), { type: 'event', choice: 'charge' }).baseEnergy).toBe(3)
    const battle = find(initial, room => room.kind === 'battle' && !room.chapter)
    const fighting = move({ ...healed, roomId: battle.links[0] }, battle.id)
    expect(fighting.combat?.energy).toBe(3)
    expect(act(pumps, fighting, { type: 'endTurn' }).combat?.energy).toBe(3)
  })

  it('liczy powroty w terminie i przyznaje pomoc tylko po dotarciu na czas', () => {
    const initial = start()
    const source = find(initial, room => room.npc?.quest === 'beacon')
    const destination = find(initial, room => room.site === 'signal-window')
    const accepted = act(pumps, at(initial, source), { type: 'acceptQuest' })
    const approach = move(accepted, destination.links[0])
    expect(move(approach, destination.id)).toBe(approach)
    const resolved = act(pumps, approach, { type: 'trap', choice: 'part-0' })
    const success = move(reload(resolved), destination.id)
    expect(success.world?.quests.beacon?.status).toBe('complete')
    expect(success.gold - accepted.gold).toBe(10)
    expect(observe(pumps, success).pressure?.value).toBe(0)
    const late = move(move(move(resolved, source.id), approach.roomId), destination.id)
    expect(late.world?.quests.beacon?.status).toBe('expired')
    expect(late.gold).toBe(accepted.gold)
  })

  it('pokazuje zalany podest na mapie jeszcze przed ruchem i otwiera go po obniżeniu poziomu', () => {
    const initial = start()
    const chest = find(initial, room => room.floodedAt === 13)
    const valve = find(initial, room => room.id === chest.links[0])
    const high = at({ ...initial, world: { ...initial.world!, pressure: 12 } }, valve)
    expect(observe(pumps, high).map.find(room => room.id === chest.id)?.locked).toContain('13')
    expect(move(high, chest.id)).toBe(high)
    const drained = act(pumps, high, { type: 'event', choice: 'cool' })
    expect(drained.world?.pressure).toBe(7)
    expect(move(drained, chest.id).roomId).toBe(chest.id)
  })

  it('sprawdza efekt wybranej kopii i przywraca kartę po jednej walce', () => {
    const initial = start()
    const room = find(initial, room => !!room.event?.some(choice => choice.id === 'shatter'))
    const visit = at(initial, room)
    const view = observe(pumps, visit)
    const option = view.expedition!.event.find(choice => choice.id === 'shatter')!
    expect(option.detail).toContain('niszczenie obrony')
    expect(act(pumps, visit, { type: 'event', choice: option.id, card: 999 })).toBe(visit)
    const [{ key }] = option.uses
    const used = act(pumps, visit, { type: 'event', choice: option.id, card: key })
    expect(used.deck).toEqual(initial.deck)
    expect(used.world?.committedCard).toBe(key)
    const fight = move(reload(used), room.links.find(id => find(initial, room => room.id === id).kind === 'battle')!)
    expect(fight.phase).toBe('combat')
    expect([...fight.combat!.hand, ...fight.combat!.draw].some(card => card.key === key)).toBe(false)
    const combat = fight.combat!
    const hand = combat.hand.find(card => ['shear', 'hook', 'arc', 'lever', 'vent'].includes(card.cardId))!
    const weakened = { ...fight, combat: { ...combat, energy: 5, foes: combat.foes.map(foe => ({ ...foe, hp: 1 })) } }
    const won = act(pumps, weakened, { type: 'play', key: hand.key })
    expect(won.phase).toBe('reward')
    expect(won.world?.committedCard).toBeUndefined()
    expect(won.deck).toEqual(initial.deck)
  })

  it('losuje oba wyniki ryzyka z zapisanego stanu i rozlicza faktyczną nagrodę lub szkodę', () => {
    const outcomes = new Set<boolean>()
    for (let seed = 0; seed < 16; seed++) {
      const initial = start(seed)
      const event = find(initial, room => !!room.event?.some(choice => choice.id === 'pry'))
      const visit = at(initial, event)
      const action = { type: 'event', choice: 'pry' } as const
      expect(observe(pumps, visit).expedition?.event.find(option => option.id === 'pry')?.detail).toContain('65%')
      const resolved = act(pumps, visit, action)
      expect(act(pumps, reload(visit), action)).toEqual(resolved)
      expect(act(pumps, resolved, action)).toBe(resolved)
      expect(resolved.rng).toBe(visit.rng)
      const success = resolved.gold > visit.gold
      outcomes.add(success)
      expect(resolved.gold - visit.gold).toBe(success ? 15 : 0)
      expect(resolved.hp - visit.hp).toBe(success ? 0 : -6)
    }
    expect(outcomes.size).toBe(2)
  })

  it('zapamiętuje zakup po powrocie i wybiera inne towary podczas kolejnej wizyty', () => {
    const initial = start()
    const [first, second] = initial.rooms.filter(room => room.kind === 'battle')
    const cleared = { ...at(initial, first), resolved: [...initial.resolved, first.id, second.id], wins: 2, hp: 30, gold: 70 }
    const visit = openMerchant(pumps, cleared)
    const stock = visit.world!.merchant!.stock!
    expect(openMerchant(pumps, reload(cleared)).world?.merchant?.stock).toEqual(stock)
    expect(visit.rng).toBe(cleared.rng)
    const paid = act(pumps, visit, { type: 'visitShop', offer: 'heal' })
    const back = move(move(reload(paid), first.links[0]), first.id)
    expect(back.world?.merchant).toMatchObject({ stock, bought: ['heal'] })
    expect(act(pumps, back, { type: 'visitShop', offer: 'heal' })).toBe(back)
    const next = openMerchant(pumps, { ...at(back, second), wins: 5 })
    const nextStock = next.world!.merchant!.stock!
    expect(nextStock.filter(id => id !== 'heal' && id !== 'remove').some(id => stock.includes(id))).toBe(false)
  })
})
