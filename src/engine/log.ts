import type { Game } from './types.ts'

export function note(game: Game, message: string): Game {
  return { ...game, log: [...game.log.slice(-5), message] }
}
