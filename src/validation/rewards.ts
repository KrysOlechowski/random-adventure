import type { Adventure } from '../engine/types.ts'

const positive = (value: number | undefined) => Number.isSafeInteger(value) && value! > 0
const statuses = new Set(['poison', 'weak', 'exposed', 'might'])
const rarities = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary'])
const slots = new Set(['weapon', 'shield', 'armor', 'amulet'])
const cardEffects = new Set(['attack', 'block', 'heal', 'draw', 'energy', 'status', 'counter'])

export function resourceRisks(adventure: Adventure): string[] {
  return adventure.cards.filter(card => (card.effect === 'energy' || card.effect === 'draw' || card.effect === 'heal')
    && !positive(card.uses)).map(card => card.id)
}

export function assertRewards(adventure: Adventure) {
  const resources = resourceRisks(adventure)
  if (resources.length) throw new Error(`Nielimitowane odnawianie zasobów w walce: ${resources.join(', ')}`)
  const rules = adventure.rules.deck
  if (!rules) return
  const ids = new Set(adventure.cards.map(card => card.id))
  const rewards = new Set(rules.rewards)
  if (ids.size !== adventure.cards.length || rewards.size !== rules.rewards.length || rewards.size < 3
      || [...rewards].some(id => !ids.has(id)) || !positive(rules.min) || rules.min < 3
      || (rules.max !== undefined && (!positive(rules.max) || rules.max > 7 || rules.min > rules.max))
      || (rules.removeAfterBattle !== undefined && (!positive(rules.removeAfterBattle) || rules.max !== undefined))
      || (adventure.rules.openingDraw !== undefined && !positive(adventure.rules.openingDraw))) {
    throw new Error('Nieprawidłowy limit talii lub pula nagród kart.')
  }
  for (const card of adventure.cards) {
    if (!cardEffects.has(card.effect) || !Number.isSafeInteger(card.cost) || card.cost < 0 || !positive(card.amount)
        || (card.uses !== undefined && !positive(card.uses)) || (card.rarity && !rarities.has(card.rarity))
        || (card.hits !== undefined && (card.effect !== 'attack' || !positive(card.hits)))
        || (card.guard !== undefined && (card.effect !== 'attack' || !positive(card.guard)))
        || (card.piercing !== undefined && (card.effect !== 'attack' || card.piercing !== true))
        || (card.riposte !== undefined && (card.effect !== 'block' || !positive(card.riposte)))
        || (card.target && card.target !== 'self' && card.target !== 'all')
        || (card.target && card.effect !== 'status' && (card.effect !== 'attack' || card.target !== 'all'))
        || (card.effect === 'status' && (!statuses.has(card.status ?? '') || !positive(card.duration)))) {
      throw new Error(`Nieprawidłowy efekt lub koszt karty: ${card.id}`)
    }
  }
  for (const starter of adventure.starters) {
    const cards = starter.cards.map(id => adventure.cards.find(card => card.id === id))
    if (cards.length < rules.min || (rules.max !== undefined && cards.length > rules.max) || cards.some(card => !card)
        || !cards.some(card => card?.effect === 'attack') || !cards.some(card => card?.effect === 'block')) {
      throw new Error(`Nieprawidłowa talia startowa: ${starter.id}`)
    }
  }
  const items = adventure.items ?? []
  if (new Set(items.map(item => item.id)).size !== items.length) throw new Error('Powtórzony identyfikator wyposażenia.')
  for (const item of items) {
    const stats = [item.attack ?? 0, item.defense ?? 0, item.hp ?? 0]
    if (!slots.has(item.slot) || !rarities.has(item.rarity) || !stats.some(amount => amount > 0)
        || stats.some(amount => !Number.isSafeInteger(amount) || amount < 0)) {
      throw new Error(`Nieprawidłowe wyposażenie: ${item.id}`)
    }
  }
  const enemies = new Map(adventure.enemies.map(enemy => [enemy.id, enemy]))
  const summoners = new Set(adventure.enemies.filter(enemy => [...enemy.intents, ...(enemy.phase?.intents ?? [])]
    .some(intent => intent.kind === 'summon')).map(enemy => enemy.id))
  for (const enemy of adventure.enemies) {
    if (!enemy.intents.length || (enemy.phase && (!positive(enemy.phase.atHp) || !enemy.phase.intents.length))) {
      throw new Error(`Brak cyklu zamiarów przeciwnika: ${enemy.id}`)
    }
    for (const intent of [...enemy.intents, ...(enemy.phase?.intents ?? [])]) {
      if (intent.kind === 'summon' ? !enemies.has(intent.enemy) || summoners.has(intent.enemy) : !positive(intent.amount)
          || (intent.kind === 'status' && (!statuses.has(intent.status) || !positive(intent.duration)))) {
        throw new Error(`Nieprawidłowy zamiar przeciwnika: ${enemy.id}`)
      }
    }
  }
}
