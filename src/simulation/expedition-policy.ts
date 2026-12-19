import { threatAt } from '../engine/threat.ts'
import type { Action, Card, Item } from '../engine/types.ts'
import { deckValue } from './deck-value.ts'
import type { ChoiceContext } from './types.ts'

type View = ChoiceContext['view']
type Tile = View['map'][number]
type Candidate = {
  action: Action
  score: number
  factors: Record<string, number>
  destination?: string
  nextPurchase?: string
  declined?: boolean
}
export type ExpeditionDecision = { selected: Candidate | null; options: Candidate[] }

type Change = { deck?: Card[]; item?: Item; heal?: number; gold?: number; threshold?: number }
type Purchase = { action: Extract<Action, { type: 'visitShop' }>; change: Change }

const terrainOrder = (a: Tile, b: Tile) => a.x - b.x || a.y - b.y
const candidate = (action: Action, factors: Candidate['factors'], destination?: string): Candidate =>
  ({ action, score: Object.values(factors).reduce((sum, value) => sum + value, 0), factors, destination })

function healthValue(hp: number, maxHp: number) {
  const critical = Math.max(0, Math.min(20, maxHp * .54) - hp)
  return hp * .53 - critical * critical * .085
}

function goldValue(gold: number, hp: number, maxHp: number, nearingFinale: boolean) {
  const reserve = hp < maxHp * .5 ? 19 : 12
  const factor = nearingFinale ? .64 : 1
  // Gold above a reserve can buy useful things later, with diminishing returns.
  return factor * (Math.min(reserve, gold) * .32 + Math.min(Math.max(0, gold - reserve), 20) * .20
    + Math.max(0, gold - reserve - 20) * .115)
}

function deckChanges(deck: Card[], offer: { card: Card; add: boolean; replace: { index: number }[] }) {
  const options = offer.replace.filter(({ index }) => deck[index].id !== offer.card.id).map(({ index }) => ({
    action: { type: 'takeCard', card: offer.card.id, replace: index } as const,
    change: { deck: deck.map((card, i) => i === index ? offer.card : card), threshold: .35 },
  }))
  return [...options, ...(offer.add ? [{
    action: { type: 'takeCard', card: offer.card.id } as const,
    change: { deck: [...deck, offer.card], threshold: .35 },
  }] : [])]
}

function without(deck: Card[], index: number) {
  return deck.filter((_, position) => position !== index)
}

function visiblePaths(view: View, usedEdges: Map<string, Set<string>>) {
  const origin = view.room.id
  const tiles = new Map(view.map.map(tile => [tile.id, tile]))
  const queue = [tiles.get(origin)!]
  const paths = new Map<string, string[]>([[origin, []]])
  for (const tile of queue) {
    if (!tile.kind || tile.finale) continue
    const neighbors = tile.links.map(id => tiles.get(id)).filter((next): next is Tile => !!next).sort(terrainOrder)
    for (const next of neighbors) {
      if (paths.has(next.id) || usedEdges.get(tile.id)?.has(next.id)) continue
      if (tile.id === origin ? !next.reachable : tile.blocksDiscovery && !next.kind) continue
      paths.set(next.id, [...paths.get(tile.id)!, next.id])
      if (next.kind) queue.push(next)
    }
  }
  return paths
}

export function makeExpeditionPolicy(onDecision?: (decision: ExpeditionDecision) => void) {
  const aid = new Map<string, number>()
  const finales = new Set<string>()
  const usedEdges = new Map<string, Set<string>>()
  let previousRoom: string | undefined
  let previousProgress: string | undefined
  let cachedDeck: { key: string; value: ReturnType<typeof deckValue> } | undefined

  return ({ view, deck, starters }: ChoiceContext): Action | null => {
    const { hp, maxHp, room, expedition: world, reward, stats } = view
    const missing = maxHp - hp
    const nearingFinale = Boolean((view.finale || finales.size) && !world?.gate)
    const rules = view.battleRules
    const value = (cards: Card[], attack = stats.attack, defense = stats.defense) =>
      deckValue(cards, { rules, attack, defense, hp, maxHp })
    const key = JSON.stringify([view.deck, view.copies.map(copy => copy.upgrades), hp, maxHp, stats.attack, stats.defense, rules])
    if (cachedDeck?.key !== key) cachedDeck = { key, value: value(deck) }
    const base = cachedDeck.value
    const health = (delta: number) => healthValue(Math.min(maxHp, hp + delta), maxHp) - healthValue(hp, maxHp)
    const gold = (delta: number) => goldValue(view.gold + delta, hp, maxHp, nearingFinale)
      - goldValue(view.gold, hp, maxHp, nearingFinale)

    function assess({ deck: nextDeck, item, heal = 0, gold: coins = 0, threshold = 0 }: Change) {
      const current = item && view.equipment.find(gear => gear.slot === item.slot)
      const attack = (item?.attack ?? 0) - (current?.attack ?? 0)
      const defense = (item?.defense ?? 0) - (current?.defense ?? 0)
      const capacity = (item?.hp ?? 0) - (current?.hp ?? 0)
      const newMax = maxHp + capacity
      const newHp = Math.max(1, hp + capacity)
      const next = nextDeck || attack || defense ? value(nextDeck ?? deck, stats.attack + attack, stats.defense + defense) : base
      return {
        offense: (next.offense - base.offense) * 2.45,
        protection: (next.protection - base.protection) * 2.45,
        flexibility: (next.flexibility - base.flexibility) * 2.45,
        healingCards: (next.healing - base.healing) * 2.45,
        recoveredHealth: health(heal),
        capacity: capacity * .40 + (healthValue(newHp, newMax) - healthValue(hp, maxHp)) * .77,
        gold: gold(coins),
        threshold: -threshold,
      }
    }

    const options: Candidate[] = []
    function add(action: Action, factors: Candidate['factors'], destination?: string) {
      const option = candidate(action, factors, destination)
      options.push(option)
      return option
    }

    if (view.phase === 'setup') {
      for (const starter of starters) add({ type: 'start', starter: starter.id }, assess({ deck: starter.cards }))
    } else if (reward) {
      add({ type: 'skipReward' }, {})
      if (reward.kind === 'upgrade' && reward.affordable) {
        const remainingGold = view.gold - reward.price
        let opportunity = 0
        for (const offer of world?.merchant?.offers ?? []) {
          if (!offer.allowed || offer.price <= remainingGold) continue
          const price = { gold: -offer.price, threshold: .35 }
          const changes: Change[] = []
          if (offer.kind === 'heal') changes.push({ ...price, heal: offer.amount })
          if (offer.equipment) changes.push({ ...price, item: offer.equipment })
          if (offer.cardChoices) changes.push(...deckChanges(deck, offer.cardChoices).map(({ change }) => ({ ...change, ...price })))
          for (const change of changes) opportunity = Math.max(opportunity,
            Object.values(assess(change)).reduce((sum, contribution) => sum + contribution, 0))
        }
        for (const copy of reward.copies) for (const option of copy.options) {
          const next = deck.map((card, index) => index === copy.index ? option.card : card)
          add({ type: 'upgradeCard', key: copy.key, upgrade: option.id },
            { ...assess({ deck: next, gold: -reward.price, threshold: .15 }), opportunity: -opportunity })
        }
      }
      const price = world?.price ?? 0
      if (view.gold >= price && reward.kind === 'item') {
        add({ type: 'equip' }, assess({ item: reward.item, gold: -price, threshold: .35 }))
      }
      if (view.gold >= price && reward.kind === 'cards') {
        for (const offer of reward.offers) {
          for (const { action, change } of deckChanges(deck, offer)) add(action, assess({ ...change, gold: -price }))
        }
        if (reward.removal?.affordable) {
          for (const { index } of reward.removal.choices) add({ type: 'removeCard', index },
            assess({ deck: without(deck, index), gold: -reward.removal.price, threshold: .35 }))
        }
      }
    } else if (view.phase === 'map') {
      const hereAid = !room.resolved && (room.heal || world?.npc?.heal)
      if (hereAid) aid.set(room.id, hereAid)
      if (view.finale) finales.add(view.finale.id)

      const progress = JSON.stringify([view.explored, hp, maxHp, view.gold, view.deck, view.equipment.map(item => item.id),
        view.map.filter(tile => tile.resolved).length, world?.quests.map(quest => [quest.id, quest.status, quest.progress])])
      if (progress !== previousProgress) usedEdges.clear()
      else if (previousRoom && previousRoom !== room.id) {
        const destinations = usedEdges.get(previousRoom) ?? new Set<string>()
        destinations.add(room.id)
        usedEdges.set(previousRoom, destinations)
      }
      previousProgress = progress
      previousRoom = room.id

      const nextThreat = view.threatRules ? threatAt({ rules: { threat: view.threatRules } }, view.threat + 1) : view.threatBonus
      const threat = nextThreat.attack * 2 + nextThreat.hpPercent * .13
      const modifiers = world?.modifiers ?? []
      const activeEffects = modifiers.reduce((risk, effect) => risk + 1.8 * (effect.enemyAttack ?? 0)
        - .45 * (effect.startBlock ?? 0), 0)
      const startBlock = modifiers.reduce((block, effect) => block + (effect.startBlock ?? 0), 0)
      const combatRisk = Math.max(3, (8 + threat + activeEffects) * Math.max(.60, 1.43 - base.total / 35))
      const exposure = (loss: number, healthAfter = hp) => Math.max(0, loss * 1.75 - healthAfter) ** 2 * .105
      const discoveries = (world?.quests ?? []).filter(quest => quest.status === 'active' && quest.remaining !== 0)
      const questUrgency = discoveries.filter(quest => quest.goal.kind === 'visit')
        .reduce((best, quest) => Math.max(best, Math.min(5, gold(quest.gold) + (quest.remaining === undefined ? 0
          : 2 / Math.max(1, quest.remaining)))), 0)
      const requiredWins = discoveries.some(quest => quest.goal.kind === 'wins' && world?.gateLabels.includes(quest.name))
      const seekBattle = discoveries.some(quest => quest.goal.kind === 'wins' && quest.progress < quest.total)
      const prep = Math.max(0, .74 - hp / maxHp) * 3 + Math.max(0, 15 - base.total) * .13
        + Math.max(0, 14 - view.gold) * .037

      const paths = visiblePaths(view, usedEdges)
      const tiles = new Map(view.map.map(tile => [tile.id, tile]))
      for (const tile of [...view.map].sort(terrainOrder)) {
        const path = paths.get(tile.id)
        if (!path?.length) continue
        const destination = tile.id
        const move = { type: 'move', room: path[0] } as const
        const travel = -1.05 * (path.length - 1)
        const first = tiles.get(path[0])!
        const story = first.storyHint ? 10 : 0
        const quest = first.requiredHint ? 10 : first.questHint ? questUrgency + (view.pressure ? 13 : 0) : seekBattle ? requiredWins ? 2 : .6 : 0
        if (tile.finale || finales.has(tile.id)) {
          if (!world?.gate && !view.story?.next) add(move, { finale: 10, readiness: hp / maxHp * 2 + base.total * .13,
            risk: -exposure(Math.max(5, 11 * Math.max(.72, 1.34 - base.total / 46) - startBlock * .3)), travel }, destination)
          continue
        }
        if (!tile.kind) {
          const knownBattle = tile.preview?.kind === 'battle'
          const detour = first.preview?.bypass && !first.kind ? (knownBattle ? 4 : 7) + prep : 0
          const knownValue = tile.preview?.kind === 'rest' ? health(8) * .55 : tile.preview?.kind === 'chest' ? 3.2
            : tile.preview?.kind === 'npc' ? 2 : 0
          add(move, { discovery: .8 + prep + knownValue, detour,
            danger: tile.preview && !knownBattle ? 0 : -combatRisk * (knownBattle ? .52 : .29) - exposure(combatRisk),
            threat: -threat * .20, story, quest, travel }, destination)
        } else if (!tile.resolved && aid.has(tile.id) && missing > 0) {
          const healing = health(aid.get(tile.id)!)
          if (healing > 1.4) add(move, { healing, travel, reserveSource: -1.4 }, destination)
        } else if (!tile.resolved && view.story?.next?.roomId === tile.id) {
          add(move, { story: 10, travel }, destination)
        } else if (tile.blocksDiscovery && tile.links.some(id => tiles.get(id)?.kind === null)) {
          add(move, { progress: 1.5, story, quest, unresolvedObstacle: -exposure(combatRisk) * .5, travel }, destination)
        }
      }

      const departure = options.reduce((best, option) => Math.max(best, option.score), 0)
      if (hereAid && missing > 0) {
        const benefit = health(hereAid) - (view.finale && !world?.gate ? 0 : 1.25)
        const option = add({ type: room.heal ? 'rest' : 'npcHeal' }, { healing: benefit, opportunity: benefit > 0 ? departure : 0 })
        option.declined = benefit <= 0
      }
      if (room.canOpenChest) add({ type: 'openChest' }, { freeReward: 20 })
      if (world?.npc?.quest && !world.npc.status) add({ type: 'acceptQuest' }, { quest: 21 })
      const trap = world?.trap ?? []
      const failureHp = trap.find(option => option.id === 'risk')?.hp ?? 0
      const trapLeadsToQuest = !!view.pressure && view.map.some(tile => tile.adjacent && tile.questHint && tile.locked)
      for (const option of trap) {
        if (!option.allowed) continue
        const uncertain = option.id === 'part-0' || option.id === 'part-1'
        // A mistake costs the same as the disclosed direct passage. The engine
        // does not expose the solution, so weigh both possible outcomes equally.
        const change = uncertain ? failureHp : option.hp
        const closingRisk = exposure(combatRisk) - exposure(combatRisk, hp + change)
        add({ type: 'trap', choice: option.id }, { progress: trapLeadsToQuest ? 18 : 5.5, health: health(change) * (uncertain ? .5 : 1),
          risk: closingRisk * (uncertain ? .60 : 1), gold: gold(option.gold) })
      }
      for (const option of world?.event ?? []) {
        if (!option.allowed) continue
        const duration = Math.min(4, option.effect?.discoveries ?? 0) * .29
        const alreadyActive = world?.modifiers.find(effect => effect.id === option.effect?.id)?.remaining ?? 0
        const addedDuration = Math.max(0, duration - Math.min(4, alreadyActive) * .29)
        const success = (option.risk?.chance ?? 100) / 100
        const cardKey = option.uses.slice().sort((a, b) => {
          const loss = (key: number) => Object.values(assess({ deck: without(deck, view.copies.findIndex(copy => copy.key === key)) }))
            .reduce((sum, value) => sum + value, 0)
          return loss(b.key) - loss(a.key)
        })[0]?.key
        const consequence = {
          health: health(option.hp), gold: gold(option.gold),
          energy: option.energy * 13,
          card: option.card ? Object.values(assess({ deck: [...deck, option.card] })).reduce((sum, part) => sum + part, 0) : 0,
          modifier: addedDuration * ((option.effect?.startBlock ?? 0) * .63 - (option.effect?.enemyAttack ?? 0) * 2.8),
          finale: (option.finale?.bossHp ?? 0) * .60 + (option.finale?.startBlock ?? 0) * .55,
          pressure: -(option.pressure ?? 0) * (view.pressure?.current ? .45 : .25),
          readiness: cardKey === undefined ? 0 : -1.5,
          risk: option.risk ? (1 - success) * (health(-option.risk.hp) + gold(-(option.risk.gold ?? 0))) : 0,
        }
        consequence.gold *= success
        consequence.health *= success
        consequence.card *= success
        // Keep declined options in the diagnostic output without preferring a
        // net-loss optional event just because every route has some risk.
        const useful = Object.values(consequence).reduce((sum, part) => sum + part, 0) > 0
        const forced = !!room.chapter
        const result = add({ type: 'event', choice: option.id, ...(cardKey !== undefined && { card: cardKey }) }, { ...consequence, progress: forced ? 8 : 0,
          opportunity: useful ? departure : 0 })
        result.declined = !useful && !forced
      }

      const purchases: Purchase[] = []
      const merchant = world?.merchant
      for (const offer of merchant?.offers ?? []) {
        if (!offer.allowed) continue
        const price = { gold: -offer.price, threshold: .35 }
        const action = { type: 'visitShop', offer: offer.id } as const
        if (offer.kind === 'heal') purchases.push({ action, change: { ...price, heal: offer.amount } })
        if (offer.equipment) purchases.push({ action, change: { ...price, item: offer.equipment } })
        if (offer.cardChoices) {
          for (const { change } of deckChanges(deck, offer.cardChoices))
            purchases.push({ action, change: { ...change, ...price } })
        }
        if (offer.kind === 'remove') {
          for (const { index } of merchant!.removeChoices) purchases.push({
            action: { ...action, remove: index }, change: { ...price, deck: without(deck, index) },
          })
        }
      }
      const evaluated = purchases.map(({ action, change }) => ({ change, option: candidate(action, assess(change)), action }))
      for (const entry of evaluated) {
        const { action, change } = entry
        const option = { ...entry.option, factors: { ...entry.option.factors } }
        let nextGain = 0
        if (option.score > 0) {
          for (const second of evaluated) {
            if (second.option.score <= 0 || second.action.offer === action.offer
                || change.deck && second.change.deck || change.item && second.change.item
                || (change.gold ?? 0) + (second.change.gold ?? 0) < -view.gold) continue
            const combined: Change = { deck: change.deck ?? second.change.deck, item: change.item ?? second.change.item,
              heal: (change.heal ?? 0) + (second.change.heal ?? 0), gold: (change.gold ?? 0) + (second.change.gold ?? 0),
              threshold: (change.threshold ?? 0) + (second.change.threshold ?? 0) }
            const score = candidate(action, assess(combined)).score
            // Credit a follow-up only where it improves on either purchase.
            const gain = (score - Math.max(option.score, second.option.score)) * .45
            if (gain > nextGain) {
              nextGain = gain
              option.nextPurchase = second.action.offer
            }
          }
        }
        option.factors.followUp = nextGain
        option.score += nextGain
        if (option.score > 0) {
          option.factors.opportunity = departure
          option.score += departure
        }
        options.push(option)
      }
    }

    const ranked = onDecision ? [...options].sort((a, b) => b.score - a.score) : options
    const selected = ranked.reduce<Candidate | null>((best, option) =>
      !option.declined && (option.action.type !== 'visitShop' || option.score > 0)
        && (!best || option.score > best.score) ? option : best, null)
    if (onDecision) onDecision({ selected, options: ranked })
    return selected?.action ?? null
  }
}
