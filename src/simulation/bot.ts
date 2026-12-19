import { attackValue } from '../engine/effects.ts'
import { next } from '../engine/random.ts'
import type { Action, Card, Item } from '../engine/types.ts'
import { makeExpeditionPolicy, type ExpeditionDecision } from './expedition-policy.ts'
import { planTurn, type TurnPlan } from './turn-planner.ts'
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
  switch (card.effect) {
    case 'attack': return (power.attack * (card.amount * (card.hits ?? 1) * (card.target === 'all' ? 1.65 : 1)
      + (card.piercing ? 1 : 0)) + power.defense * (card.guard ?? 0) * .64) / scale
    case 'block': return (power.defense * card.amount * .88 + power.attack * (card.riposte ?? 0) * .65) / scale
    case 'heal': return power.heal * card.amount * .81 / scale
    case 'counter': return power.attack * card.amount * .89 / scale
    case 'status': return card.amount * (card.duration ?? 1) * (card.status === 'poison' ? 1.02 : .61) / scale
    case 'energy': return 2.5 * (card.amount - card.cost)
    case 'draw': return 1.6 * card.amount / scale
  }
}

function itemValue(item: Item | undefined, power: Power) {
  return item ? (item.attack ?? 0) * 2.2 * power.attack + (item.defense ?? 0) * 1.65 * power.defense + (item.hp ?? 0) * .44 * power.heal : 0
}

function dealsDamage(card: Card) {
  return card.effect === 'attack' || card.effect === 'counter' || !!card.riposte || card.status === 'poison'
}

function ordered<T>(items: readonly T[], score: (item: T) => number) {
  return items.map(item => ({ item, score: score(item) })).sort((a, b) => b.score - a.score)
}

function combatAction(view: View, combat: CombatView, power: Power, quietTurns: number): Action {
  const usable = combat.hand.filter(card => card.cost <= combat.energy && (card.uses === undefined || card.used < card.uses))
  const incoming = combat.foes.reduce((sum, foe) => sum + (foe.intent.kind === 'attack' && foe.hp > (foe.effects.poison?.amount ?? 0) ? foe.intent.amount : 0), 0)
  const openDamage = Math.max(0, incoming - combat.block)
  const missing = view.maxHp - view.hp
  const risk = openDamage >= view.hp ? 3.25 : view.hp / view.maxHp <= power.life ? 1.28 : 1
  const attackers = combat.foes.filter(foe => foe.intent.kind === 'attack' && foe.hp > (foe.effects.poison?.amount ?? 0))
  const riposteValue = (amount: number) => attackers.reduce((value, foe) =>
    value + Math.min(foe.hp, amount) * power.attack + (foe.hp <= amount ? 1.8 : 0), 0)
  const candidates = usable.flatMap(card => {
    const single = (card.effect === 'attack' || card.effect === 'status') && card.target !== 'all' && card.target !== 'self'
    return (single ? combat.foes : [combat.foes[0]]).map(target => {
      const foes = card.target === 'all' ? combat.foes : [target]
      const cost = Math.max(0, card.cost - .25) * 1.13
      let score = 0
      switch (card.effect) {
        case 'attack': {
          let killed = 0
          let prevented = 0
          for (const foe of foes) {
            const amount = attackValue(card.amount * (card.hits ?? 1) + view.stats.attack, combat.effects, foe.effects)
            const block = card.piercing ? 0 : foe.block
            const damage = Math.min(foe.hp, Math.max(0, amount - block))
            score += damage * power.attack + Math.min(amount, block) * .22
            if (damage >= foe.hp) {
              killed++
              prevented += foe.intent.kind === 'attack' ? foe.intent.amount : 0
              score += 2.7 + (foe.intent.kind === 'heal' || foe.intent.kind === 'summon' ? 2 : 0)
            }
          }
          score += Math.min(openDamage, prevented) * .85 * risk
          if (card.guard) score += Math.min(Math.max(0, openDamage - prevented), card.guard + view.stats.defense) * power.defense * risk
          if (killed === combat.foes.length) score += 60
          break
        }
        case 'block':
          score = Math.min(openDamage, card.amount + view.stats.defense) * power.defense * risk * 1.35
          if (card.riposte) score += riposteValue(card.riposte)
          break
        case 'heal':
          score = Math.min(missing, card.amount) * power.heal * (view.hp <= openDamage + 5 ? 2.25 : 1.15)
          break
        case 'energy':
          score = usable.length > 1 || combat.hand.length > 1 ? 3.25 * (card.amount - card.cost) : 0
          break
        case 'draw':
          score = combat.drawCount + combat.discardCount && combat.energy > card.cost
            ? 2.15 * Math.min(card.amount, combat.drawCount + combat.discardCount) : 0
          break
        case 'counter':
          score = riposteValue(card.amount)
          break
        case 'status':
          if (card.status === 'poison') score = foes.reduce((value, foe) =>
            value + Math.min(foe.hp, card.amount * Math.min(2, card.duration ?? 1)) * .96
            + (foe.hp <= card.amount ? 3 + (foe.intent.kind === 'attack' ? foe.intent.amount * .8 : 0) : 0), 0)
          if (card.status === 'weak') score = foes.reduce((value, foe) =>
            value + (foe.intent.kind === 'attack' ? Math.min(foe.intent.amount, openDamage, card.amount) * risk : 0)
            + Math.min(2, card.duration ?? 1) * .82, 0)
          if (card.status === 'might' || card.status === 'exposed') score = card.amount * (view.deck.length > 3 ? 1.14 : .88)
          break
      }
      const progresses = card.effect === 'attack' || card.effect === 'counter' || (card.riposte && attackers.length > 0)
        || card.effect === 'status' && card.status === 'poison'
      if (progresses && quietTurns > 2) score *= 1 + (quietTurns - 2) * .55
      return { card, target: single ? target.key : combat.target, score: score - cost }
    })
  }).sort((a, b) => b.score - a.score || a.card.cost - b.card.cost)
  const best = candidates[0]
  const { incomingWeak, state, cost } = combat.focus
  if (!state && combat.energy >= cost && (incomingWeak || combat.effects.weak)) {
    const weak = combat.effects.weak
    const attackDamage = usable.filter(card => card.effect === 'attack' && card.cost <= combat.energy - cost)
    const restored = weak ? Math.max(0, ...attackDamage.map(card => weak.amount * (card.target === 'all' ? combat.foes.length : 1))) : 0
    if (restored * power.attack > (best?.score ?? 0)
        || (incomingWeak && !combat.effects.weak && (!best || best.score <= 0))) return { type: 'focus' }
  }
  if (!best || best.score <= 0) return { type: 'endTurn' }
  if (best.target !== combat.target) return { type: 'target', key: best.target }
  return { type: 'play', key: best.card.key }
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
  const heals = cards.filter(card => card.effect === 'heal').length
  const attacks = cards.filter(card => card.effect === 'attack').length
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
      for (const option of event ?? []) choices.push({ type: 'event', choice: option.id })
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
      return hp * power.heal + option.gold * .37 + (effect?.startBlock ?? 0) * .76 - (effect?.enemyAttack ?? 0) * 3.3
        + (option.finale?.bossHp ?? 0) * power.attack * .55 + (option.finale?.startBlock ?? 0) * power.defense * .45
    })[0]
    if (option && (option.score >= 0 || view.story?.next?.roomId === location.id)) return { type: 'event', choice: option.item.id }
    const healing = shop.find(offer => offer.kind === 'heal' && missing >= power.shop)
    if (healing) return shopAction(healing)
    const offer = shop.find(offer => offer.kind === 'item') ?? shop.find(offer => offer.kind === 'card')
      ?? shop.find(offer => offer.kind === 'remove')
    if (offer) {
      const offerAction = shopAction(offer)
      if (offerAction) return offerAction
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
      const choices: Action[] = combat.hand.filter(card => card.cost <= combat.energy).map(card => ({ type: 'play', key: card.key }))
      choices.push({ type: 'endTurn' })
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
