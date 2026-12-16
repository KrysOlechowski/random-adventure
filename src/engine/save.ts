import { buildLayout } from '../generator/layout.ts'
import { updateQuests } from './expedition.ts'
import type { Adventure, Combat, Enemy, Game, Intent } from './types.ts'

export function updateExpeditionSave(game: Game, adventure: Adventure, previous: Adventure): Game {
  const updatedRewards = game.adventure === 'iron-keep' && game.version === 7 && adventure.version === 8
    || game.adventure === 'mycelial-hollow' && game.version === 4 && adventure.version === 5
    || game.adventure === 'sluice-below' && game.version === 1 && adventure.version === 2
  if (updatedRewards) return { ...game, version: adventure.version }

  const updatedVersion = game.adventure === 'iron-keep' && game.version === 6 && adventure.version === 8
    || game.adventure === 'mycelial-hollow' && game.version === 3 && adventure.version === 5
  if (!updatedVersion || !adventure.generation) return game

  const cache = game.adventure === 'iron-keep'
    ? buildLayout(adventure, game.seeds.map).find(room => room.site === 'drain-cache') : undefined
  const templates = Object.values(adventure.generation.templates).flat()
  const rooms = game.rooms.map(room => {
    if (room.id === cache?.id) room = { ...room, site: cache.site }
    if (game.resolved.includes(room.id) || (room.id === game.roomId && game.combat)) return room
    const template = templates.find(candidate => candidate.kind === room.kind && candidate.name === room.name)
    if (room.trap && template?.trap?.mechanism) return { ...room, trap: { ...room.trap, mechanism: template.trap.mechanism } }
    if (room.name === 'Kołyska pleśni' && template?.enemies) return { ...room, enemies: template.enemies }
    return room
  })
  const world = game.world
  const passage = world?.quests.passage
  const completedAs = previous.expedition?.quests.find(quest => quest.id === 'passage')
  const history = world && passage?.status === 'complete' && completedAs
    ? { ...world, quests: { ...world.quests, passage: { ...passage, completedAs } } } : world
  return updateQuests(adventure, { ...game, rooms, world: history, version: adventure.version })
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
