import type { GameView } from '../../engine/game.ts'
import type { Action } from '../../engine/types.ts'

function dominatesGear(candidate: { attack?: number; defense?: number; hp?: number },
  current: typeof candidate | undefined, price: number) {
  const keys = ['attack', 'defense', 'hp'] as const
  const differences = keys.map(stat => (candidate[stat] ?? 0) - (current?.[stat] ?? 0))
  return differences.every(delta => delta <= 0) && (differences.some(delta => delta < 0) || price > 0)
}

// Scope: consequences established using the observation alone.
export function dominatedExpeditionChoice(view: GameView, action: Action | null) {
  if (action?.type === 'visitShop') {
    const merchant = view.expedition?.merchant
    const offer = merchant?.offers.find(offer => offer.id === action.offer)
    if (offer?.equipment && dominatesGear(offer.equipment, view.equipment.find(item => item.slot === offer.equipment!.slot), offer.price)) {
      return 'worseGearQuote'
    }
    if (offer?.kind === 'heal') {
      const missing = view.maxHp - view.hp
      const free = view.room.resolved ? 0 : view.room.heal ?? view.expedition?.npc?.heal ?? 0
      if (free >= missing && offer.price > 0) return 'paidHealingCoveredByFreeSource'
      if (merchant?.offers.some(other => other.kind === 'heal' && other.allowed && other.price < offer.price
          && other.amount >= missing && offer.amount <= other.amount)) return 'moreExpensiveFullHealing'
    }
  }
  if (action?.type === 'equip' && view.reward?.kind === 'item'
      && dominatesGear(view.reward.item, view.reward.current, view.expedition?.price ?? 0)) return 'worseGearEquipped'
  if (action?.type === 'trap') {
    const trap = view.expedition?.trap
    if (trap?.some(option => option.id === 'disarm' && option.allowed)
        && trap.some(option => option.id === action.choice && (option.hp < 0 || option.gold < 0))) return 'avoidableTrapCost'
  }
}
