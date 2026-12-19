import { type CombatEvent, focus, hasUses, noDraw, resolveCard, resolveEnemyPhase, sacrificeCard } from '../engine/combat.ts'
import { cardSteps, hasStep } from '../engine/effects.ts'
import { next } from '../engine/random.ts'
import { resolveObjective } from '../engine/objectives.ts'
import type { Action, Card, Item } from '../engine/types.ts'
import { makeExpeditionPolicy, type ExpeditionDecision } from './expedition-policy.ts'
import { estimateCombat, planTurn, statusValue, type TurnPlan } from './turn-planner.ts'
import { defaultCombatPolicy, defaultExpeditionPolicy, type ChoiceContext, type CombatPolicy, type ExpeditionPolicy, type Strategy } from './types.ts'

type View = ChoiceContext['view']
type CombatView = NonNullable<View['combat']>
type Power = { attack: number; defense: number; heal: number; shop: number; life: number }
const styles: Record<Strategy, Power> = {
  balanced: { attack: 1, defense: 1.05, heal: 1.1, shop: 6, life: .60 },
  offense: { attack: 1.34, defense: .71, heal: .91, shop: 8, life: .45 },
  defense: { attack: .83, defense: 1.31, heal: 1.05, shop: 6, life: .66 },
  explore: { attack: 1, defense: 1.09, heal: 1.11, shop: 6, life: .55 },
  rush: { attack: 1.25, defense: .78, heal: 1.02, shop: 6, life: .47 },
  cautious: { attack: .98, defense: 1.23, heal: 1.25, shop: 5, life: .72 },
  random: { attack: 1, defense: 1, heal: 1, shop: 6, life: .55 },
}

function cardValue(card: Card, power: Power) {
  const scale = 1 + .85 * card.cost
  return cardSteps(card).reduce((value, step) => {
    const area = step.target === 'all' ? 1.65 : 1
    switch (step.kind) {
      case 'attack': return value + power.attack * (step.amount * (step.hits ?? 1) * area + (step.piercing ? 1 : 0)) / scale
      case 'breakBlock': return value + power.attack * step.amount * area * .42 / scale
      case 'block': return value + power.defense * step.amount * (hasStep(card, 'attack') ? .64 : .88) / scale
      case 'heal': return value + power.heal * step.amount * .81 / scale
      case 'counter': return value + power.attack * step.amount * .75 / scale
      case 'status': return value + step.amount * step.duration * area * (step.status === 'poison' ? 1.02 : .61) / scale
      case 'cleanse': return value + power.defense * 2.2 / scale
      case 'interrupt':
      case 'stun':
      case 'redirect': return value + step.chance * .038 / scale
      case 'energy': return value + 2.5 * (step.amount - card.cost)
      case 'draw': return value + 1.6 * step.amount / scale
    }
  }, 0)
}

function itemValue(item: Item | undefined, power: Power) {
  return item ? (item.attack ?? 0) * 2.2 * power.attack + (item.defense ?? 0) * 1.65 * power.defense + (item.hp ?? 0) * .44 * power.heal : 0
}

function dealsDamage(card: Card) {
  return hasStep(card, 'attack') || hasStep(card, 'counter')
    || cardSteps(card).some(step => step.kind === 'status' && step.status === 'poison')
}

function ordered<T>(items: readonly T[], score: (item: T) => number) {
  return items.map(item => ({ item, score: score(item) })).sort((a, b) => b.score - a.score)
}

function combatAction(view: View, combat: CombatView, power: Power, quietTurns: number): Action {
  const { combat: state, reinforcement } = estimateCombat(combat)
  const forecast = { enemies: [reinforcement], rules: { energy: 0 } }
  const hero = { hp: view.hp, maxHp: view.maxHp, rng: 0 }
  const baseline = resolveEnemyPhase(forecast, view.hp, state, view.maxHp)
  const risk = baseline.hp === 0 ? 3.25 : view.hp / view.maxHp <= power.life ? 1.28 : 1
  const opposition = (fight: typeof state) => fight.foes.reduce((sum, foe) =>
    sum + (foe.hp > 0 ? foe.hp + 4 + foe.block * .3 - statusValue(foe.effects, foe.hp, foe.enemy.hp) : 0), 0)
  const baselineThreat = opposition(baseline.combat)
  const initialThreat = opposition(state)
  const rank = ({ hp, combat }: { hp: number; combat: typeof state }) =>
    hp === 0 ? 0 : combat.foes.some(foe => foe.hp > 0) ? 1 : 2
  let best: { rank: number; score: number; action: Action } = { rank: rank(baseline), score: 0, action: { type: 'endTurn' } }

  function consider(after: typeof state, hp: number, cost: number, extra: number, action: Action, control?: CombatEvent) {
    const won = after.foes.every(foe => !foe.hp)
    const resolved = won ? { hp, combat: after } : resolveEnemyPhase(forecast, hp, after, view.maxHp)
    const failure = control?.chance && control.chance < 100 && !won ? resolveEnemyPhase(forecast, hp, {
      ...after, foes: after.foes.map(foe => foe.key === control.target ? { ...foe, control: undefined } : foe),
    }, view.maxHp) : resolved
    const chance = (control?.chance ?? 100) / 100
    function value(result: typeof resolved) {
      const offense = (baselineThreat - opposition(result.combat)) * power.attack
        + (initialThreat - opposition(after)) * power.attack * .28
      const protection = (result.hp - baseline.hp) * power.defense * risk * 1.45
      const status = statusValue(baseline.combat.effects, baseline.hp, view.maxHp)
        - statusValue(result.combat.effects, result.hp, view.maxHp)
      const progress = offense > 0 ? 1 + Math.max(0, quietTurns - 2) * .55 : 1
      const objective = resolveObjective(result.combat, result.hp)
      const reward = result.hp && state.objective?.status === 'active' && objective
        ? objective.goal.gold * (objective.status === 'success' ? .8 : objective.status === 'active' ? .35 : 0) : 0
      return offense * progress + protection + status + reward
    }
    const score = (resolved === failure ? value(resolved) : value(resolved) * chance + value(failure) * (1 - chance))
      + extra - Math.max(.15, cost - .25) * 1.13
    const outcome = Math.min(rank(resolved), rank(failure))
    if (outcome > best.rank || outcome === best.rank && score > best.score) best = { rank: outcome, score, action }
  }

  for (const card of combat.hand) {
    for (const sacrifice of card.canSacrifice ? [false, true] : [false]) {
      if (!sacrifice && (card.cost > combat.energy || !hasUses(card, card.used))) continue
      const steps = sacrifice ? card.sacrifice! : cardSteps(card)
      const targets = steps.some(step => step.target === 'target') ? combat.foes.map(foe => foe.key) : [combat.target]
      for (const target of targets) {
        const aimed = { ...state, target }
        let control: CombatEvent | undefined
        const report = steps.some(step => 'chance' in step) ? (event: CombatEvent) => { if (event.chance) control = event } : undefined
        const after = sacrifice ? sacrificeCard(combat.hand, hero, aimed, card.key, card, view.stats, noDraw)!
          : resolveCard(combat.hand, hero, aimed, card.key, view.stats, noDraw, report, false, card, false, () => true)!
        const draw = steps.reduce((amount, step) => amount + (step.kind === 'draw' ? step.amount : 0), 0)
        const resource = (after.combat.energy > 0 ? 2.15 * Math.min(draw, combat.drawCount + combat.drawableDiscard) : 0)
          + (after.combat.hand.length ? 3.25 * Math.max(0, after.combat.energy - state.energy) : 0)
        const cost = sacrifice ? view.room.kind === 'boss' ? 2 : 16 : card.cost
        consider(after.combat, after.hp, cost, resource,
          target === state.target ? { type: sacrifice ? 'sacrifice' : 'play', key: card.key } : { type: 'target', key: target }, control)
      }
    }
  }
  const prepared = focus(state)
  if (prepared) consider(prepared, view.hp, combat.focus.cost, combat.effects.weak?.amount ?? 0, { type: 'focus' })
  return best.action
}

function routes(view: View, origin = view.room.id) {
  const seen = new Map(view.map.map(room => [room.id, room]))
  const queue = [seen.get(origin)!]
  const paths = new Map<string, string[]>([[origin, []]])
  for (const room of queue) {
    if (!room.kind) continue
    for (const id of room.links) {
      const candidate = seen.get(id)
      if (!candidate || candidate.locked || paths.has(id)) continue
      paths.set(id, [...paths.get(room.id)!, id])
      queue.push(candidate)
    }
  }
  return paths
}

function starterValue(cards: Card[], power: Power, strategy: Strategy) {
  const base = cards.reduce((sum, card) => sum + cardValue(card, power), 0)
  const heals = cards.filter(card => hasStep(card, 'heal')).length
  const attacks = cards.filter(card => hasStep(card, 'attack')).length
  if (strategy === 'cautious' || strategy === 'explore') return base + heals * (strategy === 'cautious' ? 3.4 : 2.7)
  if (strategy === 'rush') return base + attacks * .85
  return base
}

function makeLegacyExpedition(strategy: Strategy, roll: () => number, pick: <T>(items: readonly T[]) => T | undefined) {
  const power = styles[strategy]
  const random = strategy === 'random'
  const spentQuotes = new Set<string>()
  const knownAid = new Set<string>()
  const knownFinales = new Set<string>()
  const exploredChapters = new Set<string>()

  return ({ view, deck, starters }: ChoiceContext): Action | null => {
    if (view.phase === 'setup') {
      const starter = random ? pick(starters) : ordered(starters, candidate => starterValue(candidate.cards, power, strategy))[0]?.item
      return starter ? { type: 'start', starter: starter.id } : null
    }
    const damageCards = deck.filter(dealsDamage).length
    const canLoseCard = (index: number) => !dealsDamage(deck[index]) || damageCards > Math.ceil(deck.length / 2)
    function removalChoice(available: { index: number }[]) {
      const choices = available.filter(choice => random || canLoseCard(choice.index))
      const worst = random ? pick(choices) : ordered(choices, choice => -cardValue(deck[choice.index], power))[0]?.item
      if (worst && (random || (deck.length >= 5 && cardValue(deck[worst.index], power) <= 2.45))) return worst.index
    }

    const reward = view.reward
    if (reward?.kind === 'upgrade') {
      const options = reward.affordable ? reward.copies.flatMap(copy => copy.options.map(option => ({
        action: { type: 'upgradeCard' as const, key: copy.key, upgrade: option.id },
        gain: cardValue(option.card, power) - cardValue(copy.card, power),
      }))) : []
      const best = random ? pick(options) : ordered(options, option => option.gain)[0]?.item
      return best && (random ? roll() < .62 : best.gain > reward.price * .105) ? best.action : { type: 'skipReward' }
    }
    if (reward?.kind === 'item') {
      const gain = itemValue(reward.item, power) - itemValue(reward.current, power)
      return (random ? roll() < .6 : gain > (view.expedition?.price ?? 0) * .105)
        ? { type: 'equip' } : { type: 'skipReward' }
    }
    if (reward?.kind === 'cards') {
      const options = reward.offers.flatMap(offer => {
        const value = cardValue(offer.card, power)
        const choices: { action: Action; gain: number }[] = offer.replace.filter(choice => choice.card !== offer.card.id
          && (random || dealsDamage(offer.card) || canLoseCard(choice.index))).map(choice => ({
          action: { type: 'takeCard' as const, card: offer.card.id, replace: choice.index },
          gain: value - cardValue(deck[choice.index], power),
        }))
        if (offer.add) choices.push({ action: { type: 'takeCard' as const, card: offer.card.id },
          gain: value - deck.reduce((total, card) => total + cardValue(card, power), 0) / deck.length + .24 })
        return choices
      })
      const best = random ? pick(options) : ordered(options, option => option.gain)[0]?.item
      if (best && (random ? roll() < .62 : best.gain > (view.expedition?.price ?? 0) * .075)) return best.action
      if (reward.removal?.affordable) {
        const index = removalChoice(reward.removal.choices)
        if (index !== undefined) return { type: 'removeCard', index }
      }
      return { type: 'skipReward' }
    }

    if (view.phase !== 'map') return null
    const location = view.room
    const world = view.expedition
    const missing = view.maxHp - view.hp
    if (world?.npc?.heal) knownAid.add(location.id)
    for (const tile of view.map) {
      if (tile.finaleLock) knownFinales.add(tile.id)
    }
    const moves = view.map.filter(tile => tile.reachable)
    const rest = location.kind === 'rest' && location.heal && !location.resolved && missing > 0
    const healNpc = world?.npc?.heal && missing > 0
    const accept = world?.npc?.quest && !world.npc.status
    const chest = location.kind === 'chest' && !location.resolved
    const trap = world?.trap.filter(option => option.allowed)
    const event = world?.event.filter(option => option.allowed)
    const shop = world?.merchant?.offers.filter(offer => offer.allowed && !spentQuotes.has(`${location.id}:${offer.id}`)) ?? []

    function shopAction(offer: typeof shop[number]): Action | null {
      if (offer.kind === 'remove') {
        const remove = removalChoice(world!.merchant!.removeChoices)
        return remove === undefined ? null : { type: 'visitShop', offer: offer.id, remove }
      }
      spentQuotes.add(`${location.id}:${offer.id}`)
      return { type: 'visitShop', offer: offer.id }
    }

    if (random) {
      const choices: Action[] = moves.map(tile => ({ type: 'move', room: tile.id }))
      if (accept) choices.push({ type: 'acceptQuest' })
      if (chest) choices.push({ type: 'openChest' })
      if (rest) choices.push({ type: 'rest' })
      if (healNpc) choices.push({ type: 'npcHeal' })
      for (const option of trap ?? []) choices.push({ type: 'trap', choice: option.id })
      for (const option of event ?? []) choices.push({ type: 'event', choice: option.id,
        ...(option.requiresCard && { card: option.uses[0].key }) })
      const offer = pick(shop)
      if (offer) {
        const trade = shopAction(offer)
        if (trade) choices.push(trade)
      }
      return pick(choices) ?? null
    }

    if (accept && (strategy !== 'rush' || world?.gateLabels.includes(world.npc!.quest!.name))) return { type: 'acceptQuest' }
    if (chest) return { type: 'openChest' }
    if (rest && (missing >= 5 || view.hp / view.maxHp < power.life)) return { type: 'rest' }
    if (healNpc && (missing >= 4 || view.hp / view.maxHp < power.life)) return { type: 'npcHeal' }
    if (trap?.length) {
      const option = ordered(trap, option => option.hp * power.heal * (view.hp / view.maxHp < power.life ? 1.8 : 1) + option.gold * .46)[0].item
      return { type: 'trap', choice: option.id }
    }
    const option = ordered(event ?? [], option => {
      const effect = option.effect
      const hp = Math.min(missing, option.hp)
      const success = (option.risk?.chance ?? 100) / 100
      return success * (hp * power.heal + option.gold * .37 + (option.card ? cardValue(option.card, power) * .35 : 0))
        - (1 - success) * ((option.risk?.hp ?? 0) * power.heal + (option.risk?.gold ?? 0) * .37)
        - (option.requiresCard ? 1 : 0) - (option.pressure ?? 0) * .4 + (effect?.startBlock ?? 0) * .76 - (effect?.enemyAttack ?? 0) * 3.3
        + option.energy * 13
        + (option.finale?.bossHp ?? 0) * power.attack * .55 + (option.finale?.startBlock ?? 0) * power.defense * .45
    })[0]
    if (option && (option.score >= 0 || view.story?.next?.roomId === location.id)) return { type: 'event', choice: option.item.id,
      ...(option.item.requiresCard && { card: option.item.uses[0].key }) }
    const healing = shop.find(offer => offer.kind === 'heal' && missing >= power.shop)
    if (healing) return shopAction(healing)
    const offer = shop.find(offer => offer.kind === 'item') ?? shop.find(offer => offer.kind === 'card')
      ?? shop.find(offer => offer.kind === 'remove')
    if (offer) {
      const offerAction = shopAction(offer)
      if (offerAction) return offerAction
    }

    if (view.pressure && (strategy === 'explore' || strategy === 'cautious' && view.hp / view.maxHp > power.life)) {
      const trail = moves.find(tile => tile.questHint)
      if (trail) return { type: 'move', room: trail.id }
    }

    const chapter = view.story?.next
    if (strategy === 'explore' && chapter && !exploredChapters.has(chapter.id) && view.hp / view.maxHp > power.life) {
      const branch = moves.find(tile => !tile.kind && !tile.finale && !tile.storyHint)
      if (branch) {
        exploredChapters.add(chapter.id)
        return { type: 'move', room: branch.id }
      }
    }
    const trail = moves.find(tile => tile.storyHint) ?? moves.find(tile => tile.requiredHint) ?? moves.find(tile => tile.hint)
    if (trail && (strategy !== 'rush' || trail.requiredHint || trail.storyHint)) return { type: 'move', room: trail.id }
    const paths = routes(view)
    const origin = view.map.find(tile => tile.kind === 'entrance')?.id
    const depths = origin && strategy === 'explore' ? routes(view, origin) : null
    const options = view.map.flatMap(tile => {
      const path = paths.get(tile.id)
      if (!path?.length || tile.kind && (tile.resolved || (tile.kind !== 'rest' && !knownAid.has(tile.id)))) return []
      const finale = knownFinales.has(tile.id)
      if (finale && world?.gate) return []
      if (tile.kind && missing < 5) return []
      const aid = tile.kind === 'rest' || knownAid.has(tile.id)
      const distance = Math.abs(tile.x) + Math.abs(tile.y)
      const pathScore = -path.length * (depths ? .55 : strategy === 'rush' ? 1.85 : 2.7)
      const extra = (aid ? (view.hp / view.maxHp < power.life ? 40 : missing * .25) : 0)
        + (strategy === 'rush' ? distance * .62 : depths ? -(depths.get(tile.id)?.length ?? distance) * 2.1 : distance * .23)
        + (finale ? strategy === 'explore' ? -100 : 55 : 0)
      return [{ path, score: pathScore + extra, tie: roll() }]
    }).sort((a, b) => b.score - a.score || a.tie - b.tie)
    const path = options[0]?.path
    if (path) return { type: 'move', room: path[0] }
    if (rest) return { type: 'rest' }
    if (healNpc) return { type: 'npcHeal' }
    if (accept) return { type: 'acceptQuest' }
    return null
  }
}

export function makeBot(strategy: Strategy, botSeed: number, settings: {
  combatPolicy?: CombatPolicy
  expeditionPolicy?: ExpeditionPolicy
  onPlan?: (plan: TurnPlan) => void
  onExpeditionDecision?: (decision: ExpeditionDecision) => void
  explain?: boolean
} = {}) {
  const planner = (settings.combatPolicy ?? defaultCombatPolicy(strategy)) === 'planner'
  const power = styles[strategy]
  const random = strategy === 'random' && settings.combatPolicy === undefined
  let seed = botSeed
  let previousCombat: { room: string; hp: number; progress: number } | null = null
  function roll() {
    const [value, state] = next(seed)
    seed = state
    return value
  }
  function pick<T>(items: readonly T[]): T | undefined {
    return items[Math.floor(roll() * items.length)]
  }

  const expedition = (settings.expeditionPolicy ?? defaultExpeditionPolicy(strategy)) === 'competent'
    ? makeExpeditionPolicy(settings.onExpeditionDecision)
    : makeLegacyExpedition(strategy, roll, pick)

  return function choose(context: ChoiceContext): Action | null {
    const { view, deck } = context
    const combat = view.combat
    if (combat) {
      if (!random) {
        const hp = combat.foes.reduce((sum, foe) => sum + foe.hp, 0)
        if (!previousCombat || previousCombat.room !== view.room.id || hp < previousCombat.hp) {
          previousCombat = { room: view.room.id, hp, progress: combat.turn }
        }
        const quietTurns = combat.turn - previousCombat.progress
        if (!planner) return combatAction(view, combat, power, quietTurns)
        const plan = planTurn(view, deck, quietTurns, settings.explain)
        settings.onPlan?.(plan)
        return plan.action
      }
      const choices: Action[] = combat.hand.filter(card => card.cost <= combat.energy && hasUses(card, card.used)).map(card => ({ type: 'play', key: card.key }))
      choices.push({ type: 'endTurn' }, ...combat.hand.flatMap(card => card.canSacrifice ? [{ type: 'sacrifice' as const, key: card.key }] : []))
      if (!combat.focus.state && combat.energy >= combat.focus.cost && (combat.focus.incomingWeak || combat.effects.weak)) {
        choices.push({ type: 'focus' })
      }
      if (combat.foes.length > 1 && roll() < .18) {
        return { type: 'target', key: pick(combat.foes)!.key }
      }
      return pick(choices)!
    }

    previousCombat = null
    return expedition(context)
  }
}
