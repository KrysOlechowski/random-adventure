import { currentIntent, focus, hasUses, noDraw, resolveCard, resolveEnemyPhase, sacrificeCard } from '../engine/combat.ts'
import { aimsAtEnemy, cardSteps, intentSteps } from '../engine/effects.ts'
import { resolveObjective } from '../engine/objectives.ts'
import type { Action, Card, Combat, Enemy, Fighter, Statuses } from '../engine/types.ts'
import type { ChoiceContext } from './types.ts'

type View = ChoiceContext['view']
type TurnAction = Extract<Action, { type: 'play' | 'sacrifice' | 'target' | 'focus' | 'endTurn' }>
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
  risk?: { target: number; chance: number }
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

export function estimateCombat(visible: NonNullable<View['combat']>): { combat: Combat; reinforcement: Enemy } {
  const reinforcement: Enemy = { id: 'unknown-ally', name: 'Nieznany pomocnik', art: '', gold: 0,
    hp: Math.max(1, Math.round(visible.foes.reduce((sum, foe) => sum + foe.maxHp, 0) / visible.foes.length / 2)),
    intents: [{ kind: 'block', amount: 0 }] }
  const foes: Fighter[] = visible.foes.map(foe => {
    const announced = foe.baseIntent
    const intent = announced.kind === 'summon' ? { ...announced, enemy: reinforcement.id }
      : announced.kind === 'sequence' ? { ...announced, effects: announced.effects.map(step =>
        step.kind === 'summon' ? { ...step, enemy: reinforcement.id } : step) } : announced
    return {
      key: foe.key, hp: foe.hp, block: foe.block, effects: foe.effects, intentIndex: 0, secondPhase: foe.secondPhase,
      control: foe.control, controlUsed: foe.controlUsed, summoned: !foe.canSummon && visible.foes.length < 3,
      enemy: { id: foe.enemyId, name: foe.name, hp: foe.maxHp, art: foe.art, gold: 0, intents: [intent], level: foe.level,
        // Only the announced intent is available, even after a hypothetical phase crossing.
        ...(foe.secondPhase && { phase: { atHp: 0, intents: [intent] } }) },
    }
  })
  return { reinforcement, combat: {
    foes, objective: visible.objective, target: visible.target, gold: 0, effects: visible.effects, counter: visible.counter, focus: visible.focus.state,
    turn: visible.turn, energy: visible.energy, block: visible.block,
    hand: visible.hand.map(card => ({ cardId: card.id, key: card.key, used: card.used })), draw: [], discard: [],
  } }
}

export function statusValue(effects: Statuses, hp: number, maxHp: number) {
  const duration = (effect?: NonNullable<Statuses[keyof Statuses]>) => Math.min(effect?.turns ?? 0, 2)
  return Math.min(hp, (effects.poison?.amount ?? 0) * Math.min(effects.poison?.turns ?? 0, 2)) * .7
    + (effects.weak?.amount ?? 0) * duration(effects.weak) * .85
    + (effects.exposed?.amount ?? 0) * duration(effects.exposed) * .65
    - (effects.might?.amount ?? 0) * duration(effects.might) * .7
    - Math.min(maxHp - hp + 1, (effects.regeneration?.amount ?? 0) * duration(effects.regeneration)) * .82
}

function compare(a: Candidate, b: Candidate) {
  const victoryHealth = a.certainWin && b.certainWin ? a.hp - b.hp : 0
  return rank[a.outcome] - rank[b.outcome] || Number(a.certainWin) - Number(b.certainWin)
    || victoryHealth || a.score - b.score || b.actions.length - a.actions.length
}

function stateKey(node: Node, signatures: ReadonlyMap<number, string>, cards: ReadonlyMap<number, Card>) {
  const { combat, hp, drawn, drawValue } = node
  const effects = (value: Statuses) => Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
  const hand = combat.hand.map(({ key, used }) => JSON.stringify([signatures.get(key), cards.get(key)?.uses ? used : 0])).sort()
  return JSON.stringify([hp, combat.energy, combat.block, combat.counter, combat.focus, combat.sacrificed, combat.target, effects(combat.effects),
    combat.foes.map(foe => [foe.key, foe.hp, foe.block, effects(foe.effects), foe.control, foe.controlUsed]),
    hand, drawn, drawValue, node.limitedUses, node.risk, combat.objective?.status,
  ])
}

export function planTurn(view: View, deck: readonly Card[], quietTurns = 0, explain = false, maxStates = stateLimit): TurnPlan {
  const visible = view.combat!
  const { combat, reinforcement } = estimateCombat(visible)
  const cardList = visible.hand
  const cards = new Map(cardList.map(card => [card.key, card]))
  const signatures = new Map(cardList.map(card => [card.key, JSON.stringify([card.id, card.upgrades])]))
  const targeted = new Set(cardList.filter(aimsAtEnemy).map(card => card.key))
  const drawCounts = new Map(cardList.map(card => [card.key, cardSteps(card).reduce((sum, step) =>
    sum + (step.kind === 'draw' ? step.amount : 0), 0)]))
  const queue: Node[] = [{ hp: view.hp, combat, actions: [], drawn: 0, drawValue: 0, limitedUses: 0 }]
  const visited = new Set([stateKey(queue[0], signatures, cards)])
  const forecast = { enemies: [reinforcement], rules: { energy: 0 } }
  const originalFoes = new Map(visible.foes.map(foe => [foe.key, foe]))
  const freeCards = deck.some(card => card.cost === 0)
  const alternatives: Candidate[] = []
  let best: Candidate | undefined
  let limited = false

  function consider(node: Node, endTurn: boolean) {
    const resolved = endTurn ? resolveEnemyPhase(forecast, node.hp, node.combat, view.maxHp) : node
    const foes = resolved.combat.foes.filter(foe => foe.hp > 0)
    const failure = endTurn && node.risk ? resolveEnemyPhase(forecast, node.hp, { ...node.combat,
      foes: node.combat.foes.map(foe => foe.key === node.risk!.target ? { ...foe, control: undefined } : foe),
    }, view.maxHp) : resolved
    const chance = (node.risk?.chance ?? 100) / 100
    const outcome: Outcome = !resolved.hp || !failure.hp
      ? (node.drawValue > 0 || resolved.hp > 0 || failure.hp > 0 ? 'uncertain' : 'defeat')
      : foes.length || failure.combat.foes.some(foe => foe.hp > 0) ? 'survive' : 'win'
    const finish = endTurn ? [...node.actions, { type: 'endTurn' } as const] : node.actions
    const sacrifices = node.combat.sacrificed && !combat.sacrificed ? view.room.kind === 'boss' ? 2 : 16 : 0
    function value(state: Pick<Node, 'hp' | 'combat'>) {
      const missing = view.maxHp - state.hp
      const danger = state.hp * 1.15 - missing * missing / Math.max(1, view.maxHp) * .5
      const living = state.combat.foes.filter(foe => foe.hp > 0)
      const opposition = living.reduce((sum, foe) => sum + foe.hp + 6 + foe.block * .3
        - statusValue(foe.effects, foe.hp, foe.enemy.hp), 0)
      const ongoing = living.length ? node.drawValue - statusValue(state.combat.effects, state.hp, view.maxHp)
        - node.limitedUses * .28 : 0
      const objective = resolveObjective(state.combat, state.hp)
      const reward = !state.hp || visible.objective?.status !== 'active' || !objective ? 0
        : objective.goal.gold * (objective.status === 'success' ? .8 : objective.status === 'failure' ? 0
          : objective.goal.kind === 'protect' ? .45 * objective.hp! / objective.goal.hp : .35)
      return danger - opposition * (1 + Math.min(quietTurns, 6) * .15) + ongoing + reward
    }
    const score = (resolved === failure ? value(resolved) : value(resolved) * chance + value(failure) * (1 - chance))
      - sacrifices - finish.length * .12
    const possibleIntentChange = endTurn && outcome === 'win' && node.combat.foes.some((foe, index, preceding) => {
      if (foe.secondPhase || foe.hp <= 0 || foe.hp >= (originalFoes.get(foe.key)?.hp ?? foe.hp)) return false
      // Poison strikes before the foe acts. An earlier healer could prevent the kill.
      return foe.hp > (foe.effects.poison?.amount ?? 0)
        || preceding.slice(0, index).some(ally => ally.hp > 0 && intentSteps(currentIntent(ally))
          .some(step => step.kind === 'heal' && step.target === 'injured'))
    })
    const certainWin = outcome === 'win' && !possibleIntentChange
    const candidate = { actions: finish, outcome, certainWin, hp: resolved.hp * chance + failure.hp * (1 - chance),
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
    const key = stateKey(node, signatures, cards)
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
      const card = cards.get(instance.key)!
      for (const sacrifice of card.canSacrifice && !node.combat.sacrificed ? [false, true] : [false]) {
        const duplicate = JSON.stringify([signatures.get(card.key), card.uses ? instance.used : 0, sacrifice])
        const steps = sacrifice ? card.sacrifice! : cardSteps(card)
        if (seenCards.has(duplicate) || !sacrifice && (card.cost > node.combat.energy || !hasUses(card, instance.used))) continue
        seenCards.add(duplicate)
        const single = sacrifice ? steps.some(step => step.target === 'target') : targeted.has(card.key)
        for (const target of single ? living.map(foe => foe.key) : [node.combat.target]) {
          const aimed = target === node.combat.target ? node.combat : { ...node.combat, target }
          const hero = { hp: node.hp, maxHp: view.maxHp, rng: 0 }
          let risk = node.risk
          let additionalRisk = false
          const track = steps.some(step => 'chance' in step) ? (event: import('../engine/combat.ts').CombatEvent) => {
            if (event.chance && event.chance < 100) {
              additionalRisk = !!risk
              risk = { target: event.target!, chance: event.chance }
            }
          } : undefined
          const played = sacrifice ? sacrificeCard(cardList, hero, aimed, instance.key, card, view.stats, noDraw)!
            : resolveCard(cardList, hero, aimed, instance.key, view.stats, noDraw, track, false, card, false, () => true)!
          if (additionalRisk) continue
          const available = visible.drawCount + visible.drawableDiscard + node.combat.discard.filter(card =>
            hasUses(cards.get(card.key)!, card.used)).length - node.drawn
          const requested = sacrifice ? steps.reduce((sum, step) => sum + (step.kind === 'draw' ? step.amount : 0), 0)
            : drawCounts.get(card.key)!
          const draws = Math.min(requested, Math.max(0, available))
          const drawValue = draws * (played.combat.energy > 0 ? 1.25 : freeCards ? .4 : 0)
          const actions: TurnAction[] = [...node.actions]
          if (target !== node.combat.target) actions.push({ type: 'target', key: target })
          actions.push({ type: sacrifice ? 'sacrifice' : 'play', key: instance.key })
          add({
            hp: played.hp, combat: played.combat, actions, risk,
            drawn: node.drawn + draws, drawValue: Math.min(4, node.drawValue + drawValue),
            limitedUses: node.limitedUses + (card.uses === undefined ? 0 : 1),
          })
        }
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
