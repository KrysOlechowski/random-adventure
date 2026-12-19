import { ageStatuses, applyStatus, attackValue, cardSteps, enemyLevel, intentSteps, negativeStatuses, statusLabels } from './effects.ts'
import { next as randomNext, shuffle } from './random.ts'
import { equipmentStats } from './rewards.ts'
import { scaleEnemy, threatAt } from './threat.ts'
import { hurtObjective, performSpecial, resolveObjective, startObjective } from './objectives.ts'
import { ownedCards } from './upgrades.ts'
import type { Adventure, Card, CardInstance, Combat, CombatStep, ControlStep, Enemy, Fighter, Intent, Game, Room, Status } from './types.ts'

export const focusCost = 1
export const controlNames = { interrupt: 'Przerwanie', stun: 'Ogłuszenie', redirect: 'Przekierowanie' } as const

const intentKey = (foe: Fighter) => `${Number(foe.secondPhase)}:${foe.intentIndex}`

export function currentIntent(foe: Fighter): Intent {
  const intent = (foe.secondPhase ? foe.enemy.phase!.intents : foe.enemy.intents)[foe.intentIndex]
  return intent.uses !== undefined && (foe.intentUses?.[intentKey(foe)] ?? 0) >= intent.uses
    ? { kind: 'attack', amount: intent.fallbackAttack ?? 4 } : intent
}

export function supportedAlly(combat: Pick<Combat, 'foes'>, source: Fighter) {
  return combat.foes.find(foe => foe.hp > 0 && foe.key !== source.key)
}

export function controlChance(combat: Combat, foe: Fighter, step: ControlStep) {
  const intent = currentIntent(foe)
  const level = enemyLevel(foe.enemy)
  if (foe.controlUsed || step.kind === 'stun' && level === 5 || step.kind === 'interrupt' && !intent.special
      || step.kind === 'redirect' && (!supportedAlly(combat, foe)
        || !intentSteps(intent).some(effect => effect.kind === 'attack' && effect.target === 'hero'))) return 0
  return Math.max(0, step.chance - (level - 1) * 10)
}

function protectActive(combat: Combat) {
  return combat.objective?.status === 'active' && combat.objective.goal.kind === 'protect'
}

export function announcedIntent(combat: Combat, foe: Fighter): Intent {
  const intent = currentIntent(foe)
  if (intent.kind !== 'sequence' || protectActive(combat)) return intent
  return { ...intent, effects: intent.effects.map(step => step.target === 'objective' ? { ...step, target: 'hero' } : step) }
}

export function weakThreat(combat: Combat) {
  return combat.foes.some(foe => {
    if (foe.hp <= (foe.effects.poison?.amount ?? 0)) return false
    if (foe.control === 'stun' || foe.control === 'interrupt' && currentIntent(foe).special) return false
    const intent = currentIntent(foe)
    return intentSteps(intent).some(step => step.kind === 'status' && step.status === 'weak' && step.target === 'hero')
  })
}

export function focus(combat: Combat): Combat | null {
  const incomingWeak = weakThreat(combat)
  if (combat.focus || combat.energy < focusCost || (!combat.effects.weak && !incomingWeak)) return null
  const effects = { ...combat.effects }
  delete effects.weak
  return { ...combat, effects, energy: combat.energy - focusCost, focus: incomingWeak ? 'prepared' : 'spent' }
}

function makeFighter(enemy: Enemy, key: number): Fighter {
  return { enemy, key, hp: enemy.hp, block: 0, intentIndex: 0, secondPhase: false, summoned: false, effects: {} }
}

function takeDamage(foe: Fighter, amount: number, ignoreBlock = false): Fighter {
  const hp = Math.max(0, foe.hp - Math.max(0, amount - (ignoreBlock ? 0 : foe.block)))
  const block = ignoreBlock ? foe.block : Math.max(0, foe.block - amount)
  if (hp > 0 && !foe.secondPhase && foe.enemy.phase && hp <= foe.enemy.phase.atHp) {
    return { ...foe, hp, block, secondPhase: true, intentIndex: 0 }
  }
  return { ...foe, hp, block }
}

export function hasUses(card: Card, used: number) {
  return card.uses === undefined || used < card.uses
}

export function cardForInstance(cards: readonly Card[], combat: Combat, instance: CardInstance) {
  return combat.variants?.[instance.key]?.card ?? cards.find(card => card.id === instance.cardId)!
}

function drawCards(cards: readonly Card[], combat: Combat, rng: number, count: number) {
  const hand = [...combat.hand]
  let { draw, discard } = combat
  while (count > 0) {
    if (draw.length === 0) {
      const available = discard.filter(instance => {
        const card = cardForInstance(cards, combat, instance)
        return hasUses(card, instance.used)
      })
      if (!available.length) break
      const shuffled = shuffle(available, rng)
      rng = shuffled.seed
      draw = shuffled.items
      discard = discard.filter(instance => !available.includes(instance))
    }
    hand.push(draw[0])
    draw = draw.slice(1)
    count--
  }
  return { combat: { ...combat, hand, draw, discard }, rng }
}

export function startCombat(adventure: Adventure, game: Game, room: Room,
  modifiers: { enemyAttack: number; startBlock: number; bossHp: number; helper?: string }) {
  const ids = room.enemies ?? (room.enemy ? [room.enemy] : [])
  const threat = threatAt(adventure, game.world?.pressure ?? game.visited.length - 1)
  const foes = (modifiers.helper && ids.length < 3 ? [...ids, modifiers.helper] : ids).map((id, key) => {
    const base = adventure.enemies.find(enemy => enemy.id === id)!
    if (room.kind === 'battle' && (adventure.rules.threat || modifiers.enemyAttack)) {
      return makeFighter(scaleEnemy(base, { ...threat, attack: threat.attack + modifiers.enemyAttack }), key)
    }
    if (!modifiers.bossHp || key !== 0) return makeFighter(base, key)
    const hp = Math.max(1, base.hp - modifiers.bossHp)
    const phase = base.phase && { ...base.phase, atHp: Math.min(base.phase.atHp, Math.max(1, hp - 1)) }
    return makeFighter({ ...base, hp, phase }, key)
  })
  const owned = ownedCards(adventure, game).filter(copy => copy.key !== game.world?.committedCard)
  const variants = Object.fromEntries(owned.filter(copy => copy.upgrades.length)
    .map(({ key, card, upgrades }) => [key, { card, upgrades }]))
  const shuffled = shuffle(owned.map(({ card, key }) => ({ cardId: card.id, key, used: 0 })), game.rng)
  const initial: Combat = {
    foes, target: 0, gold: foes.reduce((total, foe) => total + foe.enemy.gold, 0), effects: {}, counter: 0,
    turn: 1, energy: game.baseEnergy ?? adventure.rules.energy, block: modifiers.startBlock, draw: shuffled.items, discard: [], hand: [],
    ...(room.objective && { objective: startObjective(room.objective) }),
    ...(Object.keys(variants).length && { variants }),
  }
  return drawCards(adventure.cards, initial, shuffled.seed, adventure.rules.openingDraw ?? adventure.rules.draw)
}

function nextTarget(combat: Combat): Combat {
  if (combat.foes.some(foe => foe.key === combat.target && foe.hp > 0)) return combat
  return { ...combat, target: combat.foes.find(foe => foe.hp > 0)?.key ?? -1 }
}

export interface CombatEvent {
  kind: CombatStep['kind'] | 'poison' | 'regeneration' | 'objective' | 'support' | 'redirectHit'
  side: 'hero' | 'enemy'
  amount: number
  status?: Status
  target?: number
  blocked?: number
  value?: number
  turns?: number
  requested?: number
  chance?: number
  redirectTo?: number
}

type Report = (event: CombatEvent) => void
type CombatResult = { combat: Combat; hp: number; rng: number }
type Actor = { side: 'hero' } | { side: 'enemy'; index: number }

const noEquipment = { attack: 0, defense: 0 }
const ongoing = ({ hp, combat }: CombatResult) => hp > 0 && combat.foes.some(foe => foe.hp > 0)

function resolveSteps(result: CombatResult, steps: readonly CombatStep[], actor: Actor, maxHp: number, options: {
  stats?: { attack: number; defense: number }
  draw?: (count: number) => void
  enemies?: readonly Enemy[]
  report?: Report
  messages?: string[]
  roll?: (chance: number) => boolean
  cover?: Map<number, number>
}) {
  const { combat } = result
  const { stats = noEquipment, draw, enemies, report, messages } = options
  const actorIndex = actor.side === 'enemy' ? actor.index : -1
  const targetIndex = combat.foes.findIndex(foe => foe.key === combat.target)
  const statusOf = (index: number) => index < 0 ? combat.effects : combat.foes[index].effects
  const blockOf = (index: number) => index < 0 ? combat.block : combat.foes[index].block
  const alive = (index: number) => index < 0 ? result.hp > 0 : combat.foes[index].hp > 0
  const reportEffect = (kind: CombatEvent['kind'], amount: number, index: number,
    details?: Pick<CombatEvent, 'status' | 'blocked' | 'value' | 'turns' | 'requested'>) =>
    report?.({ kind, side: actor.side, amount, target: combat.foes[index]?.key, ...details })
  const putBlock = (index: number, block: number) => {
    if (index < 0) combat.block = block
    else combat.foes[index] = { ...combat.foes[index], block }
  }
  const putStatus = (index: number, effects: Combat['effects']) => {
    if (index < 0) combat.effects = effects
    else combat.foes[index] = { ...combat.foes[index], effects }
  }
  let attackedHero = false
  let redirect = actorIndex >= 0 && combat.foes[actorIndex].control === 'redirect'

  for (const step of steps) {
    if (!ongoing(result) || !alive(actorIndex)) break
    if (step.kind === 'attack' && step.target === 'objective' && protectActive(combat)) {
      const amount = attackValue(step.amount, statusOf(actorIndex), {}) * (step.hits ?? 1)
      const damage = hurtObjective(combat, amount)
      reportEffect('objective', damage, actorIndex)
      if (damage) messages?.push(`${combat.objective!.goal.name} traci ${damage} wytrzymałości.`)
      continue
    }
    const ally = step.target === 'ally' && supportedAlly(combat, combat.foes[actorIndex])
    const targets = step.target === 'all' ? combat.foes.map((_, index) => index)
      : step.target === 'target' ? (targetIndex < 0 ? [] : [targetIndex])
      : ally ? [combat.foes.indexOf(ally)] : step.target === 'ally' ? []
      : step.target === 'hero' || step.target === 'objective' ? [-1] : step.target === 'injured'
        ? [combat.foes.reduce((best, foe, index, foes) => foe.hp > 0
          && (best < 0 || foe.enemy.hp - foe.hp > foes[best].enemy.hp - foes[best].hp) ? index : best, -1)]
        : [actorIndex]
    for (const index of targets) {
      if (!alive(index)) continue
      switch (step.kind) {
        case 'attack': {
          let damage = 0
          for (let hit = 0; hit < (step.hits ?? 1) && alive(index); hit++) {
            if (index < 0 && redirect && step.target === 'hero') {
              redirect = false
              const ally = supportedAlly(combat, combat.foes[actorIndex])
              if (ally) {
                const amount = Math.min(10, attackValue(step.amount, statusOf(actorIndex), ally.effects))
                const other = combat.foes.indexOf(ally)
                const wounded = takeDamage(ally, amount, step.piercing)
                combat.foes[other] = wounded
                reportEffect('redirectHit', ally.hp - wounded.hp, other, { blocked: ally.block - wounded.block })
                messages?.push(`${ally.enemy.name} przejmuje przekierowane uderzenie.`)
                continue
              }
            }
            const amount = attackValue(step.amount + (hit === 0 ? stats.attack : 0), statusOf(actorIndex), statusOf(index))
            const oldBlock = blockOf(index)
            const oldHp = index < 0 ? result.hp : combat.foes[index].hp
            if (index < 0) {
              result.hp = Math.max(0, result.hp - Math.max(0, amount - (step.piercing ? 0 : oldBlock)))
              if (!step.piercing) putBlock(index, Math.max(0, oldBlock - amount))
            } else combat.foes[index] = takeDamage(combat.foes[index], amount, step.piercing)
            const dealt = oldHp - (index < 0 ? result.hp : combat.foes[index].hp)
            damage += dealt
            attackedHero ||= index < 0
            reportEffect('attack', dealt, index, { blocked: oldBlock - blockOf(index) })
          }
          if (messages && actor.side === 'hero') messages.push(`Zadajesz ${damage} obrażeń.`)
          break
        }
        case 'breakBlock': {
          const removed = Math.min(step.amount, blockOf(index))
          putBlock(index, blockOf(index) - removed)
          reportEffect(step.kind, removed, index)
          messages?.push(index < 0 ? `Tracisz ${removed} obrony.` : `Wróg traci ${removed} obrony.`)
          break
        }
        case 'block': {
          const amount = step.amount + stats.defense
          if (ally) {
            options.cover!.set(ally.key, (options.cover!.get(ally.key) ?? 0) + amount)
            reportEffect('support', amount, index)
            messages?.push(`${ally.enemy.name} otrzymuje ${amount} osłony na następną turę bohatera.`)
            break
          }
          putBlock(index, blockOf(index) + amount)
          reportEffect(step.kind, amount, index)
          messages?.push(index < 0 ? `Zyskujesz ${amount} obrony.` : `Wróg zyskuje ${amount} obrony.`)
          break
        }
        case 'status': {
          if (index < 0 && actor.side === 'enemy' && combat.focus === 'prepared' && step.status === 'weak') {
            combat.focus = 'spent'
            messages?.push('Skupienie powstrzymuje Osłabienie.')
            break
          }
          const previous = statusOf(index)
          const next = applyStatus(previous, step.status, step.amount, step.duration)
          putStatus(index, next)
          const { amount, turns } = next[step.status]!
          reportEffect(ally ? 'support' : step.kind, amount - (previous[step.status]?.amount ?? 0), index, { status: step.status, value: amount, turns })
          messages?.push(`${index < 0 ? 'Bohater' : 'Wróg'} otrzymuje efekt ${statusLabels[step.status]} ${amount} · ${turns} t.`)
          break
        }
        case 'cleanse': {
          let cleared = 0
          const effects = { ...statusOf(index) }
          for (const status of negativeStatuses) {
            if (!effects[status]) continue
            delete effects[status]
            cleared++
          }
          putStatus(index, effects)
          reportEffect(step.kind, cleared, index)
          messages?.push(cleared ? `Oczyszczenie usuwa ${cleared} negatywne efekty.` : 'Brak efektów do oczyszczenia.')
          break
        }
        case 'heal': {
          const foe = combat.foes[index]
          const healed = index < 0 ? Math.min(step.amount, maxHp - result.hp) : Math.min(step.amount, foe.enemy.hp - foe.hp)
          if (index < 0) result.hp += healed
          else combat.foes[index] = { ...foe, hp: foe.hp + healed }
          reportEffect(step.kind, healed, index)
          messages?.push(index < 0 ? `Odzyskujesz ${healed} PŻ.` : `Wróg odzyskuje ${healed} PŻ.`)
          break
        }
        case 'counter':
          combat.counter += step.amount
          messages?.push(`Kontratak za ${step.amount}.`)
          break
        case 'energy':
          combat.energy += step.amount
          reportEffect(step.kind, step.amount, index)
          messages?.push(`Zyskujesz ${step.amount} energii.`)
          break
        case 'draw': {
          const hand = combat.hand.length
          draw?.(step.amount)
          const drawn = combat.hand.length - hand
          reportEffect(step.kind, drawn, index, { requested: step.amount })
          messages?.push(`Dobierasz ${drawn} kart.`)
          break
        }
        case 'interrupt':
        case 'stun':
        case 'redirect': {
          const foe = combat.foes[index]
          const chance = controlChance(combat, foe, step)
          const ally = step.kind === 'redirect' ? supportedAlly(combat, foe) : undefined
          let success = false
          if (chance > 0) {
            if (options.roll) success = options.roll(chance)
            else if (chance === 100) success = true
            else {
              const [roll, rng] = randomNext(result.rng)
              result.rng = rng
              success = roll * 100 < chance
            }
            combat.foes[index] = { ...foe, controlUsed: true, ...(success && { control: step.kind }) }
            messages?.push(`${controlNames[step.kind]} · ${success ? 'powodzenie' : 'niepowodzenie'}.`)
          }
          report?.({ kind: step.kind, side: 'hero', target: foe.key, amount: Number(success), chance, redirectTo: ally?.key })
          break
        }
        case 'summon': {
          const foe = combat.foes[index]
          if (!foe.summoned && combat.foes.filter(ally => ally.hp > 0).length < 3) {
            const enemy = enemies!.find(enemy => enemy.id === step.enemy)!
            combat.foes.push(makeFighter(enemy, Math.max(...combat.foes.map(ally => ally.key)) + 1))
            combat.foes[index] = { ...foe, summoned: true }
            reportEffect(step.kind, 1, index)
          }
          break
        }
      }
    }
  }
  if (attackedHero && combat.counter && result.hp > 0) {
    const foe = combat.foes[actorIndex]
    const wounded = takeDamage(foe, combat.counter)
    combat.foes[actorIndex] = wounded
    report?.({ kind: 'counter', side: 'hero', target: foe.key, amount: foe.hp - wounded.hp,
      blocked: foe.block - wounded.block })
  }
}

export function playCard(adventure: Adventure, game: Game, combat: Combat, key: number, report?: Report) {
  return resolveCard(adventure.cards, game, combat, key, equipmentStats(adventure, game.equipment), drawCards, report, true)
}

export function sacrificeCard(cards: readonly Card[], hero: Pick<Game, 'hp' | 'maxHp' | 'rng'>, combat: Combat,
  key: number, card: Card, stats: { attack: number; defense: number }, draw: typeof drawCards = drawCards, report?: Report,
  log = false, roll?: (chance: number) => boolean) {
  if (combat.sacrificed || !card.sacrifice) return null
  return resolveCard(cards, hero, combat, key, stats, draw, report, log,
    { id: card.id, name: card.name, cost: 0, effect: 'sequence', effects: card.sacrifice }, true, roll)
}

export const noDraw: typeof drawCards = (_cards, combat, rng) => ({ combat, rng })

export function resolveCard(cards: readonly Card[], hero: Pick<Game, 'hp' | 'maxHp' | 'rng'>, combat: Combat,
  key: number, stats: { attack: number; defense: number }, draw: typeof drawCards = drawCards, report?: Report,
  log = false, definition?: Card, sacrifice = false, roll?: (chance: number) => boolean) {
  const instance = combat.hand.find(card => card.key === key)
  if (!instance) return null
  const card = definition ?? cardForInstance(cards, combat, instance)
  if (card.cost > combat.energy || !hasUses(card, instance.used)) return null

  const result: CombatResult = { hp: hero.hp, rng: hero.rng, combat: { ...combat,
    foes: [...combat.foes], energy: combat.energy - card.cost, hand: combat.hand.filter(card => card.key !== key) } }
  const messages = log ? [] as string[] : undefined
  resolveSteps(result, cardSteps(card), { side: 'hero' }, hero.maxHp, {
    stats, report, messages, roll,
    draw(count) {
      const drawn = draw(cards, result.combat, result.rng, count)
      Object.assign(result.combat, drawn.combat)
      result.rng = drawn.rng
    },
  })
  if (sacrifice) {
    result.combat.sacrificed = true
    if (combat.variants?.[key]) {
      const variants = { ...combat.variants }
      delete variants[key]
      result.combat.variants = variants
    }
    messages?.unshift(`Poświęcono: ${card.name}.`)
  } else {
    result.combat.discard = [...result.combat.discard, { ...instance, used: instance.used + 1 }]
  }
  if (result.combat.objective) result.combat.objective = resolveObjective(result.combat, result.hp)
  if (messages && result.combat.foes.some((foe, index) => foe.secondPhase && !combat.foes[index].secondPhase)) {
    messages.push('Wróg zmienia zamiar!')
  }
  return { ...result, combat: nextTarget(result.combat), message: messages?.join(' ') || card.name }
}

export function resolveEnemyPhase(adventure: { enemies: readonly Enemy[]; rules: { energy: number } },
  hp: number, combat: Combat, maxHp = hp, report?: Report, log = false, energy = adventure.rules.energy) {
  const next = { ...combat, foes: combat.foes.filter(foe => foe.hp > 0) }
  const result = { combat: next, hp, rng: 0 }
  const initial = [...next.foes]
  const cover = new Map<number, number>()
  const messages = log ? [] as string[] : undefined
  let damage = 0
  let heroPoison = 0
  let heroRegeneration = 0
  const reportEnemy: Report | undefined = log || report ? event => {
    if (event.side === 'enemy' && event.kind === 'attack' && event.target === undefined) damage += event.amount
    report?.(event)
  } : undefined

  for (const [index, original] of initial.entries()) {
    if (!ongoing(result)) break
    let foe = next.foes[index]
    const poison = foe.effects.poison?.amount ?? 0
    if (poison) {
      const wounded = takeDamage(foe, poison, true)
      report?.({ kind: 'poison', side: 'hero', amount: foe.hp - wounded.hp, target: foe.key })
      foe = wounded
    }
    const regeneration = foe.hp > 0 ? foe.effects.regeneration?.amount : 0
    if (regeneration) {
      const healed = Math.min(regeneration, foe.enemy.hp - foe.hp)
      foe = { ...foe, hp: foe.hp + healed }
      report?.({ kind: 'regeneration', side: 'enemy', amount: healed, target: foe.key })
      if (healed) messages?.push(`Regeneracja przywraca wrogowi ${healed} PŻ.`)
    }
    next.foes[index] = { ...foe, block: 0, effects: ageStatuses(foe.effects, true) }
    if (!foe.hp) continue

    // An announced intent remains in force when poison alone triggers a phase change.
    const intent = announcedIntent(next, original)
    const skipped = original.control === 'stun' || original.control === 'interrupt' && !!intent.special
    if (skipped) messages?.push(`${original.enemy.name} traci akcję.`)
    else {
      performSpecial(next, original, intent)
      resolveSteps(result, intentSteps(intent), { side: 'enemy', index }, maxHp, {
        enemies: adventure.enemies, report: reportEnemy, messages, cover,
      })
    }
    foe = next.foes[index]
    if (foe.control) {
      const { control: _used, ...remaining } = foe
      foe = remaining
    }
    if (intent.uses !== undefined && !skipped) {
      const key = intentKey(original)
      foe = { ...foe, intentUses: { ...foe.intentUses, [key]: (foe.intentUses?.[key] ?? 0) + 1 } }
    }
    const intents = foe.secondPhase ? foe.enemy.phase!.intents : foe.enemy.intents
    next.foes[index] = {
      ...foe, effects: ageStatuses(foe.effects, false, original.effects),
      intentIndex: foe.secondPhase === original.secondPhase ? (foe.intentIndex + 1) % intents.length : 0,
    }
  }

  const living = next.foes.filter(foe => foe.hp > 0).map(foe => cover.has(foe.key)
    ? { ...foe, block: foe.block + cover.get(foe.key)! } : foe)
  if (result.hp > 0 && living.length) {
    if (next.effects.poison) {
      heroPoison = Math.min(result.hp, next.effects.poison.amount)
      result.hp -= heroPoison
      report?.({ kind: 'poison', side: 'enemy', amount: heroPoison })
    }
    if (result.hp > 0 && next.effects.regeneration) {
      heroRegeneration = Math.min(maxHp - result.hp, next.effects.regeneration.amount)
      result.hp += heroRegeneration
      report?.({ kind: 'regeneration', side: 'hero', amount: heroRegeneration })
    }
  }
  if (damage || heroPoison) messages?.push(`Otrzymujesz ${damage + heroPoison} obrażeń.`)
  if (heroRegeneration) messages?.push(`Regeneracja: +${heroRegeneration} PŻ.`)
  if (next.objective) next.objective = resolveObjective(next, result.hp, true)
  const nextTurn = nextTarget({
    ...next, foes: living, effects: ageStatuses(ageStatuses(next.effects, false, combat.effects), true), counter: 0, block: 0,
    ...(next.focus && { focus: 'spent' as const }),
    turn: combat.turn + 1, energy, hand: [], discard: [...next.discard, ...next.hand],
  })
  return { combat: nextTurn, hp: result.hp, message: messages?.join(' ') || 'Wrogowie nie zadali obrażeń.' }
}

export function endCombatTurn(adventure: Adventure, game: Game, combat: Combat, report?: Report) {
  const resolved = resolveEnemyPhase(adventure, game.hp, combat, game.maxHp, report, true, game.baseEnergy)
  const drawn = resolved.hp && resolved.combat.foes.length
    ? drawCards(adventure.cards, resolved.combat, game.rng, adventure.rules.draw)
    : { combat: resolved.combat, rng: game.rng }
  return { ...drawn, hp: resolved.hp, message: resolved.message }
}
