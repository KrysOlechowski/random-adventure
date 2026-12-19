import type { Card, Combat, Statuses } from '../../engine/types.ts'

function effects(statuses: Statuses) {
  return Object.entries(statuses).sort(([a], [b]) => a.localeCompare(b))
}

export function phaseChanged(before: Combat, after: Combat) {
  return after.foes.some(foe => foe.secondPhase && before.foes.some(previous => previous.key === foe.key && !previous.secondPhase))
}

export function currentStatusKey(combat: Combat, cards: ReadonlyMap<string, Card>) {
  const limited = [...combat.hand, ...combat.draw, ...combat.discard]
    .filter(card => cards.get(card.cardId)?.uses !== undefined)
    .map(({ key, used }) => [key, used]).sort(([a], [b]) => a - b)
  return JSON.stringify([effects(combat.effects), combat.focus, limited, combat.foes
    .filter(foe => foe.hp > 0).map(foe => [foe.key, foe.hp, foe.block, foe.secondPhase, foe.intentIndex, foe.summoned, effects(foe.effects)])])
}
