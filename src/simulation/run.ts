import { act, createGame, observe, type GameView } from '../engine/game.ts'
import { next } from '../engine/random.ts'
import { acceptsDeck } from '../engine/rewards.ts'
import type { Action, Adventure, Card, Game } from '../engine/types.ts'
import { makeBot } from './bot.ts'
import type { ExpeditionDecision } from './expedition-policy.ts'
import { strategies, type ChoiceContext, type DeckSize, type Fight, type Run, type Scenario, type Strategy, type TraceEntry } from './types.ts'

const zeroCard = () => ({ uses: 0, damage: 0, block: 0, healing: 0, draw: 0, energy: 0 })

export function scenarios(base: number, runs: number, profiles: readonly Strategy[] = strategies, deckSize?: DeckSize): Scenario[] {
  return Array.from({ length: runs }, (_, index) => {
    const map = (base + index) >>> 0
    const [, state] = next(map ^ 0x18452d63)
    const [roll] = next(state)
    const combat = (map ^ 0x8db61451) >>> 0
    return { map, combat, bot: Math.floor(roll * 0x100000000), strategy: profiles[index % profiles.length], deckSize }
  })
}

export function fixedDeckSize(adventure: Adventure, size: DeckSize): Adventure {
  const unrestricted = adventure.rules.deck ? {
    ...adventure, rules: { ...adventure.rules, deck: { ...adventure.rules.deck, min: 3, max: 7 } },
  } : adventure
  const decks = adventure.starters.map(starter => {
    const ids = [...starter.cards]
    while (ids.length > size) {
      const index = ids.map((_, position) => position).reverse().find(position =>
        acceptsDeck(unrestricted, ids.filter((_, i) => i !== position)))
      if (index === undefined) throw new Error(`Nie można skrócić talii ${starter.id} do ${size} kart.`)
      ids.splice(index, 1)
    }
    const common = adventure.cards.filter(card => (card.rarity ?? 'common') === 'common')
    while (ids.length < size) {
      const addition = common.find(card => !ids.includes(card.id)) ?? common[0] ?? adventure.cards[0]
      if (!addition) throw new Error(`Nie można zwiększyć talii ${starter.id} do ${size} kart.`)
      ids.push(addition.id)
    }
    return { ...starter, cards: ids }
  })
  if (!adventure.rules.deck) return { ...adventure, starters: decks }
  return { ...adventure, starters: decks,
    rules: { ...adventure.rules, deck: { min: size, max: size, rewards: adventure.rules.deck.rewards } } }
}

function signature(game: Game, cards: Map<string, Card>) {
  const combat = game.combat
  if (!combat) return ''
  const pile = (cardsInPile: typeof combat.hand) => cardsInPile.map(({ cardId, key, used }) =>
    [key, cards.get(cardId)?.uses === undefined ? 0 : used])
  return JSON.stringify([game.hp, combat.energy, combat.block, combat.counter, combat.effects, combat.focus,
    combat.foes.map(foe => [foe.key, foe.hp, foe.block, foe.intentIndex, foe.secondPhase, foe.effects]),
    pile(combat.hand), pile(combat.draw), pile(combat.discard)])
}

function healingSources(result: Run, seen: Set<string>, view: GameView) {
  const room = view.room
  const world = view.expedition
  const record = (kind: string, key: string) => {
    const id = `${kind}:${key}`
    if (seen.has(id)) return
    seen.add(id)
    const source = result.healing[kind] ??= { available: 0, recovered: 0 }
    source.available++
  }
  if (room.heal && !room.resolved) record('rest', room.id)
  if (world?.npc?.heal) record('npc', room.id)
  if (world?.merchant?.offers.some(offer => offer.kind === 'heal' && view.gold >= offer.price)) record('merchant', room.id)
  if (world?.event.some(choice => choice.hp > 0 && choice.allowed)) record('event', room.id)
  for (const card of view.combat?.hand ?? []) {
    if (card.effect === 'heal') record('card', `${room.id}:${card.key}`)
  }
}

function healingResult(result: Run, before: GameView, nextGame: Game, action: Action, card: Card | undefined, chestHealing: boolean) {
  const restored = nextGame.hp - before.hp - Math.max(0, nextGame.maxHp - before.maxHp)
  let kind: string | undefined
  if (action.type === 'rest') kind = 'rest'
  if (action.type === 'npcHeal') kind = 'npc'
  if (action.type === 'event') kind = 'event'
  if (action.type === 'visitShop') kind = 'merchant'
  if (card?.effect === 'heal') kind = 'card'
  if (action.type === 'openChest' && chestHealing) kind = 'chest'
  if (!kind || (kind !== 'chest' && restored <= 0)) return
  const source = result.healing[kind] ??= { available: 0, recovered: 0 }
  if (kind === 'chest') source.available++
  source.recovered += Math.max(0, restored)
}

function consumeMetrics(result: Run, view: GameView, before: Game, after: Game, action: Action,
  cards: Map<string, Card>, active: Fight | null) {
  const delta = after.gold - before.gold
  result.gold.earned += Math.max(0, delta)
  result.gold.spent += Math.max(0, -delta)
  const service = action.type === 'visitShop' && view.expedition?.merchant?.offers.find(offer => offer.id === action.offer)?.kind
  const purchase = service === 'heal' || service === 'remove' || action.type === 'removeCard'
    || before.reward?.purchase !== undefined && (action.type === 'equip' || action.type === 'takeCard')
  if (purchase) {
    result.purchases.total++
    if (action.type === 'equip') result.purchases.item++
    if (action.type === 'takeCard') result.purchases.card++
    if (action.type === 'removeCard' || service === 'remove') result.purchases.remove++
    if (service === 'heal') result.purchases.heal++
  }
  if (action.type === 'openChest') result.loot.chest++
  if (action.type === 'equip' && !purchase) result.loot.item++
  if (action.type === 'takeCard' && !purchase) result.loot.card++
  if (action.type === 'skipReward' && before.reward) {
    if (before.reward.purchase) result.skippedRewards.purchase++
    else if (before.reward.kind === 'item' || !before.reward.taken) {
      result.skippedRewards.total++
      result.skippedRewards[before.reward.kind === 'item' ? 'item' : 'card']++
    }
  }

  const played = action.type === 'play' && before.combat?.hand.find(card => card.key === action.key)
  const card = played ? cards.get(played.cardId) : undefined
  healingResult(result, view, after, action, card, !!before.rooms.find(room => room.id === before.roomId)?.loot?.heal)
  if (card) {
    const entry = result.cards[card.id] ??= zeroCard()
    const remaining = after.combat?.foes.reduce((sum, foe) => sum + foe.hp, 0) ?? 0
    const initial = before.combat!.foes.reduce((sum, foe) => sum + foe.hp, 0)
    entry.uses++
    entry.damage += Math.max(0, initial - remaining)
    entry.healing += Math.max(0, after.hp - before.hp)
    entry.block += Math.max(0, (after.combat?.block ?? 0) - before.combat!.block)
    if (card.effect === 'draw') entry.draw += Math.max(0, (after.combat?.hand.length ?? 0) - before.combat!.hand.length + 1)
    if (card.effect === 'energy') entry.energy += card.amount
  }
  if (!active) return
  active.hpLost += Math.max(0, before.hp - after.hp)
  active.hpHealed += Math.max(0, after.hp - before.hp)
  if (action.type === 'endTurn') result.turns++
  active.turns = before.combat!.turn
}

interface RunOptions {
  expeditionChoice?: (context: ChoiceContext, decision: ExpeditionDecision) => Action | undefined
}

export function run(adventure: Adventure, scenario: Scenario, trace?: (entry: TraceEntry) => void,
  record?: (adventure: Adventure, start: Game) => (action: Action, after: Game) => void, snapshot?: Game,
  options?: RunOptions): Run {
  if (scenario.deckSize && !snapshot) adventure = fixedDeckSize(adventure, scenario.deckSize)
  const planning = { decisions: 0, states: 0, limited: 0 }
  let decision: ExpeditionDecision | undefined
  const choose = makeBot(scenario.strategy, scenario.bot, {
    combatPolicy: scenario.combatPolicy,
    expeditionPolicy: scenario.expeditionPolicy,
    onExpeditionDecision: options?.expeditionChoice ? value => { decision = value } : undefined,
    onPlan: plan => {
      planning.decisions++
      planning.states += plan.states
      planning.limited += Number(plan.limited)
    },
  })
  const cards = new Map(adventure.cards.map(card => [card.id, card]))
  const starters = adventure.starters.map(starter => ({ id: starter.id, cards: starter.cards.map(id => cards.get(id)!) }))
  let game = snapshot ?? createGame(adventure, { map: scenario.map, combat: scenario.combat })
  const recordStep = record?.(adventure, game)
  let fight: Fight | null = null
  let resourceStates = new Set<string>()
  const mapLeg = new Map<string, Set<string>>()
  const seenHealing = new Set<string>()
  const result: Run = {
    scenario, outcome: 'limit', reachedBoss: false, turns: 0, steps: 0, rooms: 0, repeatedMapMoves: 0, totalRooms: game.rooms.length,
    hp: game.hp, gold: { earned: 0, spent: 0, left: 0 }, purchases: { total: 0, heal: 0, item: 0, card: 0, remove: 0 },
    visits: 0, fights: [], healing: {}, cards: {}, quests: {}, modifiers: [], deck: 0, loot: { card: 0, item: 0, chest: 0 },
    skippedRewards: { total: 0, card: 0, item: 0, purchase: 0 },
  }
  for (let step = 0; step < 1400; step++) {
    const view = observe(adventure, game)
    if (view.phase === 'victory' || view.phase === 'defeat') {
      result.outcome = view.phase === 'victory' ? 'win' : 'defeat'
      if (view.phase === 'defeat') result.cause = `${view.room.kind}:${result.fights.at(-1)?.enemies.join('+') ?? view.room.id}`
      break
    }
    healingSources(result, seenHealing, view)
    const npc = view.expedition?.npc?.quest
    if (npc) result.quests[npc.id] ??= { offered: true }
    const context = { view, deck: view.deck.map(id => cards.get(id)!), starters: view.phase === 'setup' ? starters : [] }
    decision = undefined
    const proposed = choose(context)
    const action = (decision && options?.expeditionChoice?.(context, decision)) ?? proposed
    if (!action) {
      result.outcome = 'stalled'
      result.cause = `${view.phase}:${view.room.id}`
      break
    }
    const after = act(adventure, game, action)
    if (after === game) {
      result.outcome = 'invalid'
      result.cause = `${view.phase}:${action.type}`
      break
    }
    result.steps++
    if (action.type === 'move' && game.visited.length === after.visited.length && !after.combat && !game.world?.merchant) {
      const destinations = mapLeg.get(game.roomId) ?? new Set<string>()
      if (destinations.has(after.roomId)) result.repeatedMapMoves++
      destinations.add(after.roomId)
      mapLeg.set(game.roomId, destinations)
    } else mapLeg.clear()
    recordStep?.(action, after)
    consumeMetrics(result, view, game, after, action, cards, fight)
    if (after.world?.merchant && !game.world?.merchant) result.visits++
    if (after.combat && !game.combat) {
      const boss = after.rooms.some(room => room.id === after.roomId && room.kind === 'boss')
      result.reachedBoss ||= boss
      if (boss) result.beforeBoss = { hp: game.hp, maxHp: game.maxHp }
      const modifiers = (view.expedition?.modifiers ?? []).filter(modifier => !!modifier.startBlock || !boss && !!modifier.enemyAttack)
        .map(modifier => modifier.id)
      fight = { won: false, boss, turns: 1, hpLost: 0, hpHealed: 0, modifiers,
        deckSize: game.deck.length, threat: after.visited.length - 1,
        enemies: after.combat.foes.map(foe => foe.enemy.id), equipment: view.equipment.map(item => item.id) }
      result.modifiers = [...new Set([...result.modifiers, ...modifiers])]
      resourceStates = new Set([signature(after, cards)])
    }
    if (game.combat && fight && !after.combat) {
      fight.won = after.hp > 0
      result.fights.push(fight)
      fight = null
    }
    if (trace) trace({ step, action, phase: after.phase, room: after.roomId, hp: after.hp, gold: after.gold,
      turn: after.combat?.turn, message: after.log.at(-1) })
    if (after.combat && game.combat) {
      const state = signature(after, cards)
      if (after.combat.turn !== game.combat.turn) resourceStates = new Set([state])
      else if (action.type === 'play' && resourceStates.has(state)) {
        result.outcome = 'cycle'
        result.cause = `${after.roomId}:${after.combat.turn}`
        game = after
        break
      } else if (action.type === 'play') resourceStates.add(state)
    }
    game = after
  }
  if (fight) result.fights.push(fight)
  if (result.outcome === 'limit') result.cause = `${game.phase}:${game.roomId}`
  for (const [id, state] of Object.entries(game.world?.quests ?? {})) {
    if (state) result.quests[id] = { offered: true, status: state.status }
  }
  if (planning.decisions) result.planning = planning
  result.rooms = game.visited.length
  result.hp = game.hp
  result.gold.left = game.gold
  result.deck = game.deck.length
  if (game.starterId) result.starter = game.starterId
  return result
}
