import { act, createGame, observe } from '../../src/engine/game.ts'
import type { Adventure, Game, Room } from '../../src/engine/types.ts'
import { makeBot } from '../../src/simulation/bot.ts'
import { fixedAdventure, missionAdventure } from './adventure.ts'

const seeds = { map: 951171, combat: 921017 }
const corridor = (id: string, x: number, links: string[]): Room =>
  ({ id, x, y: 0, links, kind: 'empty', name: id, description: '' })

export function distantAid(hp: number) {
  const config: Adventure = { ...fixedAdventure, generation: undefined,
    rooms: [...fixedAdventure.rooms!.map(room => {
      if (room.id === 'entry') return { ...room, links: ['guardroom'] }
      if (room.id === 'camp') return { ...room, x: -3, y: 0, links: ['far-hall'] }
      if (room.id === 'guardroom') return { ...room, links: ['entry', 'throne', 'near-hall'] }
      return room
    }), corridor('near-hall', -1, ['guardroom', 'far-hall']), corridor('far-hall', -2, ['near-hall', 'camp'])],
  }
  const created = act(config, createGame(config, seeds), { type: 'start', starter: 'scout' })
  let state: Game = { ...created, roomId: 'camp', visited: ['entry', 'guardroom', 'near-hall', 'far-hall', 'camp'],
    resolved: ['entry', 'guardroom'] }
  const bot = makeBot('balanced', 17)
  const choose = (game: Game) => bot({ view: observe(config, game),
    deck: game.deck.map(id => config.cards.find(card => card.id === id)!), starters: [] })
  for (const room of ['far-hall', 'near-hall', 'guardroom']) {
    choose(state)
    state = act(config, state, { type: 'move', room })
  }
  state = { ...state, hp }
  const first = choose(state)
  const actions = []
  let current = state
  let next = first
  while (next && !current.combat && actions.length < 6) {
    actions.push(next)
    current = act(config, current, next)
    if (next.type === 'rest' || current.combat) break
    next = choose(current)
  }
  return { startHp: hp, endHp: current.hp, distance: 3, actions }
}

export function trapBudget(gold: number) {
  const config = missionAdventure
  const created = act(config, createGame(config, seeds), { type: 'start', starter: 'scout' })
  const trap = created.rooms.find(room => room.kind === 'trap')!
  const game = { ...created, roomId: trap.id, visited: [...created.visited, trap.id], hp: 5, gold }
  const action = makeBot('balanced', 17)({ view: observe(config, game),
    deck: game.deck.map(id => config.cards.find(card => card.id === id)!), starters: [] })!
  const after = act(config, game, action)
  return { action, hp: after.hp, gold: after.gold }
}
