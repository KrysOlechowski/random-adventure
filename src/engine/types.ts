export type RoomKind = 'entrance' | 'battle' | 'rest' | 'empty' | 'boss' | 'chest' | 'npc' | 'trap' | 'event'
export type CardEffect = 'attack' | 'block' | 'heal' | 'draw' | 'energy' | 'status' | 'counter'
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'
export type Slot = 'weapon' | 'shield' | 'armor' | 'amulet'
export type Status = 'poison' | 'weak' | 'exposed' | 'might'
export type Statuses = Partial<Record<Status, { amount: number; turns: number }>>

export interface Item {
  id: string
  name: string
  slot: Slot
  rarity: Rarity
  attack?: number
  defense?: number
  hp?: number
}

export type Equipment = Partial<Record<Slot, string>>

export interface Loot {
  item?: string
  gold?: number
  heal?: number
}

export interface Card {
  id: string
  name: string
  cost: number
  effect: CardEffect
  amount: number
  uses?: number
  rarity?: Rarity
  target?: 'all' | 'self'
  hits?: number
  status?: Status
  duration?: number
  guard?: number
  riposte?: number
  piercing?: true
}

export interface Starter {
  id: string
  name: string
  description: string
  cards: string[]
}

export type Intent =
  | { kind: 'attack' | 'block' | 'heal'; amount: number }
  | { kind: 'status'; amount: number; status: Status; duration: number; target: 'hero' | 'self' }
  | { kind: 'summon'; enemy: string }

export interface Enemy {
  id: string
  name: string
  hp: number
  art: string
  intents: Intent[]
  gold: number
  phase?: { atHp: number; intents: Intent[] }
}

export type QuestGoal = { kind: 'wins'; amount: number } | { kind: 'visit'; site: string }
export interface Quest {
  id: string
  name: string
  description: string
  goal: QuestGoal
  limit?: number
  gold: number
}

export interface Npc {
  name: string
  quest?: string
  heal?: number
}

export interface Trap {
  damage: number
  toll?: number
  check?: { stat: 'attack' | 'defense'; minimum: number }
  mechanism?: { clue: string; parts: [string, string]; safe: 0 | 1 }
}
export type TrapChoice = 'disarm' | 'pay' | 'risk' | 'part-0' | 'part-1'

export interface WorldModifier {
  id: string
  name: string
  discoveries: number
  enemyAttack?: number
  startBlock?: number
}

export interface EventChoice {
  id: string
  label: string
  gold?: number
  hp?: number
  modifier?: string
  finale?: { bossHp?: number; startBlock?: number; epilogue: string }
}

export type MerchantOffer = { id: string; price: number } & (
  | { kind: 'heal'; amount: number }
  | { kind: 'remove' }
  | { kind: 'card'; card: string }
  | { kind: 'item'; item: string }
)

export interface Expedition {
  quests: Quest[]
  gate?: { requires: string[]; weakenedBy?: { quest: string; hp: number } }
  modifiers?: WorldModifier[]
  merchant?: { afterWins: number[]; extraChance?: number; stock: MerchantOffer[] }
  story?: {
    intro: string
    briefing: string
    epilogue: string
    chapters: { id: string; slot: number; title: string; objective: string; recap: string; room: RoomContent }[]
  }
}

export interface WorldState {
  quests: Partial<Record<string, { started: number; status: 'active' | 'complete' | 'expired'; completedAs?: Quest }>>
  modifiers: { id: string; until: number }[]
  merchant: { roomId: string; bought: string[] } | null
  storyChoices?: Partial<Record<string, string>>
}

export interface RoomContent {
  kind: RoomKind
  name: string
  description: string
  enemy?: string
  enemies?: string[]
  loot?: Loot
  heal?: number
  npc?: Npc
  trap?: Trap
  event?: EventChoice[]
  site?: string
}

export interface Room extends RoomContent {
  id: string
  x: number
  y: number
  links: string[]
  chapter?: string
}

export type RoomRange = readonly [min: number, max: number]
export type BudgetKind = Exclude<RoomKind, 'entrance' | 'boss' | 'empty'>

export interface Generation {
  size: RoomRange
  mainPath: RoomRange
  counts: Record<'battle' | 'rest', RoomRange> & Partial<Record<BudgetKind, RoomRange>>
  required: BudgetKind[]
  templates: Record<'entrance' | 'boss' | 'battle' | 'rest' | 'empty', RoomContent[]> & Partial<Record<BudgetKind, RoomContent[]>>
}

export interface ThreatRules {
  hpEvery: number
  hpStepPercent: number
  hpMaxPercent: number
  attackEvery: number
  attackMax: number
}

interface AdventureContent {
  id: string
  version: number
  title: string
  subtitle: string
  intro?: string
  objective: string
  theme: { accent: string; accentLight: string; floor: string; portrait: string; texture: string }
  rules: { hp: number; energy: number; draw: number; openingDraw?: number; gold: number; threat?: ThreatRules; deck?: { min: number; max?: number; rewards: string[]; removeAfterBattle?: number } }
  cards: Card[]
  starters: Starter[]
  enemies: Enemy[]
  items?: Item[]
  expedition?: Expedition
}

export type Adventure = AdventureContent & (
  | { rooms: (Room & { variants?: Partial<RoomContent>[] })[]; generation?: never }
  | { generation: Generation; rooms?: never }
)

export interface Seeds { map: number; combat: number }

interface CardInstance {
  cardId: string
  key: number
  used: number
}

export interface Fighter {
  enemy: Enemy
  key: number
  hp: number
  block: number
  intentIndex: number
  secondPhase: boolean
  summoned: boolean
  effects: Statuses
}

export interface Combat {
  foes: Fighter[]
  target: number
  gold: number
  effects: Statuses
  counter: number
  focus?: 'prepared' | 'spent'
  turn: number
  energy: number
  block: number
  draw: CardInstance[]
  hand: CardInstance[]
  discard: CardInstance[]
}

export type Reward = ({ kind: 'cards'; offers: string[]; battleGold?: number; taken?: string; removed?: string } | { kind: 'item'; item: string }) & { purchase?: string }

export interface Game {
  adventure: string
  version: number
  seeds: Seeds
  rng: number
  rooms: Room[]
  roomId: string
  visited: string[]
  resolved: string[]
  phase: 'setup' | 'map' | 'combat' | 'reward' | 'victory' | 'defeat'
  starterId: string | null
  deck: string[]
  hp: number
  maxHp: number
  gold: number
  wins: number
  combat: Combat | null
  equipment: Equipment
  reward: Reward | null
  world?: WorldState
  log: string[]
}

export type Action =
  | { type: 'start'; starter: string }
  | { type: 'move'; room: string }
  | { type: 'rest' }
  | { type: 'play'; key: number }
  | { type: 'endTurn' }
  | { type: 'focus' }
  | { type: 'target'; key: number }
  | { type: 'openChest' }
  | { type: 'equip' }
  | { type: 'takeCard'; card: string; replace?: number }
  | { type: 'removeCard'; index: number }
  | { type: 'skipReward' }
  | { type: 'acceptQuest' }
  | { type: 'npcHeal' }
  | { type: 'trap'; choice: TrapChoice }
  | { type: 'event'; choice: string }
  | { type: 'visitShop'; offer: string; remove?: number }
