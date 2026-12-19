import { applyStatus } from '../engine/effects.ts'
import type { Card } from '../engine/types.ts'
import type { ChoiceContext } from './types.ts'

type Context = {
  rules: ChoiceContext['view']['battleRules']
  attack: number
  defense: number
  hp: number
  maxHp: number
}

type CardPotential = { cost: number; attack: number; guard: number; heal: number; energy: number; draw: number }

export type DeckValue = { offense: number; protection: number; flexibility: number; healing: number; total: number }

const mean = (first: number, later: number) => first * .4 + later * .6
const limited = (card: Card) => card.uses === undefined ? 1 : Math.min(1, .58 + Math.max(0, card.uses - 1) * .14)

// The first drawn card in this ranking contributes its full value. Draws are
// without replacement. Equal copies take separate places in the population.
function expectedBest(values: number[], hand: number) {
  const size = values.length
  if (hand <= 0 || !size) return 0
  if (hand >= size) return Math.max(0, ...values)
  values.sort((a, b) => b - a)
  let missed = 1
  let value = 0
  for (let i = 0; i <= size - hand && values[i] > 0; i++) {
    const found = missed * hand / (size - i)
    value += found * values[i]
    missed -= found
  }
  return value
}

function expectedCheapPair(values: number[], hand: number) {
  const size = values.length
  if (hand < 2 || size < 2) return 0
  values.sort((a, b) => b - a)
  let zero = 1
  let one = 0
  let value = 0
  for (let i = 0; i < size && values[i] > 0; i++) {
    const foundSecond = one * Math.min(1, (hand - 1) / (size - i))
    const foundFirst = zero * Math.min(1, hand / (size - i))
    value += foundSecond * values[i]
    one += foundFirst - foundSecond
    zero -= foundFirst
  }
  return value
}

export function deckValue(deck: readonly Card[], { rules, attack, defense, hp, maxHp }: Context): DeckValue {
  const hpRatio = hp / Math.max(1, maxHp)
  const attackDensity = deck.filter(card => card.effect === 'attack' && card.cost <= rules.energy).length / Math.max(1, deck.length)
  const cards: CardPotential[] = deck.map(card => {
    const effect = card.status && applyStatus({}, card.status, card.amount, card.duration ?? 1)[card.status]
    const duration = Math.min(2.4, effect ? effect.turns : 1)
    const amount = effect ? effect.amount : card.amount
    const attacks = card.effect === 'attack'
    const area = card.target === 'all' ? 1.35 : 1
    const repeat = limited(card)
    return {
      cost: card.cost,
      attack: repeat * (attacks ? area * (card.amount * (card.hits ?? 1) + attack + (card.piercing ? 1.25 : 0))
        : card.status === 'poison' ? amount * duration * .88 * area
        : card.status === 'exposed' || card.status === 'might' ? amount * (duration + .5) * attackDensity
        : 0) + repeat * (card.effect === 'counter' ? card.amount : card.riposte ?? 0) * .72,
      guard: repeat * (card.effect === 'block' ? card.amount + defense : attacks && card.guard ? card.guard + defense
        : card.status === 'weak' ? amount * duration * area * .62 : 0),
      heal: card.effect === 'heal' ? repeat * Math.min(card.amount, maxHp - hp + maxHp * .16) : 0,
      energy: card.effect === 'energy' ? repeat * Math.max(0, card.amount - card.cost) : 0,
      draw: card.effect === 'draw' ? repeat * card.amount : 0,
    }
  })

  function handValues(hand: number) {
    const energy = rules.energy
    const extraEnergy = expectedBest(cards.map(card => card.cost <= energy ? Math.min(1, card.energy * .8) : 0), hand)
    const extraDraw = expectedBest(cards.map(card => card.cost < energy || card.cost === 0
      ? Math.min(1, card.draw * .65 / (1 + card.cost)) : 0), hand)

    function role(value: (card: CardPotential) => number, budget: number, slots: number) {
      return expectedBest(cards.map(card => card.cost <= budget ? value(card) : 0), slots)
    }
    function projected(value: (card: CardPotential) => number, budget: number) {
      const current = role(value, budget, hand)
      const drawn = extraDraw && hand < cards.length ? role(value, budget, hand + 1) : current
      const boosted = extraEnergy ? role(value, budget + 1, hand) : current
      return current + extraDraw * (drawn - current) + extraEnergy * (boosted - current)
    }

    return {
      offense: projected(card => card.attack, energy),
      protection: projected(card => Math.min(card.guard, 9) + Math.max(0, card.guard - 9) * .24, energy),
      // Cheap, useful cards leave energy for a second action. Hybrid cards cover
      // both needs even when the draw fails to supply an affordable pair.
      flexibility: projected(card => (Math.min(card.attack, 10) + Math.min(card.guard, 8)) / (1 + card.cost * .8)
        + Math.min(card.attack, card.guard) * .36, Math.max(0, energy - 1))
        + expectedCheapPair(cards.map(card => card.cost * 2 <= energy ? Math.max(card.attack, card.guard) : 0), hand) * .23
        + extraEnergy * Math.min(1.8, energy * .9)
        + extraDraw * Math.min(.9, Math.max(0, cards.length - hand) * .45),
      healing: projected(card => card.heal, energy),
    }
  }

  const opening = handValues(rules.openingDraw)
  const later = rules.draw === rules.openingDraw ? opening : handValues(rules.draw)
  const attackPotential = mean(opening.offense, later.offense)
  const guardPotential = mean(opening.protection, later.protection)
  // Survival matters more when wounded. Diminishing returns favor filling a gap.
  const offense = Math.min(8, attackPotential) + Math.max(0, attackPotential - 8) * .74
  const protection = (Math.min(6, guardPotential) + Math.max(0, guardPotential - 6) * .70) * (1 - hpRatio * .25)
  const flexibility = mean(opening.flexibility, later.flexibility) * .80
  const healing = mean(opening.healing, later.healing) * (1.04 - hpRatio * .49)
  const total = offense + protection + flexibility + healing
  return { offense, protection, flexibility, healing, total }
}
