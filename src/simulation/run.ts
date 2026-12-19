import { act, createGame, observe, type GameView } from '../engine/game.ts'
import { hasUses, type CombatEvent } from '../engine/combat.ts'
import { cardSteps, enemyLevel, hasStep } from '../engine/effects.ts'
import { next } from '../engine/random.ts'
import { acceptsDeck } from '../engine/rewards.ts'
import { scheduledUpgrade } from '../engine/upgrades.ts'
import type { Action, Adventure, Card, Game } from '../engine/types.ts'
import { makeBot } from './bot.ts'
import type { ExpeditionDecision } from './expedition-policy.ts'
import { strategies, type ChoiceContext, type DeckSize, type Fight, type Run, type Scenario, type Strategy, type TraceEntry } from './types.ts'

export const zeroCard = () => ({ uses: 0, available: 0, playable: 0, damage: 0, block: 0,
  blockBroken: 0, cleansed: 0, statusApplications: 0, healing: 0, draw: 0, energy: 0 })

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
    ...adventure, rules: { ...adventure.rules, deck: { ...adventure.rules.deck, min: 3, max: undefined } },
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
    combat.foes.map(foe => [foe.key, foe.hp, foe.block, foe.intentIndex, foe.secondPhase, foe.effects, foe.control, foe.controlUsed]),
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
    if (hasStep(card, 'heal')) record('card', `${room.id}:${card.key}`)
    if (cardSteps(card).some(step => step.kind === 'status' && step.status === 'regeneration'))
      record('regeneration', `${room.id}:${card.key}`)
  }
}

function healingResult(result: Run, before: GameView, nextGame: Game, action: Action, chestHealing: boolean) {
  const restored = nextGame.hp - before.hp - Math.max(0, nextGame.maxHp - before.maxHp)
  let kind: string | undefined
  if (action.type === 'rest') kind = 'rest'
  if (action.type === 'npcHeal') kind = 'npc'
  if (action.type === 'event') kind = 'event'
  if (action.type === 'visitShop') kind = 'merchant'
  if (action.type === 'openChest' && chestHealing) kind = 'chest'
  if (!kind || (kind !== 'chest' && restored <= 0)) return
  const source = result.healing[kind] ??= { available: 0, recovered: 0 }
  if (kind === 'chest') source.available++
  source.recovered += Math.max(0, restored)
}

function consumeMetrics(result: Run, view: GameView, before: Game, after: Game, action: Action,
  active: Fight | null, events: CombatEvent[]) {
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
  if ((action.type === 'takeCard' || action.type === 'skipReward') && before.reward?.kind === 'cards'
      && !before.reward.purchase && !before.reward.taken) result.offeredCardRewards++
  if (action.type === 'skipReward' && before.reward) {
    if (before.reward.purchase) result.skippedRewards.purchase++
    else if (before.reward.kind === 'item' || before.reward.kind === 'cards' && !before.reward.taken) {
      result.skippedRewards.total++
      result.skippedRewards[before.reward.kind === 'item' ? 'item' : 'card']++
    }
  }

  const played = action.type === 'play' && before.combat?.hand.find(card => card.key === action.key)
  healingResult(result, view, after, action, !!before.rooms.find(room => room.id === before.roomId)?.loot?.heal)
  if (result.progression && action.type === 'sacrifice') {
    const id = before.combat!.hand.find(card => card.key === action.key)!.cardId
    result.progression.sacrifices[id] = (result.progression.sacrifices[id] ?? 0) + 1
  }
  const card = played ? result.cards[played.cardId] ??= zeroCard() : undefined
  if (card) card.uses++
  if (result.upgrades) {
    if (after.reward?.kind === 'upgrade' && before.reward !== after.reward) {
      result.upgrades.offered++
      result.upgrades.affordable += Number(after.gold >= after.reward.price)
    }
    if (action.type === 'upgradeCard') {
      const copy = view.copies.find(copy => copy.key === action.key)!
      result.upgrades.spent += before.gold - after.gold
      result.upgrades.applied.push({ key: copy.key, card: copy.card.id, upgrade: action.upgrade })
    }
    const combination = played ? before.combat?.variants?.[played.key]?.upgrades : undefined
    if (played && combination?.length) upgradeAppearance(result.upgrades, played.cardId, combination).uses++
  }
  for (const { kind, side, amount, blocked, status, chance } of events) {
    if (kind === 'interrupt' || kind === 'stun' || kind === 'redirect') {
      if (chance) {
        const controls = result.controls ??= {}
        const control = controls[kind] ??= { attempts: 0, successes: 0, expected: 0 }
        control.attempts++
        control.successes += amount
        control.expected += chance / 100
      }
      continue
    }
    const key = side + ':' + (status ? `status:${status}` : kind)
    const effect = result.effects[key] ??= { occurrences: 0, amount: 0, blocked: 0 }
    effect.occurrences++
    effect.amount += amount
    effect.blocked += blocked ?? 0
    if (side === 'hero' && (kind === 'heal' || kind === 'regeneration')) {
      const source = result.healing[kind === 'heal' ? 'card' : 'regeneration'] ??= { available: 0, recovered: 0 }
      source.recovered += amount
      if (active) active.hpHealed += amount
    }
    if (active && side === 'enemy' && (kind === 'attack' || kind === 'poison')) active.hpLost += amount
    if (!card || side !== 'hero') continue
    switch (kind) {
      case 'attack': card.damage += amount; break
      case 'heal': card.healing += amount; break
      case 'block': card.block += amount; break
      case 'breakBlock': card.blockBroken += amount; break
      case 'cleanse': card.cleansed += amount; break
      case 'status': card.statusApplications++; break
      case 'draw': card.draw += amount; break
      case 'energy': card.energy += amount; break
    }
  }
  if (!active) return
  if (action.type === 'endTurn') result.turns++
  active.turns = before.combat!.turn
}

export function combinationKey(card: string, upgrades: readonly string[]) {
  return JSON.stringify([card, upgrades])
}

function upgradeAppearance(metrics: NonNullable<Run['upgrades']>, card: string, upgrades: string[]) {
  return metrics.appearances[combinationKey(card, upgrades)] ??= { card, upgrades: [...upgrades], available: 0, uses: 0 }
}

interface RunOptions {
  expeditionChoice?: (context: ChoiceContext, decision: ExpeditionDecision) => Action | undefined
}

function startFight(game: Game, view: GameView): Fight {
  const boss = game.rooms.some(room => room.id === game.roomId && room.kind === 'boss')
  const modifiers = (view.expedition?.modifiers ?? []).filter(modifier => !!modifier.startBlock || !boss && !!modifier.enemyAttack)
    .map(modifier => modifier.id)
  const foes = game.combat!.foes
  return { won: false, boss, turns: game.combat!.turn, hpLost: 0, hpHealed: 0, modifiers,
    deckSize: game.deck.length, threat: game.visited.length - 1, enemies: foes.map(foe => foe.enemy.id),
    levels: foes.map(foe => enemyLevel(foe.enemy)), equipment: view.equipment.map(item => item.id) }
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
  const seenHand = new Set<string>()
  const playableHand = new Set<string>()
  const result: Run = {
    scenario, outcome: 'limit', reachedBoss: false, turns: 0, steps: 0, rooms: 0, repeatedMapMoves: 0, totalRooms: game.rooms.length,
    hp: game.hp, gold: { earned: 0, spent: 0, left: 0 }, purchases: { total: 0, heal: 0, item: 0, card: 0, remove: 0 },
    visits: 0, fights: [], healing: {}, cards: {}, effects: {}, quests: {}, modifiers: [], deck: 0, loot: { card: 0, item: 0, chest: 0 },
    skippedRewards: { total: 0, card: 0, item: 0, purchase: 0 },
    offeredCardRewards: 0,
    ...(adventure.rules.maxEnergy !== undefined || adventure.cards.some(card => card.sacrifice)
      ? { progression: { baseEnergy: adventure.rules.energy, sacrifices: {} } } : {}),
    ...(adventure.upgrades && { upgrades: { scheduled: 0, offered: Number(game.reward?.kind === 'upgrade'),
      affordable: Number(game.reward?.kind === 'upgrade' && game.gold >= game.reward.price),
      spent: 0, applied: [], finalCopies: [], appearances: {} } }),
  }
  for (let step = 0; step < 1400; step++) {
    const view = observe(adventure, game, false)
    if (step === 0 && game.combat) fight = registerFight(game, game, view)
    if (view.phase === 'victory' || view.phase === 'defeat') {
      result.outcome = view.phase === 'victory' ? 'win' : 'defeat'
      if (view.phase === 'defeat') result.cause = `${view.room.kind}:${result.fights.at(-1)?.enemies.join('+') ?? view.room.id}`
      break
    }
    healingSources(result, seenHealing, view)
    for (const card of view.combat?.hand ?? []) {
      const key = `${view.combat!.turn}:${card.key}:${card.used}`
      const usage = result.cards[card.id] ??= zeroCard()
      if (!seenHand.has(key)) {
        seenHand.add(key)
        usage.available++
        if (result.upgrades && card.upgrades.length) upgradeAppearance(result.upgrades, card.id, card.upgrades).available++
      }
      if (card.cost <= view.combat!.energy && hasUses(card, card.used) && !playableHand.has(key)) {
        playableHand.add(key)
        usage.playable++
      }
    }
    const npc = view.expedition?.npc?.quest
    if (npc) result.quests[npc.id] ??= { offered: true }
    const context = { view, deck: view.copies.map(copy => copy.card), starters: view.phase === 'setup' ? starters : [] }
    decision = undefined
    const proposed = choose(context)
    const action = (decision && options?.expeditionChoice?.(context, decision)) ?? proposed
    if (!action) {
      result.outcome = 'stalled'
      result.cause = `${view.phase}:${view.room.id}`
      break
    }
    const events: CombatEvent[] = []
    const after = act(adventure, game, action, game.combat && (action.type === 'play' || action.type === 'sacrifice' || action.type === 'endTurn')
      ? event => events.push(event) : undefined)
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
    consumeMetrics(result, view, game, after, action, fight, events)
    if (result.upgrades && after.wins > game.wins && after.phase !== 'victory' && scheduledUpgrade(adventure, after.wins)) {
      result.upgrades.scheduled++
    }
    if (after.world?.merchant && !game.world?.merchant) result.visits++
    if (after.combat && !game.combat) {
      seenHand.clear()
      playableHand.clear()
      fight = registerFight(after, game, view)
    }
    if (game.combat && fight && !after.combat) {
      fight.won = after.hp > 0
      const goal = game.combat.objective?.goal
      if (goal) fight.objective = { kind: goal.kind, name: goal.name, success: after.objectives?.[game.roomId] === 'success' }
      fight.hpAfter = after.hp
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
  if (result.progression) result.progression.baseEnergy = game.baseEnergy ?? adventure.rules.energy
  if (result.upgrades) result.upgrades.finalCopies = game.deck.map((card, index) => {
    const copy = game.deckState?.copies[index]
    return { card, key: copy?.key ?? index, upgrades: copy?.upgrades ?? [] }
  })
  if (game.starterId) result.starter = game.starterId
  return result

  function registerFight(start: Game, before: Game, view: GameView) {
    const active = startFight(start, view)
    result.reachedBoss ||= active.boss
    if (active.boss) result.beforeBoss = { hp: before.hp, maxHp: before.maxHp }
    result.modifiers = [...new Set([...result.modifiers, ...active.modifiers])]
    resourceStates = new Set([signature(start, cards)])
    return active
  }
}
