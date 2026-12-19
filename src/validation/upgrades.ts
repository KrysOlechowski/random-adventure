import type { Adventure, CardStep, UpgradeOperation } from '../engine/types.ts'

const integer = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max

function validAddition(effect: CardStep) {
  switch (effect?.kind) {
    case 'breakBlock': return effect.target === 'target' && integer(effect.amount, 1, 6)
    case 'counter': return effect.target === 'self' && integer(effect.amount, 1, 3)
    case 'cleanse': return effect.target === 'self'
    case 'draw': return effect.target === 'self' && effect.amount === 1
    case 'status':
      return integer(effect.amount, 1, 2) && integer(effect.duration, 1, 2)
        && (effect.status === 'regeneration' ? effect.target === 'self'
          : (effect.status === 'poison' || effect.status === 'weak') && effect.target === 'target')
    default: return false
  }
}

function validOperation(operation: UpgradeOperation) {
  switch (operation?.kind) {
    case 'amount': return ['attack', 'block', 'heal', 'status'].includes(operation.effect) && integer(operation.amount, 1, 3)
    case 'duration': return integer(operation.amount, 1, 2)
    case 'piercing':
    case 'hit':
    case 'discount': return true
    case 'add': return validAddition(operation.effect)
    default: return false
  }
}

export function assertUpgrades(adventure: Adventure) {
  const rules = adventure.upgrades
  if (!rules) return
  if (!integer(rules.limit, 0, 6) || !integer(rules.everyWins, 1, 30) || !integer(rules.price, 0, 1000)
      || (rules.enabled !== undefined && typeof rules.enabled !== 'boolean') || !Array.isArray(rules.pool) || !rules.pool.length) {
    throw new Error('Nieprawidłowe zasady ulepszeń kart.')
  }
  const ids = new Set<string>()
  for (const upgrade of rules.pool) {
    if (!upgrade || !/^[a-z0-9][a-z0-9-]*$/.test(upgrade.id) || !upgrade.name?.trim() || ids.has(upgrade.id)
        || !integer(upgrade.repeats, 1, 3) || !validOperation(upgrade.operation)) {
      throw new Error(`Nieprawidłowe ulepszenie karty ${upgrade?.id ?? ''}.`)
    }
    ids.add(upgrade.id)
  }
}
