import { cardForInstance, currentIntent, hasUses, resolveEnemyPhase } from '../../engine/combat.ts'
import { aimsAtEnemy, hasStep, intentSteps } from '../../engine/effects.ts'
import { act } from '../../engine/game.ts'
import { currentStatusKey, phaseChanged } from './combat-state.ts'
import type { Action, Adventure, Card, Combat, Game } from '../../engine/types.ts'

type End = { hp: number; left: string; won: boolean }
type Witness = { actions: Action[]; end: End }
type Stop = 'draw' | 'phase' | 'summon' | 'invalid'

function finish(hp: number, combat: Combat | null, cards: ReadonlyMap<string, Card>): End {
  const won = hp > 0 && !combat?.foes.some(foe => foe.hp > 0)
  return { hp, won, left: hp <= 0 || won || !combat ? '' : currentStatusKey(combat, cards) }
}

export function createCombatAudit(adventure: Adventure, limit = 384) {
  const cards = new Map(adventure.cards.map(card => [card.id, card]))
  function step(game: Game, action: Action): { state: Game } | { end: End } | { stop: Stop } {
    const combat = game.combat!
    if (action.type === 'endTurn') {
      // Inspect the resolved turn before the next random hand is dealt.
      const resolved = resolveEnemyPhase(adventure, game.hp, combat, game.maxHp)
      if (phaseChanged(combat, resolved.combat)) return { stop: 'phase' }
      if (resolved.combat.foes.some(foe => !combat.foes.some(previous => previous.key === foe.key))
          || combat.foes.some(foe => !foe.summoned && intentSteps(currentIntent(foe)).some(step => step.kind === 'summon'))) return { stop: 'summon' }
      return { end: finish(resolved.hp, resolved.combat, cards) }
    }
    const after = act(adventure, game, action)
    if (after === game) return { stop: 'invalid' }
    if (action.type === 'play' && after.combat) {
      const instance = combat.hand.find(card => card.key === action.key)!
      if (hasStep(cardForInstance(adventure.cards, combat, instance), 'draw') && after.combat.hand.some(card =>
        !combat.hand.some(previous => previous.key === card.key && previous.used === card.used))) return { stop: 'draw' }
      if (phaseChanged(combat, after.combat)) return { stop: 'phase' }
    }
    return after.combat ? { state: after } : { end: finish(after.hp, null, cards) }
  }

  function replay(initial: Game, actions: readonly Action[]) {
    let game = initial
    for (const action of actions) {
      const next = step(game, action)
      if ('end' in next || 'stop' in next) return next
      game = next.state
    }
    return { stop: 'invalid' as const }
  }

  function search(initial: Game, visit: (candidate: Witness) => void) {
    const queue: { game: Game; actions: Action[] }[] = []
    const seen = new Set<string>()
    const cut = new Set<Stop>()
    let limited = false

    function push(game: Game, actions: Action[]) {
      const combat = game.combat!
      const key = JSON.stringify([game.hp, combat.energy, combat.block, combat.counter, combat.target,
        currentStatusKey(combat, cards), combat.hand.map(({ key, used }) => [key, used])])
      if (seen.has(key)) return
      if (seen.size >= limit) {
        limited = true
        return
      }
      seen.add(key)
      queue.push({ game, actions })
    }
    push(initial, [])
    for (const { game, actions } of queue) {
      const combat = game.combat!
      function tryActions(prefix: Action[], aimed: Game, action: Action) {
        const next = step(aimed, action)
        if ('end' in next) visit({ end: next.end, actions: [...actions, ...prefix, action] })
        else if ('stop' in next) {
          if (next.stop !== 'invalid') cut.add(next.stop)
        } else push(next.state, [...actions, ...prefix, action])
      }
      tryActions([], game, { type: 'endTurn' })
      tryActions([], game, { type: 'focus' })
      const used = new Set<string>()
      for (const instance of combat.hand) {
        const card = cardForInstance(adventure.cards, combat, instance)
        const copy = JSON.stringify([instance.cardId, combat.variants?.[instance.key]?.upgrades, card.uses === undefined ? 0 : instance.used])
        if (used.has(copy) || card.cost > combat.energy || !hasUses(card, instance.used)) continue
        used.add(copy)
        const action = { type: 'play', key: instance.key } as const
        const aims = aimsAtEnemy(card)
        if (!aims) tryActions([], game, action)
        else for (const foe of combat.foes) {
          if (foe.hp <= 0) continue
          const target = { type: 'target', key: foe.key } as const
          if (foe.key === combat.target) tryActions([], game, action)
          else tryActions([target], act(adventure, game, target), action)
        }
      }
    }
    return { states: seen.size, limited, cut: [...cut] }
  }

  function assess(initial: Game, actions: Action[]) {
    const actual = replay(initial, actions)
    const proofs: Partial<Record<'win' | 'survive' | 'health' | 'target' | 'order', Witness>> = {}
    let canWin = false
    let canSurvive = false
    let bestPublic: Witness | undefined
    const originalPlays = playedKeys(actions)
    const originalSet = [...originalPlays].sort().join(',')
    const focusCount = actions.filter(action => action.type === 'focus').length
    const originalTargets = JSON.stringify(actions.filter(action => action.type === 'target'))
    const originalNonTargets = JSON.stringify(actions.filter(action => action.type !== 'target'))
    const coverage = search(initial, candidate => {
      const { end } = candidate
      if (!bestPublic || Number(end.won) > Number(bestPublic.end.won)
          || end.won === bestPublic.end.won && end.hp > bestPublic.end.hp) bestPublic = candidate
      canWin ||= end.won
      canSurvive ||= end.hp > 0
      if (!('end' in actual)) return
      const better = end.hp > 0 && (actual.end.hp === 0 || end.won && !actual.end.won && end.hp >= actual.end.hp
        || end.won === actual.end.won && end.left === actual.end.left && end.hp > actual.end.hp)
      if (end.won && !actual.end.won && (!proofs.win || end.hp > proofs.win.end.hp)) proofs.win = candidate
      if (end.hp > 0 && actual.end.hp === 0) proofs.survive ??= candidate
      if (better && end.won === actual.end.won && actual.end.hp > 0) {
        if (!proofs.health || end.hp > proofs.health.end.hp) proofs.health = candidate
      }
      if (!better || candidate.actions.filter(action => action.type === 'focus').length !== focusCount) return
      const plays = playedKeys(candidate.actions)
      if ([...plays].sort().join(',') !== originalSet) return
      const targets = JSON.stringify(candidate.actions.filter(action => action.type === 'target'))
      if (targets === originalTargets && plays.join(',') !== originalPlays.join(',')) proofs.order ??= candidate
      if (targets !== originalTargets && JSON.stringify(candidate.actions.filter(action => action.type !== 'target'))
        === originalNonTargets) proofs.target ??= candidate
    })

    let redundantBlock = 0
    if ('end' in actual && actual.end.hp > 0) {
      for (const [index, action] of actions.entries()) {
        if (action.type !== 'play') continue
        const instance = initial.combat!.hand.find(card => card.key === action.key)
        if (!instance || !hasStep(cardForInstance(adventure.cards, initial.combat!, instance), 'block')) continue
        const shortened = replay(initial, actions.filter((_, position) => position !== index))
        if ('end' in shortened && shortened.end.hp === actual.end.hp && shortened.end.won === actual.end.won
            && shortened.end.left === actual.end.left) redundantBlock++
      }
    }
    const certifiedError = 'end' in actual && Boolean(proofs.survive || proofs.health || proofs.target || proofs.order
      || proofs.win && proofs.win.end.hp >= actual.end.hp)
    return { actual, ...coverage, canWin, canSurvive, certifiedError, proofs, redundantBlock, bestPublic }
  }

  return { assess, step }
}

function playedKeys(actions: Action[]) {
  return actions.flatMap(action => action.type === 'play' ? [action.key] : [])
}
