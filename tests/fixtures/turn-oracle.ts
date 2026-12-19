import { cardForInstance } from '../../src/engine/combat.ts'
import { aimsAtEnemy, hasStep } from '../../src/engine/effects.ts'
import { act } from '../../src/engine/game.ts'
import type { Adventure, Game } from '../../src/engine/types.ts'

// Offline reference. It sees the actual scenario, but never chooses based on a future draw.
export function checkTurn(adventure: Adventure, initial: Game, limit = 1024) {
  const turn = initial.combat!.turn
  const queue = [initial]
  const seen = new Set<string>()
  let states = 0
  let survives = false
  let wins = false
  while (queue.length && states < limit) {
    const game = queue.pop()!
    if (!game.combat || game.combat.turn !== turn) {
      survives ||= game.hp > 0
      wins ||= game.hp > 0 && !game.combat
      if (wins) break
      continue
    }
    const key = JSON.stringify([game.hp, game.combat])
    if (seen.has(key)) continue
    seen.add(key)
    states++
    queue.push(act(adventure, game, { type: 'endTurn' }))
    const focused = act(adventure, game, { type: 'focus' })
    if (focused !== game) queue.push(focused)
    const targets = game.combat.foes.filter(foe => foe.hp > 0)
    for (const card of game.combat.hand) {
      const definition = cardForInstance(adventure.cards, game.combat, card)
      if (hasStep(definition, 'draw')) continue
      for (const target of aimsAtEnemy(definition) ? targets : targets.filter(foe => foe.key === game.combat!.target)) {
        const aimed = target.key === game.combat.target ? game : act(adventure, game, { type: 'target', key: target.key })
        const after = act(adventure, aimed, { type: 'play', key: card.key })
        if (after !== aimed) queue.push(after)
      }
    }
  }
  return { survives, wins, complete: wins || !queue.length, states }
}
