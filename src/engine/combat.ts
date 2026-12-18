import { ageStatuses, applyStatus, attackValue } from './effects.ts'
import { shuffle } from './random.ts'
import { equipmentStats } from './rewards.ts'
import { scaleEnemy, threatAt } from './threat.ts'
import type { Adventure, Card, Combat, Enemy, Fighter, Game, Room } from './types.ts'

export const focusCost = 1

export function currentIntent(foe: Fighter) {
  return (foe.secondPhase ? foe.enemy.phase!.intents : foe.enemy.intents)[foe.intentIndex]
}

export function weakThreat(combat: Combat) {
  return combat.foes.some(foe => {
    if (foe.hp <= (foe.effects.poison?.amount ?? 0)) return false
    const intent = currentIntent(foe)
    return intent.kind === 'status' && intent.status === 'weak' && intent.target === 'hero'
  })
}

export function focus(combat: Combat): Combat | null {
  const incomingWeak = weakThreat(combat)
  if (combat.focus || combat.energy < focusCost || (!combat.effects.weak && !incomingWeak)) return null
  const effects = { ...combat.effects }
  delete effects.weak
  return { ...combat, effects, energy: combat.energy - focusCost, focus: incomingWeak ? 'prepared' : 'spent' }
}

export function cardHits(card: Card, combat: Combat, bonus: number) {
  return combat.foes.flatMap(foe => {
    if (!foe.hp || (card.target !== 'all' && foe.key !== combat.target)) return []
    const amount = attackValue(card.amount * (card.hits ?? 1) + bonus, combat.effects, foe.effects)
    return [{ foe, amount }]
  })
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

function drawCards(cards: readonly Card[], combat: Combat, rng: number, count: number) {
  const hand = [...combat.hand]
  let { draw, discard } = combat
  while (count > 0) {
    if (draw.length === 0) {
      const available = discard.filter(instance => {
        const card = cards.find(card => card.id === instance.cardId)!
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
  modifiers: { enemyAttack: number; startBlock: number; bossHp: number }) {
  const ids = room.enemies ?? (room.enemy ? [room.enemy] : [])
  const foes = ids.map((id, key) => {
    const base = adventure.enemies.find(enemy => enemy.id === id)!
    const threat = threatAt(adventure, game.visited.length - 1)
    if (room.kind === 'battle' && (adventure.rules.threat || modifiers.enemyAttack)) {
      return makeFighter(scaleEnemy(base, { ...threat, attack: threat.attack + modifiers.enemyAttack }), key)
    }
    if (!modifiers.bossHp) return makeFighter(base, key)
    const hp = Math.max(1, base.hp - modifiers.bossHp)
    const phase = base.phase && { ...base.phase, atHp: Math.min(base.phase.atHp, Math.max(1, hp - 1)) }
    return makeFighter({ ...base, hp, phase }, key)
  })
  const shuffled = shuffle(game.deck.map((cardId, key) => ({ cardId, key, used: 0 })), game.rng)
  const initial: Combat = {
    foes, target: 0, gold: foes.reduce((total, foe) => total + foe.enemy.gold, 0), effects: {}, counter: 0,
    turn: 1, energy: adventure.rules.energy, block: modifiers.startBlock, draw: shuffled.items, discard: [], hand: [],
  }
  return drawCards(adventure.cards, initial, shuffled.seed, adventure.rules.openingDraw ?? adventure.rules.draw)
}

function nextTarget(combat: Combat): Combat {
  if (combat.foes.some(foe => foe.key === combat.target && foe.hp > 0)) return combat
  return { ...combat, target: combat.foes.find(foe => foe.hp > 0)?.key ?? -1 }
}

export function playCard(adventure: Adventure, game: Game, combat: Combat, key: number) {
  return resolveCard(adventure.cards, game, combat, key, equipmentStats(adventure, game.equipment))
}

export function resolveCard(cards: readonly Card[], hero: Pick<Game, 'hp' | 'maxHp' | 'rng'>, combat: Combat,
  key: number, stats: { attack: number; defense: number }, draw: typeof drawCards = drawCards) {
  const instance = combat.hand.find(card => card.key === key)
  if (!instance) return null
  const card = cards.find(card => card.id === instance.cardId)!
  if (card.cost > combat.energy || !hasUses(card, instance.used)) return null

  let result = { ...combat, energy: combat.energy - card.cost, hand: combat.hand.filter(card => card.key !== key) }
  let { hp, rng } = hero
  const affected = (foe: Fighter) => foe.hp > 0 && (card.target === 'all' || foe.key === combat.target)
  let message: string
  switch (card.effect) {
    case 'attack': {
      let damage = 0
      const hits = new Map(cardHits(card, combat, stats.attack).map(({ foe, amount }) => [foe.key, amount]))
      result.foes = combat.foes.map(foe => {
        const hit = hits.get(foe.key)
        if (hit === undefined) return foe
        const wounded = takeDamage(foe, hit, card.piercing)
        damage += foe.hp - wounded.hp
        return wounded
      })
      message = `Zadajesz ${damage} obrażeń.`
      if (card.guard) {
        result.block += card.guard + stats.defense
        message += ` Zyskujesz ${card.guard + stats.defense} obrony.`
      }
      if (result.foes.some((foe, index) => foe.secondPhase && !combat.foes[index].secondPhase)) message += ' Wróg zmienia zamiar!'
      break
    }
    case 'block':
      result.block += card.amount + stats.defense
      message = `Zyskujesz ${card.amount + stats.defense} obrony.`
      if (card.riposte) {
        result.counter += card.riposte
        message += ` Kontratak za ${card.riposte}.`
      }
      break
    case 'heal':
      hp = Math.min(hero.maxHp, hp + card.amount)
      message = `Odzyskujesz ${hp - hero.hp} PŻ.`
      break
    case 'draw': {
      const drawn = draw(cards, result, rng, card.amount)
      result = drawn.combat
      rng = drawn.rng
      message = `Dobierasz ${result.hand.length - combat.hand.length + 1} kart.`
      break
    }
    case 'energy':
      result.energy += card.amount
      message = `Zyskujesz ${card.amount} energii.`
      break
    case 'status':
      if (card.target === 'self') {
        result.effects = applyStatus(result.effects, card.status!, card.amount, card.duration!)
      } else {
        result.foes = combat.foes.map(foe => affected(foe) ? { ...foe, effects: applyStatus(foe.effects, card.status!, card.amount, card.duration!) } : foe)
      }
      message = card.name
      break
    case 'counter':
      result.counter += card.amount
      message = `Kontratak: ${result.counter} obrażeń.`
      break
  }
  result.discard = [...result.discard, { ...instance, used: instance.used + 1 }]
  return { combat: nextTarget(result), hp, rng, message }
}

export function resolveEnemyPhase(adventure: { enemies: readonly Enemy[]; rules: { energy: number } }, hp: number, combat: Combat) {
  let block = combat.block
  let effects = combat.effects
  let focus = combat.focus
  let resistedWeak = false
  const foes = combat.foes.filter(foe => foe.hp > 0).map(foe => ({ ...foe }))
  const initial = [...foes]
  let nextKey = Math.max(...combat.foes.map(foe => foe.key)) + 1
  let damage = 0
  let enemyBlock = 0
  for (const [index, original] of initial.entries()) {
    let foe = foes[index]
    const poison = foe.effects.poison?.amount ?? 0
    if (poison) foe = takeDamage(foe, poison, true)
    foe = { ...foe, block: 0, effects: ageStatuses(foe.effects, true) }
    foes[index] = foe
    if (!foe.hp) continue

    // An announced intent remains in force when poison alone triggers a phase change.
    const intent = currentIntent(original)
    switch (intent.kind) {
      case 'attack': {
        const attack = attackValue(intent.amount, foe.effects, effects)
        const dealt = Math.min(hp, Math.max(0, attack - block))
        damage += dealt
        hp -= dealt
        block = Math.max(0, block - attack)
        if (combat.counter) foe = takeDamage(foe, combat.counter)
        break
      }
      case 'block':
        foe.block = intent.amount
        enemyBlock += intent.amount
        break
      case 'heal': {
        const injured = foes.filter(ally => ally.hp > 0)
          .sort((a, b) => (b.enemy.hp - b.hp) - (a.enemy.hp - a.hp))[0]
        if (injured.key === foe.key) foe.hp = Math.min(foe.enemy.hp, foe.hp + intent.amount)
        else injured.hp = Math.min(injured.enemy.hp, injured.hp + intent.amount)
        break
      }
      case 'status':
        if (intent.target === 'hero') {
          if (focus === 'prepared' && intent.status === 'weak') {
            focus = 'spent'
            resistedWeak = true
          } else effects = applyStatus(effects, intent.status, intent.amount, intent.duration)
        } else foe.effects = applyStatus(foe.effects, intent.status, intent.amount, intent.duration)
        break
      case 'summon':
        if (!foe.summoned && foes.filter(ally => ally.hp > 0).length < 3) {
          const enemy = adventure.enemies.find(enemy => enemy.id === intent.enemy)!
          foes.push(makeFighter(enemy, nextKey++))
          foe.summoned = true
        }
        break
    }
    const intents = foe.secondPhase ? foe.enemy.phase!.intents : foe.enemy.intents
    foes[index] = {
      ...foe, effects: ageStatuses(foe.effects, false, original.effects),
      intentIndex: foe.secondPhase === original.secondPhase ? (foe.intentIndex + 1) % intents.length : 0,
    }
    if (hp === 0) break
  }

  const living = foes.filter(foe => foe.hp > 0)
  const poison = living.length ? Math.min(hp, effects.poison?.amount ?? 0) : 0
  hp -= poison
  const message = [
    resistedWeak && 'Skupienie powstrzymuje Osłabienie.',
    (damage > 0 || poison > 0) && `Otrzymujesz ${damage + poison} obrażeń.`,
    enemyBlock > 0 && `Wróg zyskuje ${enemyBlock} obrony.`,
  ].filter(Boolean).join(' ') || 'Wrogowie nie zadali obrażeń.'
  const nextTurn = nextTarget({
    ...combat, foes: living, effects: ageStatuses(ageStatuses(effects, false, combat.effects), true), counter: 0, block: 0,
    ...(focus && { focus: 'spent' as const }),
    turn: combat.turn + 1, energy: adventure.rules.energy, hand: [], discard: [...combat.discard, ...combat.hand],
  })
  return { combat: nextTurn, hp, message }
}

export function endCombatTurn(adventure: Adventure, game: Game, combat: Combat) {
  const resolved = resolveEnemyPhase(adventure, game.hp, combat)
  const drawn = resolved.hp && resolved.combat.foes.length
    ? drawCards(adventure.cards, resolved.combat, game.rng, adventure.rules.draw)
    : { combat: resolved.combat, rng: game.rng }
  return { ...drawn, hp: resolved.hp, message: resolved.message }
}
