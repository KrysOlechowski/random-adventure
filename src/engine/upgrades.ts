import { cardSteps, statusCaps } from './effects.ts'
import { shuffle } from './random.ts'
import type { Adventure, Card, CardCopy, CardStep, Game, Upgrade, UpgradeOperation } from './types.ts'

export function newDeckState(size: number): NonNullable<Game['deckState']> {
  return { nextKey: size, copies: Array.from({ length: size }, (_, key) => ({ key, upgrades: [] })) }
}

export function changeDeck(game: Game, deck: string[], index: number, removed = false) {
  const state = game.deckState
  if (!state) return { deck }
  const copies = [...state.copies]
  if (removed) copies.splice(index, 1)
  else copies[index] = { key: state.nextKey, upgrades: [] }
  return { deck, deckState: { copies, nextKey: state.nextKey + Number(!removed) } }
}

function modify(card: Card, operation: UpgradeOperation): Card | undefined {
  const steps = [...cardSteps(card)]
  const hit = steps.find(step => step.kind === 'attack')
  const draws = steps.some(step => step.kind === 'draw')
  const energy = steps.some(step => step.kind === 'energy')
  let cost = card.cost
  switch (operation.kind) {
    case 'amount': {
      const index = steps.findIndex(step => step.kind === operation.effect)
      const step = steps[index]
      if (!step || !('amount' in step)) return
      const spread = step.target === 'all' || step.kind === 'attack' && (step.hits ?? 1) > 1
      const heavy = step.kind === 'attack' && step.amount >= 11
      const increase = spread || heavy ? Math.max(1, Math.floor(operation.amount / 2)) : operation.amount
      const maximum = step.kind === 'status' ? statusCaps[step.status] : Infinity
      const amount = Math.min(maximum, step.amount + increase)
      if (amount <= step.amount) return
      steps[index] = { ...step, amount }
      break
    }
    case 'duration': {
      const index = steps.findIndex(step => step.kind === 'status' && step.duration < 3)
      const step = steps[index]
      if (step?.kind !== 'status') return
      steps[index] = { ...step, duration: Math.min(3, step.duration + operation.amount) }
      break
    }
    case 'piercing':
      if (!hit || hit.piercing || hit.target !== 'target' || (hit.hits ?? 1) !== 1) return
      steps[steps.indexOf(hit)] = { ...hit, piercing: true }
      break
    case 'hit':
      if (!hit || hit.target !== 'target' || hit.piercing || hit.amount > 3 || (hit.hits ?? 1) >= 3 || draws || energy) return
      steps[steps.indexOf(hit)] = { ...hit, hits: (hit.hits ?? 1) + 1 }
      break
    case 'discount':
      if (cost < 2 || draws || energy) return
      cost--
      break
    case 'add': {
      const addition = operation.effect
      const has = (kind: CardStep['kind']) => steps.some(step => step.kind === kind)
      if (addition.kind === 'status') {
        if (steps.some(step => step.kind === 'status' && step.status === addition.status)) return
        if (addition.status === 'regeneration' ? !has('heal') || card.uses !== 1 : hit?.target !== 'target') return
      } else {
        if (has(addition.kind)) return
        if (addition.kind === 'draw' && (card.uses !== 1 || energy || cost === 0 || (hit?.hits ?? 1) > 1)) return
        if (addition.kind === 'breakBlock' && hit?.target !== 'target') return
        if (addition.kind === 'counter' && !has('block')) return
        if (addition.kind === 'cleanse' && !has('block') && !has('heal')) return
      }
      if (addition.kind === 'breakBlock') steps.splice(steps.indexOf(hit!), 0, addition)
      else steps.push(addition)
      break
    }
  }
  return { id: card.id, name: card.name, cost, rarity: card.rarity, uses: card.uses, sacrifice: card.sacrifice, effect: 'sequence', effects: steps }
}

// A discounted card must keep a modest total payload after any later upgrades.
function allowedCombination(base: Card, card: Card, applied: Upgrade[]) {
  const steps = cardSteps(card)
  const heavy = cardSteps(base).some(step => step.kind === 'attack' && step.amount * (step.hits ?? 1) >= 11)
  if (heavy && applied.filter(({ operation }) => operation.kind === 'piercing' || operation.kind === 'hit'
    || operation.kind === 'amount' && operation.effect === 'attack').length > 1) return false
  if (heavy && applied.some(({ operation }) => operation.kind === 'add' && operation.effect.kind === 'status'
    && operation.effect.target !== 'self') && applied.some(({ operation }) =>
    operation.kind === 'duration' || operation.kind === 'amount' && operation.effect === 'status')) return false
  if (applied.some(upgrade => upgrade.operation.kind === 'hit') && steps.some(step =>
    step.kind === 'attack' && (step.hits ?? 1) > 1 && (step.amount > 3 || step.piercing))) return false
  if (card.cost >= base.cost) return true
  const payload = steps.reduce((sum, step) => {
    const area = step.target === 'all' ? 1.6 : 1
    switch (step.kind) {
      case 'attack': return sum + area * (step.amount + (step.piercing ? 2 : 0)) * (step.hits ?? 1)
      case 'block': return sum + step.amount * .75
      case 'status': return sum + area * step.amount * step.duration * .8
      case 'breakBlock': return sum + step.amount * .5
      case 'counter':
      case 'heal': return sum + step.amount
      case 'cleanse': return sum + 2
      case 'draw':
      case 'interrupt':
      case 'stun':
      case 'redirect':
      case 'energy': return Infinity
    }
  }, 0)
  return payload <= 10 && !applied.some(upgrade => upgrade.operation.kind === 'hit')
}

export function upgradedCard(base: Card, history: readonly string[], pool: readonly Upgrade[]): Card {
  return history.reduce((card, id) => {
    const upgrade = pool.find(item => item.id === id)
    if (!upgrade) throw new Error(`Brak definicji ulepszenia ${id}.`)
    const changed = modify(card, upgrade.operation)
    if (!changed) throw new Error(`Nie można odtworzyć ulepszenia ${id} karty ${base.id}.`)
    return changed
  }, base)
}

export function compatibleUpgrade(base: Card, copy: CardCopy, rules: NonNullable<Adventure['upgrades']>, upgrade: Upgrade,
  current = upgradedCard(base, copy.upgrades, rules.pool)) {
  if (copy.upgrades.length >= rules.limit || copy.upgrades.filter(id => id === upgrade.id).length >= upgrade.repeats) return
  const applied = copy.upgrades.map(id => rules.pool.find(item => item.id === id)!)
  if (upgrade.group && applied.some(item => item.group === upgrade.group && item.id !== upgrade.id)) return
  const result = modify(current, upgrade.operation)
  if (result && allowedCombination(base, result, [...applied, upgrade])) return result
}

type OwnedCard = CardCopy & { card: Card }
const visibleDecks = new WeakMap<string[], { adventure: Adventure; state: Game['deckState']; cards: OwnedCard[] }>()

export function ownedCards(adventure: Adventure, game: Game): OwnedCard[] {
  const cached = visibleDecks.get(game.deck)
  if (cached?.adventure === adventure && cached.state === game.deckState) return cached.cards
  const cards = game.deck.map((id, index) => {
    const base = adventure.cards.find(card => card.id === id)!
    const copy = game.deckState?.copies[index] ?? { key: index, upgrades: [] }
    return { ...copy, card: copy.upgrades.length ? upgradedCard(base, copy.upgrades, adventure.upgrades!.pool) : base }
  })
  visibleDecks.set(game.deck, { adventure, state: game.deckState, cards })
  return cards
}

export function scheduledUpgrade(adventure: Adventure, wins: number) {
  const rules = adventure.upgrades
  return Boolean(rules && rules.enabled !== false && wins > 0 && wins % rules.everyWins === 0)
}

export function afterBattleReward(adventure: Adventure, game: Game): Game {
  const map: Game = { ...game, phase: 'map', reward: null }
  const rules = adventure.upgrades
  if (!rules?.limit || !scheduledUpgrade(adventure, game.wins)) return map
  const offers = ownedCards(adventure, game).flatMap(copy => {
    const base = adventure.cards.find(card => card.id === copy.card.id)!
    const eligible = rules.pool.filter(upgrade => compatibleUpgrade(base, copy, rules, upgrade, copy.card))
    // Separate stream keyed by the encounter and the copy. Opening the UI does not consume any RNG.
    const seed = (game.seeds.map ^ Math.imul(game.wins, 0x9e3779b9) ^ Math.imul(copy.key + 1, 0x85ebca6b)) >>> 0
    const ids = shuffle(eligible, seed).items.slice(0, 3).map(upgrade => upgrade.id)
    return ids.length ? [{ key: copy.key, ids }] : []
  })
  return offers.length ? { ...map, phase: 'reward', reward: { kind: 'upgrade', price: rules.price, offers } } : map
}

export function upgradeOptions(adventure: Adventure, game: Game, copies: ReturnType<typeof ownedCards>) {
  const reward = game.reward
  const rules = adventure.upgrades
  if (!rules || reward?.kind !== 'upgrade') return null
  return { kind: 'upgrade' as const, price: reward.price, affordable: game.gold >= reward.price,
    copies: copies.flatMap((copy, index) => {
      const offered = reward.offers.find(offer => offer.key === copy.key)
      if (!offered) return []
      const base = adventure.cards.find(card => card.id === copy.card.id)!
      const upgrades = offered.ids.flatMap(id => {
        const upgrade = rules.pool.find(item => item.id === id)
        const card = upgrade && compatibleUpgrade(base, copy, rules, upgrade, copy.card)
        return card ? [{ id, name: upgrade.name, card }] : []
      })
      return upgrades.length ? [{ ...copy, index, options: upgrades }] : []
    }),
  }
}
