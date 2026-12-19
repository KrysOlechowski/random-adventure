import type { Card, CardStep, CombatStep, Enemy, EnemyStep, Intent, Status, Statuses } from './types.ts'

export const statusLabels: Record<Status, string> = {
  poison: 'Trucizna', weak: 'Osłabienie', exposed: 'Podatność', might: 'Siła', regeneration: 'Regeneracja',
}
export const enemyLevelLabels = { 1: 'Słaby', 2: 'Zwykły', 3: 'Silny', 4: 'Elitarny', 5: 'Boss' } as const
export const enemyLevel = (enemy: Enemy) => enemy.level ?? 2
export const statusCaps: Record<Status, number> = { poison: 8, weak: 4, exposed: 4, might: 4, regeneration: 6 }
export const negativeStatuses = ['poison', 'weak', 'exposed'] as const

export function applyStatus(effects: Statuses, status: Status, amount: number, turns: number): Statuses {
  return {
    ...effects,
    [status]: { amount: Math.min(statusCaps[status], (effects[status]?.amount ?? 0) + amount),
      turns: Math.min(3, Math.max(effects[status]?.turns ?? 0, turns)) },
  }
}

export function ageStatuses(effects: Statuses, periodic: boolean, previous = effects): Statuses {
  const next = { ...effects }
  for (const status of Object.keys(effects) as Status[]) {
    if ((status === 'poison' || status === 'regeneration') !== periodic || previous[status] !== effects[status]) continue
    const effect = effects[status]!
    if (effect.turns <= 1) delete next[status]
    else next[status] = { ...effect, turns: effect.turns - 1 }
  }
  return next
}

export function attackModifier(attacker: Statuses, defender: Statuses) {
  return (attacker.might?.amount ?? 0) - (attacker.weak?.amount ?? 0) + (defender.exposed?.amount ?? 0)
}

export function attackValue(amount: number, attacker: Statuses, defender: Statuses) {
  return Math.max(0, amount + attackModifier(attacker, defender))
}

export function cardSteps(card: Card): readonly CardStep[] {
  switch (card.effect) {
    case 'sequence': return card.effects
    case 'attack': return [
      { kind: 'attack', target: card.target === 'all' ? 'all' : 'target', amount: card.amount * (card.hits ?? 1), piercing: card.piercing },
      ...(card.guard ? [{ kind: 'block' as const, target: 'self' as const, amount: card.guard }] : []),
    ]
    case 'block': return [
      { kind: 'block', target: 'self', amount: card.amount },
      ...(card.riposte ? [{ kind: 'counter' as const, target: 'self' as const, amount: card.riposte }] : []),
    ]
    case 'status': return [{ kind: 'status', target: card.target ?? 'target', status: card.status!,
      amount: card.amount, duration: card.duration! }]
    default: return [{ kind: card.effect, target: 'self', amount: card.amount }]
  }
}

export function intentSteps(intent: Intent): readonly EnemyStep[] {
  switch (intent.kind) {
    case 'sequence': return intent.effects
    case 'attack': return [{ ...intent, kind: 'attack', target: 'hero' }]
    case 'block': return [{ ...intent, kind: 'block', target: 'self' }]
    case 'heal': return [{ ...intent, kind: 'heal', target: 'injured' }]
    case 'status': return [intent]
    case 'summon': return [{ ...intent, target: 'self' }]
  }
}

export function aimsAtEnemy(card: Card) {
  return cardSteps(card).some(step => step.target === 'target')
}

export function hasStep(card: Card, kind: CombatStep['kind']) {
  return card.effect === 'sequence' ? card.effects.some(step => step.kind === kind) : card.effect === kind
    || kind === 'block' && !!card.guard || kind === 'counter' && !!card.riposte
}

export function scaleIntentAttack(intent: Intent, scale: (amount: number) => number): Intent {
  if (intent.kind === 'attack') return { ...intent, amount: scale(intent.amount) }
  if (intent.kind === 'sequence') return { ...intent, effects: intent.effects.map(step =>
    step.kind === 'attack' ? { ...step, amount: scale(step.amount) } : step) }
  return intent
}
