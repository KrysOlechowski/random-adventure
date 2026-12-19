import { currentIntent, focus, hasUses, resolveCard, resolveEnemyPhase } from '../engine/combat.ts'
import { attackModifier } from '../engine/effects.ts'
import type { Action, Card, Combat, Enemy, Fighter, Statuses } from '../engine/types.ts'
import type { ChoiceContext } from './types.ts'

type View = ChoiceContext['view']
type TurnAction = Extract<Action, { type: 'play' | 'target' | 'focus' | 'endTurn' }>
type Outcome = 'win' | 'survive' | 'uncertain' | 'defeat'
const rank: Record<Outcome, number> = { win: 3, survive: 2, uncertain: 1, defeat: 0 }
const stateLimit = 384

interface Node {
  hp: number
  combat: Combat
  actions: TurnAction[]
  drawn: number
  drawValue: number
  limitedUses: number
}

interface Candidate {
  actions: TurnAction[]
  outcome: Outcome
  certainWin: boolean
  hp: number
  foes: { key: number; hp: number; block: number }[]
  unknownDraws: number
  score: number
}

export interface TurnPlan {
  action: TurnAction
  chosen: Candidate
  alternatives: Candidate[]
  states: number
  limited: boolean
  reason: string
}

const noDraw: NonNullable<Parameters<typeof resolveCard>[5]> = (_cards, combat, rng) => ({ combat, rng })

function estimateCombat(visible: NonNullable<View['combat']>): { combat: Combat; reinforcement: Enemy } {
  const reinforcement: Enemy = { id: 'unknown-ally', name: 'Nieznany pomocnik', art: '', gold: 0,
    hp: Math.max(1, Math.round(visible.foes.reduce((sum, foe) => sum + foe.maxHp, 0) / visible.foes.length / 2)),
    intents: [{ kind: 'block', amount: 0 }] }
  const foes: Fighter[] = visible.foes.map(foe => {
    const announced = foe.intent
    // At a displayed zero, use the highest base attack consistent with the public modifiers.
    const intent = announced.kind === 'attack'
      ? { ...announced, amount: Math.max(0, announced.amount - attackModifier(foe.effects, visible.effects)) }
      : announced.kind === 'summon' ? { ...announced, enemy: reinforcement.id } : announced
    return {
      key: foe.key, hp: foe.hp, block: foe.block, effects: foe.effects, intentIndex: 0, secondPhase: foe.secondPhase,
      summoned: !foe.canSummon && visible.foes.length < 3,
      enemy: { id: String(foe.key), name: foe.name, hp: foe.maxHp, art: foe.art, gold: 0, intents: [intent],
        // Only the announced intent is available, even after a hypothetical phase crossing.
        ...(foe.secondPhase && { phase: { atHp: 0, intents: [intent] } }) },
    }
  })
  return { reinforcement, combat: {
    foes, target: visible.target, gold: 0, effects: visible.effects, counter: visible.counter, focus: visible.focus.state,
    turn: visible.turn, energy: visible.energy, block: visible.block,
    hand: visible.hand.map(card => ({ cardId: card.id, key: card.key, used: card.used })), draw: [], discard: [],
  } }
}

function statusValue(effects: Statuses, hp: number) {
  return Math.min(hp, (effects.poison?.amount ?? 0) * Math.min(effects.poison?.turns ?? 0, 2)) * .7
    + (effects.weak?.amount ?? 0) * .85 + (effects.exposed?.amount ?? 0) * .65 - (effects.might?.amount ?? 0) * .7
}

function compare(a: Candidate, b: Candidate) {
  const victoryHealth = a.certainWin && b.certainWin ? a.hp - b.hp : 0
  return rank[a.outcome] - rank[b.outcome] || Number(a.certainWin) - Number(b.certainWin)
    || victoryHealth || a.score - b.score || b.actions.length - a.actions.length
}

function stateKey(node: Node, cards: Map<string, Card>) {
  const { combat, hp, drawn, drawValue } = node
  const effects = (value: Statuses) => Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
  const hand = combat.hand.map(({ cardId, used }) => JSON.stringify([cardId, cards.get(cardId)?.uses ? used : 0])).sort()
  return JSON.stringify([hp, combat.energy, combat.block, combat.counter, combat.focus, combat.target, effects(combat.effects),
    combat.foes.map(foe => [foe.key, foe.hp, foe.block, effects(foe.effects)]),
    hand, drawn, drawValue, node.limitedUses,
  ])
}

export function planTurn(view: View, deck: readonly Card[], quietTurns = 0, explain = false, maxStates = stateLimit): TurnPlan {
  const visible = view.combat!
  const { combat, reinforcement } = estimateCombat(visible)
  const cardList = visible.hand
  const cards = new Map(cardList.map(card => [card.id, card]))
  const queue: Node[] = [{ hp: view.hp, combat, actions: [], drawn: 0, drawValue: 0, limitedUses: 0 }]
  const visited = new Set([stateKey(queue[0], cards)])
  const forecast = { enemies: [reinforcement], rules: { energy: 0 } }
  const originalFoes = new Map(visible.foes.map(foe => [foe.key, foe]))
  const freeCards = deck.some(card => card.cost === 0)
  const alternatives: Candidate[] = []
  let best: Candidate | undefined
  let limited = false

  function consider(node: Node, endTurn: boolean) {
    const resolved = endTurn ? resolveEnemyPhase(forecast, node.hp, node.combat) : node
    const foes = resolved.combat.foes.filter(foe => foe.hp > 0)
    const outcome: Outcome = resolved.hp === 0 ? (node.drawValue > 0 ? 'uncertain' : 'defeat')
      : foes.length ? 'survive' : 'win'
    const finish = endTurn ? [...node.actions, { type: 'endTurn' } as const] : node.actions
    const missing = view.maxHp - resolved.hp
    const danger = resolved.hp * 1.15 - missing * missing / Math.max(1, view.maxHp) * .5
    const opposition = foes.reduce((sum, foe) => sum + foe.hp + 6 + foe.block * .3 - statusValue(foe.effects, foe.hp), 0)
    const ongoing = foes.length ? node.drawValue - statusValue(resolved.combat.effects, resolved.hp)
      - node.limitedUses * .28 : 0
    const score = danger - opposition * (1 + Math.min(quietTurns, 6) * .15) + ongoing - finish.length * .12
    const possibleIntentChange = endTurn && outcome === 'win' && node.combat.foes.some((foe, index, preceding) => {
      if (foe.secondPhase || foe.hp <= 0 || foe.hp >= originalFoes.get(foe.key)!.hp) return false
      // Poison strikes before the foe acts. An earlier healer could prevent the kill.
      return foe.hp > (foe.effects.poison?.amount ?? 0)
        || preceding.slice(0, index).some(ally => ally.hp > 0 && currentIntent(ally).kind === 'heal')
    })
    const certainWin = outcome === 'win' && !possibleIntentChange
    const candidate = { actions: finish, outcome, certainWin, hp: resolved.hp,
      foes: foes.map(({ key, hp, block }) => ({ key, hp, block })), unknownDraws: node.drawn, score }
    if (!best || compare(candidate, best) > 0) best = candidate
    if (explain) {
      // Keep at most one plan per first action, so the alternatives represent real choices.
      const first = JSON.stringify(finish[0])
      const index = alternatives.findIndex(other => JSON.stringify(other.actions[0]) === first)
      if (index === -1) alternatives.push(candidate)
      else if (compare(candidate, alternatives[index]) > 0) alternatives[index] = candidate
    }
  }

  function add(node: Node) {
    const key = stateKey(node, cards)
    if (visited.has(key)) return
    if (queue.length >= maxStates) {
      limited = true
      return
    }
    visited.add(key)
    queue.push(node)
  }

  for (const node of queue) {
    const living = node.combat.foes.filter(foe => foe.hp > 0)
    consider(node, living.length > 0)
    if (!living.length || limited) continue
    const prepared = focus(node.combat)
    if (prepared) add({ ...node, combat: prepared, actions: [...node.actions, { type: 'focus' }] })
    const seenCards = new Set<string>()
    for (const instance of node.combat.hand) {
      const card = cards.get(instance.cardId)!
      const duplicate = JSON.stringify([card.id, card.uses ? instance.used : 0])
      if (seenCards.has(duplicate) || card.cost > node.combat.energy || !hasUses(card, instance.used)) continue
      seenCards.add(duplicate)
      const single = (card.effect === 'attack' || card.effect === 'status') && card.target !== 'all' && card.target !== 'self'
      for (const target of single ? living.map(foe => foe.key) : [node.combat.target]) {
        const aimed = target === node.combat.target ? node.combat : { ...node.combat, target }
        const played = resolveCard(cardList, { hp: node.hp, maxHp: view.maxHp, rng: 0 }, aimed, instance.key, view.stats, noDraw)!
        const available = visible.drawCount + visible.discardCount + node.combat.discard.filter(card =>
          hasUses(cards.get(card.cardId)!, card.used)).length - node.drawn
        const draws = card.effect === 'draw' ? Math.min(card.amount, Math.max(0, available)) : 0
        const drawValue = draws * (played.combat.energy > 0 ? 1.25 : freeCards ? .4 : 0)
        const actions: TurnAction[] = [...node.actions]
        if (target !== node.combat.target) actions.push({ type: 'target', key: target })
        actions.push({ type: 'play', key: instance.key })
        add({
          hp: played.hp, combat: played.combat, actions,
          drawn: node.drawn + draws, drawValue: Math.min(4, node.drawValue + drawValue),
          limitedUses: node.limitedUses + (card.uses === undefined ? 0 : 1),
        })
      }
    }
  }
  const chosen = best!
  const reason = {
    win: 'Plan kończy walkę przy jawnej prognozie.',
    survive: 'Plan przeżywa fazę wrogów i ma najwyższą ocenę dalszego stanu.',
    uncertain: 'Jawne zagrania prowadzą do porażki, dobranie może ujawnić inną opcję.',
    defeat: 'W przeszukanych sekwencjach brak przeżycia przy jawnych zamiarach.',
  }[chosen.outcome]
  return { action: chosen.actions[0], chosen, alternatives: alternatives.filter(candidate => candidate !== chosen)
    .sort((a, b) => compare(b, a)).slice(0, 3), states: queue.length, limited, reason }
}
