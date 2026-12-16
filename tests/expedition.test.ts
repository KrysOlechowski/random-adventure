import { describe, expect, it } from 'vitest'
import definition from '../adventures/legacy/iron-keep-v4.json'
import { act, createGame, observe } from '../src/engine/game'
import { buildLayout } from '../src/generator/layout'
import { discoveryCosts, routesFrom } from '../src/generator/paths'
import { validateLayout } from '../src/validation/layout'
import type { Adventure, Game, Room } from '../src/engine/types'

const adventure = definition as unknown as Adventure
const game = act(adventure, createGame(adventure, { map: 45, combat: 17 }), { type: 'start', starter: 'scout' })
const entrance = game.rooms.find(room => room.kind === 'entrance')!
const boss = game.rooms.find(room => room.kind === 'boss')!
const firstBattle = game.rooms.find(room => room.kind === 'battle')!
const requiredNpc = game.rooms.find(room => room.npc?.quest === 'passage')!
const optionalNpc = game.rooms.find(room => room.npc?.quest === 'seal')!
const site = game.rooms.find(room => room.site === 'ash-seal')!
const trap = game.rooms.find(room => room.kind === 'trap')!

function from(room: Room, state = game): Game {
  return { ...state, phase: 'map', roomId: room.id, visited: [...new Set([...state.visited, room.id])] }
}

function enter(room: Room, state = game): Game {
  const approach = state.rooms.find(candidate => candidate.id === room.links[0])!
  return act(adventure, from(approach, state), { type: 'move', room: room.id })
}

function win(state: Game): Game {
  const fighting = enter(firstBattle, state)
  const combat = { ...fighting.combat!,
    foes: fighting.combat!.foes.map(foe => ({ ...foe, hp: 1, block: 0 })),
    hand: [{ cardId: 'sweep', used: 0, key: 0 }],
  }
  return act(adventure, { ...fighting, combat }, { type: 'play', key: 0 })
}

describe('misje i finał', () => {
  it('wymaga ukończenia misji wejściowej, zlicza wcześniejsze wygrane i przyznaje złoto raz', () => {
    const approach = game.rooms.find(room => room.id === boss.links[0])!
    const blocked = from(approach)
    expect(act(adventure, blocked, { type: 'move', room: boss.id })).toBe(blocked)
    expect(observe(adventure, blocked).map.find(room => room.id === boss.id)).toMatchObject({ reachable: false, kind: null })

    const ready = from(requiredNpc, { ...game, wins: 2 })
    const accepted = act(adventure, ready, { type: 'acceptQuest' })
    expect(accepted.world?.quests.passage?.status).toBe('complete')
    expect(accepted.gold).toBe(22)
    expect(act(adventure, accepted, { type: 'acceptQuest' })).toBe(accepted)
    const battle = enter(boss, accepted)
    expect(battle.phase).toBe('combat')
    expect(battle.combat?.foes[0].hp).toBe(34)
  })

  it('zalicza cel w ostatnim dozwolonym odkryciu, ignoruje cofanie i osłabia bossa', () => {
    const known = routesFrom(game.rooms, entrance.id).get(optionalNpc.id)!.map(room => room.id)
    const approached = from(optionalNpc, { ...game, wins: 3, visited: known })
    const accepted = act(adventure, approached, { type: 'acceptQuest' })
    const [back] = optionalNpc.links
    expect(observe(adventure, accepted).map.find(room => room.id === back)?.hint).toBe(true)
    const walked = act(adventure, accepted, { type: 'move', room: back })
    expect(observe(adventure, walked).expedition?.quests[0].remaining).toBe(4)
    const approach = game.rooms.find(room => room.id === site.links[0])!
    const near = [...new Set([...known, approach.id])]
    const extras = game.rooms.filter(room => !near.includes(room.id) && room.id !== site.id).slice(0, known.length + 3 - near.length)
    const before = { ...accepted, visited: [...near, ...extras.map(room => room.id)] }
    expect(observe(adventure, before).expedition?.quests[0].remaining).toBe(1)
    const reached = enter(site, before)
    expect(reached.world?.quests.seal?.status).toBe('complete')
    expect(reached.gold).toBe(25)
    const requiredDone = act(adventure, from(requiredNpc, reached), { type: 'acceptQuest' })
    expect(enter(boss, requiredDone).combat?.foes[0].hp).toBe(28)
  })

  it('po upływie terminu zachowuje dostęp do finału bez premii opcjonalnej', () => {
    const accepted = act(adventure, from(optionalNpc, { ...game, wins: 3 }), { type: 'acceptQuest' })
    const approach = game.rooms.find(room => room.id === site.links[0])!
    const away = game.rooms.find(room => room.kind === 'battle' && !accepted.visited.includes(room.id))!
    const parent = game.rooms.find(room => room.id === away.links[0])!
    const visited = [...new Set([...accepted.visited, parent.id, ...game.rooms.filter(room => !accepted.visited.includes(room.id)
      && ![site.id, parent.id, away.id].includes(room.id)).slice(0, 2).map(room => room.id)])]
    const expired = enter(away, { ...accepted, visited })
    expect(expired.world?.quests.seal?.status).toBe('expired')
    const reached = enter(site, from(approach, expired))
    expect(reached.gold).toBe(accepted.gold)
    const access = act(adventure, from(requiredNpc, reached), { type: 'acceptQuest' })
    expect(enter(boss, access).combat?.foes[0].hp).toBe(34)
  })

  it('odrzuca cel za zamkniętym finałem i termin krótszy niż trasa odkrywania', () => {
    const unreachable = game.rooms.map(room => room.id === site.id ? { ...room, site: undefined }
      : room.id === boss.id ? { ...room, site: site.site } : room)
    expect(validateLayout(adventure, unreachable)).toContain('Nieosiągalny cel misji przed finałem: seal')
    const shortest = { ...adventure, expedition: { ...adventure.expedition!,
      quests: adventure.expedition!.quests.map(quest => quest.id === 'seal' ? { ...quest, limit: 1 } : quest) } }
    const costs = discoveryCosts(game.rooms, entrance, optionalNpc, new Set([boss.id]))
    const distant = game.rooms.find(room => (costs.get(room.id) ?? 0) > 1)!
    const late = game.rooms.map(room => room.id === site.id ? { ...room, site: undefined }
      : room.id === distant.id ? { ...room, site: site.site } : room)
    expect(validateLayout(shortest, late)).toContainEqual(expect.stringContaining('Za krótki termin misji: seal'))
    const mandatoryTimed = { ...shortest, expedition: { ...shortest.expedition, gate: { requires: ['seal'] } } }
    expect(() => buildLayout(mandatoryTimed, 45)).toThrow('Blokada finału wymaga istniejących misji bez terminu.')
  })
})

describe('pułapki i wydarzenia', () => {
  it('pozwala się wycofać i gwarantuje przejście przy jednym punkcie życia oraz bez złota', () => {
    const fromRoom = game.rooms.find(room => room.id === trap.links[0])!
    const next = trap.links.find(id => id !== fromRoom.id)!
    const arrived = enter(trap, { ...game, hp: 1, gold: 0 })
    expect(act(adventure, arrived, { type: 'move', room: next })).toBe(arrived)
    expect(act(adventure, arrived, { type: 'trap', choice: 'disarm' })).toBe(arrived)
    expect(act(adventure, arrived, { type: 'trap', choice: 'pay' })).toBe(arrived)
    expect(act(adventure, arrived, { type: 'move', room: fromRoom.id }).roomId).toBe(fromRoom.id)
    const solved = act(adventure, arrived, { type: 'trap', choice: 'risk' })
    expect(solved.hp).toBe(1)
    expect(act(adventure, solved, { type: 'move', room: next }).roomId).toBe(next)
    expect(act(adventure, solved, { type: 'trap', choice: 'risk' })).toBe(solved)
  })

  it('nalicza ostatnie odkrycie do działania modyfikatora i nie powtarza wydarzenia', () => {
    const worldRoom = game.rooms.find(room => room.kind === 'event')!
    const event = { ...worldRoom, event: [{ id: 'oath', label: 'Przysięga', gold: -4, modifier: 'iron-oath' }] }
    const arrived = from(event, { ...game, rooms: game.rooms.map(room => room.id === event.id ? event : room) })
    const active = act(adventure, arrived, { type: 'event', choice: 'oath' })
    expect(active.gold).toBe(6)
    expect(observe(adventure, active).expedition?.modifiers[0]).toMatchObject({ remaining: 3 })
    expect(act(adventure, active, { type: 'event', choice: 'oath' })).toBe(active)
    const parent = game.rooms.find(room => room.id === firstBattle.links[0])!
    const others = game.rooms.filter(room => ![...active.visited, firstBattle.id, parent.id].includes(room.id))
    const nearlyExpired = { ...active, visited: [...active.visited, parent.id, others[0].id] }
    const protectedFight = enter(firstBattle, nearlyExpired)
    expect(protectedFight.combat?.block).toBe(4)
    expect(observe(adventure, protectedFight).expedition?.modifiers).toEqual([])
    const later = enter(firstBattle, { ...nearlyExpired, visited: [...nearlyExpired.visited, others[1].id] })
    expect(later.combat?.block).toBe(0)
  })
})

describe('handlarz', () => {
  it('pojawia się po drugiej i piątej wygranej, sprzedaje leczenie raz i znika po wyjściu', () => {
    for (const wins of [1, 4]) {
      const result = win({ ...game, wins, hp: 21 })
      expect(result.world?.merchant?.roomId).toBe(firstBattle.id)
      const looted = act(adventure, result, { type: 'skipReward' })
      expect(looted.gold).toBe(result.gold)
      const healed = act(adventure, looted, { type: 'visitShop', offer: 'salve' })
      expect(healed.hp).toBe(31)
      expect(healed.gold).toBe(looted.gold - 12)
      expect(act(adventure, healed, { type: 'visitShop', offer: 'salve' })).toBe(healed)
      const out = act(adventure, healed, { type: 'move', room: firstBattle.links[0] })
      expect(out.world?.merchant).toBeNull()
      const back = act(adventure, out, { type: 'move', room: firstBattle.id })
      expect(observe(adventure, back).expedition?.merchant).toBeNull()
      expect(back.gold).toBe(healed.gold)
    }
  })

  it('pobiera cenę po zatwierdzeniu karty lub przedmiotu i nie usuwa ostatniej obrony', () => {
    const result = win({ ...game, wins: 1, gold: 80 })
    const looted = act(adventure, result, { type: 'skipReward' })
    const quoted = act(adventure, looted, { type: 'visitShop', offer: 'double' })
    expect(quoted.gold).toBe(looted.gold)
    const canceled = act(adventure, quoted, { type: 'skipReward' })
    expect(canceled.world?.merchant?.bought).toEqual([])
    const bought = act(adventure, quoted, { type: 'takeCard', card: 'double' })
    expect(bought.deck).toContain('double')
    expect(bought.gold).toBe(looted.gold - 25)
    const forbidden = act(adventure, bought, { type: 'visitShop', offer: 'prune', remove: 2 })
    expect(forbidden).toBe(bought)
    const trimmed = act(adventure, bought, { type: 'visitShop', offer: 'prune', remove: 3 })
    expect(trimmed.deck).not.toContain('salve')
    expect(trimmed.gold).toBe(bought.gold - 15)
    expect(act(adventure, trimmed, { type: 'visitShop', offer: 'prune', remove: 0 })).toBe(trimmed)
    const item = act(adventure, trimmed, { type: 'visitShop', offer: 'buckler' })
    const equipped = act(adventure, item, { type: 'equip' })
    expect(equipped.gold).toBe(trimmed.gold - 15)
    expect(equipped.equipment.shield).toBe('buckler')
  })
})

it('utrzymuje budżety komnat i wykonalność misji dla wielu topologii', () => {
  for (let seed = 0; seed < 100; seed++) {
    const rooms = buildLayout(adventure, seed)
    const finale = rooms.find(room => room.kind === 'boss')!
    const route = routesFrom(rooms, 'entry').get(finale.id)!
    expect(route.some(room => room.npc?.quest === 'passage')).toBe(true)
    expect(rooms.filter(room => room.kind === 'npc').length).toBeGreaterThanOrEqual(2)
    expect(rooms.some(room => room.kind === 'event')).toBe(true)
  }
})
