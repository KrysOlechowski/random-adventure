import type { Adventure, Equipment, Game } from './types.ts'
import { hasStep } from './effects.ts'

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
  return deck.length >= min && (max === undefined || deck.length <= max) && cards.every(Boolean)
    && cards.some(card => card && hasStep(card, 'attack')) && cards.some(card => card && hasStep(card, 'block'))
}

export function deckWithReward(adventure: Adventure, game: Game, card: string, replace?: number): string[] | null {
  if (game.reward?.kind !== 'cards' || game.reward.taken || !game.reward.offers.includes(card)) return null
  return deckWithCard(adventure, game.deck, card, replace)
}

function deckWithCard(adventure: Adventure, current: readonly string[], card: string, replace?: number) {
  const rules = adventure.rules.deck
  if (!rules) return null
  const { max } = rules
  const deck = [...current]
  if (replace === undefined) {
    deck.push(card)
  } else {
    if (max === undefined || deck.length < max || !Number.isInteger(replace) || replace < 0 || replace >= deck.length) return null
    deck[replace] = card
  }
  return acceptsDeck(adventure, deck) ? deck : null
}

export function cardChoices(adventure: Adventure, deck: readonly string[], card: string) {
  return {
    card: adventure.cards.find(definition => definition.id === card)!,
    add: !!deckWithCard(adventure, deck, card),
    replace: adventure.rules.deck?.max === undefined || deck.length < adventure.rules.deck.max
      ? [] : deck.flatMap((id, index) => deckWithCard(adventure, deck, card, index) ? [{ card: id, index }] : []),
  }
}

export function deckWithoutCard(adventure: Adventure, deck: readonly string[], index: number): string[] | null {
  if (!Number.isInteger(index) || index < 0 || index >= deck.length) return null
  const next = deck.filter((_, position) => position !== index)
  return acceptsDeck(adventure, next) ? next : null
}

export function removableCards(adventure: Adventure, deck: readonly string[]) {
  return deck.flatMap((id, index) => deckWithoutCard(adventure, deck, index) ? [{ id, index }] : [])
}

export function battleRemovalPrice(adventure: Adventure, game: Game) {
  const reward = game.reward
  if (game.phase === 'reward' && reward?.kind === 'cards' && !reward.purchase) {
    return adventure.rules.deck?.removeAfterBattle
  }
}
