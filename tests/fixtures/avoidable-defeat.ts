import definition from '../../adventures/sluice-below.json' with { type: 'json' }
import { createGame } from '../../src/engine/game.ts'
import type { Action, Adventure, Enemy, Game } from '../../src/engine/types.ts'

export const adventure = definition as unknown as Adventure
export const botSeed = 17
export const winningActions: Action[] = [{ type: 'play', key: 0 }, { type: 'play', key: 1 }]

export function avoidableDefeat(): Game {
  const initial = createGame(adventure, { map: 45, combat: 1 })
  const room = initial.rooms.find(room => room.kind === 'battle')!
  const deck = ['shear', 'joint', 'brass']
  const enemy: Enemy = { ...adventure.enemies[0], hp: 10, intents: [{ kind: 'attack', amount: 15 }] }
  return {
    ...initial, phase: 'combat', roomId: room.id, visited: [...initial.visited, room.id], hp: 3, deck,
    combat: {
      foes: [{ enemy, key: 0, hp: 10, block: 0, intentIndex: 0, secondPhase: false, summoned: false, effects: {} }],
      target: 0, gold: enemy.gold, effects: {}, counter: 0, turn: 1, energy: 2, block: 0, draw: [],
      hand: deck.map((cardId, key) => ({ cardId, key, used: 0 })), discard: [],
    },
  }
}
