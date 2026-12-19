export type RoomKind = 'entrance' | 'battle' | 'rest' | 'empty' | 'boss' | 'chest' | 'npc' | 'trap' | 'event'
export type CardEffect = 'attack' | 'block' | 'heal' | 'draw' | 'energy' | 'status' | 'counter'
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'
export type Slot = 'weapon' | 'shield' | 'armor' | 'amulet'
export type Status = 'poison' | 'weak' | 'exposed' | 'might' | 'regeneration'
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

interface CardIdentity {
  id: string
  name: string
  cost: number
  uses?: number
  rarity?: Rarity
  sacrifice?: CardStep[]
}

interface LegacyCard extends CardIdentity {
  effect: CardEffect
  amount: number
  target?: 'all' | 'self'
  hits?: number
  status?: Status
  duration?: number
  guard?: number
  riposte?: number
  piercing?: true
}

export type Card = LegacyCard & { effects?: never } | CardIdentity & {
  effect: 'sequence'
  effects: CardStep[]
  amount?: never
  target?: never
  hits?: never
  status?: never
  duration?: never
  guard?: never
  riposte?: never
  piercing?: never
}

export type ControlKind = 'interrupt' | 'stun' | 'redirect'
export type ControlStep = { kind: ControlKind; target: 'target'; chance: number }

export type CombatStep =
  | ControlStep
  | { kind: 'attack'; target: 'target' | 'all' | 'hero' | 'objective'; amount: number; hits?: number; piercing?: true }
  | { kind: 'breakBlock'; target: 'target' | 'all' | 'hero'; amount: number }
  | { kind: 'status'; target: 'target' | 'all' | 'self' | 'hero' | 'ally'; status: Status; amount: number; duration: number }
  | { kind: 'heal'; target: 'self' | 'injured'; amount: number }
  | { kind: 'block'; target: 'self' | 'ally'; amount: number }
  | { kind: 'counter' | 'draw' | 'energy'; target: 'self'; amount: number }
  | { kind: 'cleanse'; target: 'self' }
  | { kind: 'summon'; target: 'self'; enemy: string }

export type CardStep = Exclude<CombatStep, { kind: 'summon' }> & { target: 'self' | 'target' | 'all' }
export type EnemyStep = CombatStep & { target: 'self' | 'hero' | 'injured' | 'ally' | 'objective' }

export type UpgradeOperation =
  | { kind: 'amount'; effect: 'attack' | 'block' | 'heal' | 'status'; amount: number }
  | { kind: 'duration'; amount: number }
  | { kind: 'piercing' | 'hit' | 'discount' }
  | { kind: 'add'; effect: CardStep }

export interface Upgrade {
  id: string
  name: string
  repeats: number
  group?: string
  operation: UpgradeOperation
}

export interface UpgradeRules {
  enabled?: boolean
  limit: number
  everyWins: number
  price: number
  pool: Upgrade[]
}

export interface CardCopy { key: number; upgrades: string[] }

export interface Starter {
  id: string
  name: string
  description: string
  cards: string[]
}

export type Intent = { special?: string; prepares?: string; uses?: number; fallbackAttack?: number } & (
  | { kind: 'attack' | 'block' | 'heal'; amount: number }
  | { kind: 'status'; amount: number; status: Status; duration: number; target: 'hero' | 'self' }
  | { kind: 'summon'; enemy: string }
  | { kind: 'sequence'; effects: EnemyStep[] })

export type EnemyLevel = 1 | 2 | 3 | 4 | 5

export interface Enemy {
  id: string
  name: string
  hp: number
  art: string
  intents: Intent[]
  gold: number
  /** Optional for archived configurations. New adventures require an explicit level. */
  level?: EnemyLevel
  phase?: { atHp: number; intents: Intent[] }
}

export type QuestGoal = { kind: 'wins'; amount: number } | { kind: 'visit'; site: string }
export interface Quest {
  id: string
  name: string
  description: string
  goal: QuestGoal
  limit?: number
  clock?: 'moves'
  gold: number
  relief?: number
  finale?: { startBlock?: number; epilogue: string }
  missed?: string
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
  energy?: number
  card?: string
  use?: { effect: 'breakBlock' | 'block' | 'cleanse' | 'heal' | 'interrupt' | 'stun'; minimum?: number }
  pressure?: number
  outcome?: string
  risk?: { chance: number; hp: number; gold?: number; text: string }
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
  merchant?: { afterWins: number[]; extraChance?: number; stock: MerchantOffer[]; selection?: number }
  pressure?: { name: string; discovery: number; reason: string; recovery?: string; tiers: { at: number; detail: string; restPenalty?: number }[] }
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
  merchant: MerchantVisit | null
  storyChoices?: Partial<Record<string, string>>
  shops?: Record<string, MerchantVisit>
  moves?: number
  pressure?: number
  fieldRng?: number
  committedCard?: number
}

export interface MerchantVisit { roomId: string; bought: string[]; stock?: string[] }

export type BattleObjective = { name: string; turns: number; gold: number; success: string; failure: string
  failurePressure?: number; finale?: { enemy?: string; startBlock?: number; success: string; failure: string } } & (
  | { kind: 'protect'; subject: 'npc' | 'object'; hp: number }
  | { kind: 'defeat'; enemy: string }
  | { kind: 'prevent'; enemy: string; special: string }
)

export interface ObjectiveState {
  goal: BattleObjective
  status: 'active' | 'success' | 'failure'
  hp?: number
}

export interface RoomContent {
  kind: RoomKind
  name: string
  description: string
  enemy?: string
  enemies?: string[]
  objective?: BattleObjective
  loot?: Loot
  heal?: number
  npc?: Npc
  trap?: Trap
  event?: EventChoice[]
  site?: string
  preview?: string
  floodedAt?: number
}

export interface Room extends RoomContent {
  id: string
  x: number
  y: number
  links: string[]
  chapter?: string
  bypass?: true
  shortcut?: string
}

export type RoomRange = readonly [min: number, max: number]
export type BudgetKind = Exclude<RoomKind, 'entrance' | 'boss' | 'empty'>

export interface Generation {
  size: RoomRange
  mainPath: RoomRange
  counts: Record<'battle' | 'rest', RoomRange> & Partial<Record<BudgetKind, RoomRange>>
  required: BudgetKind[]
  templates: Record<'entrance' | 'boss' | 'battle' | 'rest' | 'empty', RoomContent[]> & Partial<Record<BudgetKind, RoomContent[]>>
  route?: {
    spine: RoomContent[][]
    branches: { from: number; to?: number; side: -1 | 1; rooms: RoomContent[][] }[]
    shortcuts?: { from: number; side: -1 | 1 }[]
  }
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
  rules: { hp: number; energy: number; maxEnergy?: number; finaleRewards?: boolean; draw: number; openingDraw?: number; gold: number; threat?: ThreatRules; deck?: { min: number; max?: number; rewards: string[]; removeAfterBattle?: number } }
  cards: Card[]
  starters: Starter[]
  enemies: Enemy[]
  items?: Item[]
  expedition?: Expedition
  upgrades?: UpgradeRules
}

export type Adventure = AdventureContent & (
  | { rooms: (Room & { variants?: Partial<RoomContent>[] })[]; generation?: never }
  | { generation: Generation; rooms?: never }
)

export interface Seeds { map: number; combat: number }

export interface CardInstance {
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
  intentUses?: Record<string, number>
  control?: ControlKind
  controlUsed?: true
  effects: Statuses
}

export interface Combat {
  foes: Fighter[]
  target: number
  gold: number
  effects: Statuses
  counter: number
  sacrificed?: true
  objective?: ObjectiveState
  focus?: 'prepared' | 'spent'
  turn: number
  energy: number
  block: number
  draw: CardInstance[]
  hand: CardInstance[]
  discard: CardInstance[]
  variants?: Record<number, { card: Card; upgrades: string[] }>
}

export type Reward = ({ kind: 'cards'; offers: string[]; battleGold?: number; taken?: string; removed?: string }
  | { kind: 'item'; item: string }
  | { kind: 'upgrade'; price: number; offers: { key: number; ids: string[] }[] }) & { purchase?: string }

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
  baseEnergy?: number
  deck: string[]
  deckState?: { nextKey: number; copies: CardCopy[] }
  hp: number
  maxHp: number
  gold: number
  wins: number
  combat: Combat | null
  equipment: Equipment
  reward: Reward | null
  world?: WorldState
  objectives?: Record<string, 'success' | 'failure'>
  log: string[]
}

export type Action =
  | { type: 'start'; starter: string }
  | { type: 'move'; room: string }
  | { type: 'rest' }
  | { type: 'play'; key: number }
  | { type: 'sacrifice'; key: number }
  | { type: 'endTurn' }
  | { type: 'focus' }
  | { type: 'target'; key: number }
  | { type: 'openChest' }
  | { type: 'equip' }
  | { type: 'takeCard'; card: string; replace?: number }
  | { type: 'removeCard'; index: number }
  | { type: 'upgradeCard'; key: number; upgrade: string }
  | { type: 'skipReward' }
  | { type: 'acceptQuest' }
  | { type: 'npcHeal' }
  | { type: 'trap'; choice: TrapChoice }
  | { type: 'event'; choice: string; card?: number }
  | { type: 'visitShop'; offer: string; remove?: number }
