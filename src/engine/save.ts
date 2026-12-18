import type { Adventure, Combat, Enemy, Game, Intent } from './types.ts'

export function updateExpeditionSave(game: Game, adventure: Adventure): Game {
  return game.adventure === 'sluice-below' && game.version === 1 && adventure.version === 2
    ? { ...game, version: adventure.version } : game
}

type OldCombat = Omit<Combat, 'foes' | 'target' | 'gold' | 'effects' | 'counter'> & {
  enemy: Enemy; enemyHp: number; enemyBlock: number; intent: Intent; intentIndex: number; secondPhase: boolean
}
type OldGame = Omit<Game, 'equipment' | 'reward' | 'combat'> & { combat: OldCombat | null }

export function upgradeSave(saved: unknown, version: number) {
  if (version !== 1 || !saved || typeof saved !== 'object' || !('game' in saved) || !saved.game) return saved
  const { combat, ...game } = saved.game as OldGame
  if (!combat) return { game: { ...game, combat: null, equipment: {}, reward: null } }
  const { enemy, enemyHp, enemyBlock, intentIndex, secondPhase, intent: _intent, ...turn } = combat
  return {
    game: {
      ...game, equipment: {}, reward: null,
      combat: {
        ...turn, gold: enemy.gold, target: 0, effects: {}, counter: 0,
        foes: [{ enemy, key: 0, hp: enemyHp, block: enemyBlock, intentIndex, secondPhase, summoned: false, effects: {} }],
      },
    },
  }
}
