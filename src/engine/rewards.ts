import type { Adventure, Equipment, Game } from './types.ts'

export function equipmentStats(adventure: Adventure, equipment: Equipment) {
  const ids = Object.values(equipment)
  return (adventure.items ?? []).filter(item => ids.includes(item.id)).reduce((stats, item) => ({
    attack: stats.attack + (item.attack ?? 0),
    defense: stats.defense + (item.defense ?? 0),
    hp: stats.hp + (item.hp ?? 0),
  }), { attack: 0, defense: 0, hp: 0 })
}

export function acceptsDeck(adventure: Adventure, deck: readonly string[]): boolean {
  const cards = deck.map(id => adventure.cards.find(card => card.id === id))
  const { min, max } = adventure.rules.deck ?? { min: 3, max: 5 }
  return deck.length >= min && deck.length <= max && cards.every(Boolean)
    && cards.some(card => card?.effect === 'attack') && cards.some(card => card?.effect === 'block')
}

export function deckWithReward(adventure: Adventure, game: Game, card: string, replace?: number): string[] | null {
  if (game.reward?.kind !== 'cards' || !game.reward.offers.includes(card)) return null
  const { max } = adventure.rules.deck!
  const deck = [...game.deck]
  if (replace === undefined) {
    if (deck.length >= max) return null
    deck.push(card)
  } else {
    if (deck.length < max || !Number.isInteger(replace) || replace < 0 || replace >= deck.length) return null
    deck[replace] = card
  }
  return acceptsDeck(adventure, deck) ? deck : null
}
