import type { GameView } from '../engine/game.ts'
import type { Action, BattleObjective, Card, ControlKind, EnemyLevel, Seeds } from '../engine/types.ts'

export const strategies = ['balanced', 'offense', 'defense', 'explore', 'rush', 'cautious', 'random'] as const
export type Strategy = typeof strategies[number]
export const combatPolicies = ['greedy', 'planner'] as const
export type CombatPolicy = typeof combatPolicies[number]
export function defaultCombatPolicy(strategy: Strategy): CombatPolicy {
  return strategy === 'balanced' ? 'planner' : 'greedy'
}
export const expeditionPolicies = ['legacy', 'competent'] as const
export type ExpeditionPolicy = typeof expeditionPolicies[number]
export function defaultExpeditionPolicy(strategy: Strategy): ExpeditionPolicy {
  return strategy === 'balanced' ? 'competent' : 'legacy'
}
export const deckSizes = [3, 4, 5, 6, 7] as const
export type DeckSize = typeof deckSizes[number]

export interface Scenario extends Seeds {
  bot: number
  strategy: Strategy
  combatPolicy?: CombatPolicy
  expeditionPolicy?: ExpeditionPolicy
  deckSize?: DeckSize
}

export interface ChoiceContext {
  view: GameView
  deck: Card[]
  starters: { id: string; cards: Card[] }[]
}

export interface TraceEntry {
  step: number
  action: Action
  phase: GameView['phase']
  room: string
  hp: number
  gold: number
  turn?: number
  message?: string
}

export type Outcome = 'win' | 'defeat' | 'stalled' | 'cycle' | 'limit' | 'invalid'
export interface Fight {
  won: boolean
  boss: boolean
  turns: number
  hpLost: number
  hpHealed: number
  enemies: string[]
  levels?: EnemyLevel[]
  equipment: string[]
  modifiers: string[]
  deckSize: number
  threat: number
  objective?: { kind: BattleObjective['kind']; name: string; success: boolean }
  hpAfter?: number
}

export interface CardUse {
  uses: number
  available: number
  playable: number
  damage: number
  block: number
  blockBroken: number
  cleansed: number
  statusApplications: number
  healing: number
  draw: number
  energy: number
}

export interface EffectUse {
  occurrences: number
  amount: number
  blocked: number
}

export interface Healing {
  available: number
  recovered: number
}

export interface UpgradeUse {
  scheduled: number
  offered: number
  affordable: number
  spent: number
  applied: { key: number; card: string; upgrade: string }[]
  finalCopies: { key: number; card: string; upgrades: string[] }[]
  appearances: Record<string, { card: string; upgrades: string[]; available: number; uses: number }>
}

export interface Run {
  scenario: Scenario
  starter?: string
  planning?: { decisions: number; states: number; limited: number }
  outcome: Outcome
  cause?: string
  reachedBoss: boolean
  beforeBoss?: { hp: number; maxHp: number }
  turns: number
  steps: number
  rooms: number
  repeatedMapMoves: number
  totalRooms: number
  hp: number
  gold: { earned: number; spent: number; left: number }
  purchases: { total: number; heal: number; item: number; card: number; remove: number }
  visits: number
  fights: Fight[]
  healing: Record<string, Healing>
  cards: Record<string, CardUse>
  effects: Record<string, EffectUse>
  quests: Record<string, { offered: boolean; status?: 'complete' | 'expired' | 'active' }>
  modifiers: string[]
  deck: number
  loot: { card: number; item: number; chest: number }
  skippedRewards: { total: number; card: number; item: number; purchase: number }
  offeredCardRewards: number
  controls?: Partial<Record<ControlKind, { attempts: number; successes: number; expected: number }>>
  progression?: { baseEnergy: number; sacrifices: Record<string, number> }
  upgrades?: UpgradeUse
}
