import { cardSteps, hasStep, intentSteps, statusLabels } from '../engine/effects.ts'
import type { Adventure, CombatStep } from '../engine/types.ts'

const positive = (value: number | undefined) => Number.isSafeInteger(value) && value! > 0
const statuses = new Set(Object.keys(statusLabels))
const rarities = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary'])
const slots = new Set(['weapon', 'shield', 'armor', 'amulet'])
const cardEffects = new Set(['attack', 'block', 'heal', 'draw', 'energy', 'status', 'counter'])

export function resourceRisks(adventure: Adventure): string[] {
  return adventure.cards.filter(card => !positive(card.uses) &&
    (card.effect !== 'sequence' || Array.isArray(card.effects)) && cardSteps(card).some(step =>
      step?.kind === 'energy' || step?.kind === 'draw' || step?.kind === 'heal'
      || step?.kind === 'status' && step.status === 'regeneration')).map(card => card.id)
}

function validStep(step: CombatStep, side: 'hero' | 'enemy'): boolean {
  if (!step || !(side === 'hero' ? ['self', 'target', 'all'] : ['self', 'hero', 'injured', 'ally', 'objective']).includes(step.target)) return false
  const opponent = side === 'hero' ? step.target === 'target' || step.target === 'all' : step.target === 'hero'
  switch (step.kind) {
    case 'attack': return (opponent || step.target === 'objective' && side === 'enemy') && positive(step.amount)
      && (step.hits === undefined || positive(step.hits) && step.hits <= 8)
      && (step.piercing === undefined || step.piercing === true)
    case 'breakBlock': return opponent && positive(step.amount)
    case 'status': return (opponent || step.target === 'self' || step.target === 'ally' && step.status === 'might') && positive(step.amount)
      && positive(step.duration) && statuses.has(step.status)
    case 'heal': return (step.target === 'self' || step.target === 'injured') && positive(step.amount)
    case 'block': return (step.target === 'self' || step.target === 'ally') && positive(step.amount)
    case 'cleanse': return step.target === 'self'
    case 'draw':
    case 'energy':
    case 'counter': return side === 'hero' && step.target === 'self' && positive(step.amount)
    case 'interrupt':
    case 'stun':
    case 'redirect': return side === 'hero' && step.target === 'target' && positive(step.chance) && step.chance <= 100
    case 'summon': return side === 'enemy' && step.target === 'self' && !!step.enemy
  }
  return false
}

export function assertRewards(adventure: Adventure) {
  const resources = resourceRisks(adventure)
  if (resources.length) throw new Error(`Nielimitowane odnawianie zasobów w walce: ${resources.join(', ')}`)
  const rules = adventure.rules.deck
  const ids = new Set(adventure.cards.map(card => card.id))
  const rewards = new Set(rules?.rewards)
  if (ids.size !== adventure.cards.length || rules && (rewards.size !== rules.rewards.length || rewards.size < 3
      || [...rewards].some(id => !ids.has(id)) || !positive(rules.min) || rules.min < 3
      || (rules.max !== undefined && (!positive(rules.max) || rules.max > 7 || rules.min > rules.max))
      || (rules.removeAfterBattle !== undefined && (!positive(rules.removeAfterBattle) || rules.max !== undefined))
      || (adventure.rules.openingDraw !== undefined && !positive(adventure.rules.openingDraw)))) {
    throw new Error('Nieprawidłowy limit talii lub pula nagród kart.')
  }
  if (adventure.rules.maxEnergy !== undefined
      && (!positive(adventure.rules.maxEnergy) || adventure.rules.maxEnergy < adventure.rules.energy)) {
    throw new Error('Nieprawidłowa maksymalna energia bazowa.')
  }
  if (adventure.rules.finaleRewards !== undefined && typeof adventure.rules.finaleRewards !== 'boolean') {
    throw new Error('Nieprawidłowe ustawienie nagrody za finał.')
  }
  for (const card of adventure.cards) {
    const invalidLegacy = card.effect !== 'sequence' && (!cardEffects.has(card.effect) || !positive(card.amount)
        || card.effects !== undefined
        || (card.hits !== undefined && (card.effect !== 'attack' || !positive(card.hits)))
        || (card.guard !== undefined && (card.effect !== 'attack' || !positive(card.guard)))
        || (card.piercing !== undefined && (card.effect !== 'attack' || card.piercing !== true))
        || (card.riposte !== undefined && (card.effect !== 'block' || !positive(card.riposte)))
        || (card.target && card.target !== 'self' && card.target !== 'all')
        || (card.target && card.effect !== 'status' && (card.effect !== 'attack' || card.target !== 'all'))
        || (card.effect === 'status' && (!statuses.has(card.status ?? '') || !positive(card.duration))))
    const invalidSequence = card.effect === 'sequence' && (!Array.isArray(card.effects) || !card.effects.length
      || [card.amount, card.hits, card.piercing, card.guard, card.riposte, card.target, card.status, card.duration]
        .some(value => value !== undefined)
      || !card.effects.every(step => validStep(step, 'hero')) || card.effects.filter(step => 'chance' in step).length > 1)
    const invalidSacrifice = card.sacrifice !== undefined && (!card.rarity || !['rare', 'epic', 'legendary'].includes(card.rarity)
      || !Array.isArray(card.sacrifice) || !card.sacrifice.length || !card.sacrifice.every(step => validStep(step, 'hero')) || card.sacrifice.some(step => 'chance' in step))
    if (invalidLegacy || invalidSequence || invalidSacrifice || !Number.isSafeInteger(card.cost) || card.cost < 0
        || (card.uses !== undefined && !positive(card.uses)) || (card.rarity && !rarities.has(card.rarity))) {
      throw new Error(`Nieprawidłowy efekt lub koszt karty: ${card.id}`)
    }
  }
  for (const starter of adventure.starters) {
    const cards = starter.cards.map(id => adventure.cards.find(card => card.id === id))
    if (cards.length < (rules?.min ?? 3) || (rules?.max !== undefined && cards.length > rules.max) || cards.some(card => !card)
        || !cards.some(card => card && hasStep(card, 'attack')) || !cards.some(card => card && hasStep(card, 'block'))) {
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
  const levelsConfigured = adventure.enemies.some(enemy => enemy.level !== undefined)
  const cycles = (enemy: Adventure['enemies'][number]) => [...enemy.intents, ...(enemy.phase?.intents ?? [])]
  const summoners = new Set(adventure.enemies.filter(enemy => cycles(enemy).some(intent => intent.kind === 'summon'
    || intent.kind === 'sequence' && Array.isArray(intent.effects) && intent.effects.some(step => step?.kind === 'summon')))
    .map(enemy => enemy.id))
  for (const enemy of adventure.enemies) {
    if (levelsConfigured && (!Number.isInteger(enemy.level) || enemy.level! < 1 || enemy.level! > 5)) {
      throw new Error(`Nieprawidłowy poziom przeciwnika: ${enemy.id}`)
    }
    if (!enemy.intents.length || (enemy.phase && (!positive(enemy.phase.atHp) || !enemy.phase.intents.length))) {
      throw new Error(`Brak cyklu zamiarów przeciwnika: ${enemy.id}`)
    }
    for (const intent of cycles(enemy)) {
      if ((intent.uses !== undefined && !positive(intent.uses))
          || (intent.fallbackAttack !== undefined && (!intent.uses || !positive(intent.fallbackAttack)))
          || (intent.special !== undefined && !intent.special.trim()) || (intent.prepares !== undefined && !intent.prepares.trim())
          || intent.kind === 'sequence' && (!Array.isArray(intent.effects) || !intent.effects.length)
          || !intentSteps(intent)?.every(step => validStep(step, 'enemy')
            && (step.kind !== 'summon' || enemies.has(step.enemy) && !summoners.has(step.enemy)))) {
        throw new Error(`Nieprawidłowy zamiar przeciwnika: ${enemy.id}`)
      }
    }
  }
}
