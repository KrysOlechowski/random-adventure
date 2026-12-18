import type { Status, Statuses } from './types.ts'

export const statusLabels: Record<Status, string> = {
  poison: 'Trucizna', weak: 'Osłabienie', exposed: 'Podatność', might: 'Siła',
}
const caps: Record<Status, number> = { poison: 8, weak: 4, exposed: 4, might: 4 }

export function applyStatus(effects: Statuses, status: Status, amount: number, turns: number): Statuses {
  return {
    ...effects,
    [status]: { amount: Math.min(caps[status], (effects[status]?.amount ?? 0) + amount),
      turns: Math.min(3, Math.max(effects[status]?.turns ?? 0, turns)) },
  }
}

export function ageStatuses(effects: Statuses, poison: boolean, previous = effects): Statuses {
  const next = { ...effects }
  for (const status of Object.keys(effects) as Status[]) {
    if ((status === 'poison') !== poison || previous[status] !== effects[status]) continue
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
