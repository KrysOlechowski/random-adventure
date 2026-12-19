import { scaleIntentAttack } from './effects.ts'
import { note } from './log.ts'
import type { Adventure, Enemy, Game, Room } from './types.ts'

export function pressureView(adventure: Adventure, game: Game) {
  const rules = adventure.expedition?.pressure
  if (!rules) return null
  const value = game.world?.pressure ?? 0
  return { ...rules, value, current: rules.tiers.filter(tier => value >= tier.at).at(-1), next: rules.tiers.find(tier => value < tier.at) }
}

export function changePressure(adventure: Adventure, game: Game, delta: number, reason: string): Game {
  const before = pressureView(adventure, game)
  if (!before || !game.world || !delta) return game
  const pressure = Math.max(0, before.value + delta)
  if (pressure === before.value) return game
  const changed = { ...game, world: { ...game.world, pressure } }
  const current = pressureView(adventure, changed)?.current
  const impact = current !== before.current ? current?.detail ?? before.recovery ?? 'Odpływy znów są drożne.' : undefined
  return note(changed, [`${before.name} ${delta > 0 ? '+' : '−'}${Math.abs(pressure - before.value)} · ${reason}`, impact].filter(Boolean).join(' · '))
}

export function availableRest(adventure: Adventure, game: Game, room: Room) {
  return room.heal === undefined ? undefined : Math.max(1, room.heal - (pressureView(adventure, game)?.current?.restPenalty ?? 0))
}

export function threatAt(adventure: { rules: Pick<Adventure['rules'], 'threat'> }, threat: number) {
  const rules = adventure.rules.threat
  return {
    hpPercent: rules ? Math.min(rules.hpMaxPercent, Math.floor(threat / rules.hpEvery) * rules.hpStepPercent) : 0,
    attack: rules ? Math.min(rules.attackMax, Math.floor(threat / rules.attackEvery)) : 0,
  }
}

export function scaleEnemy(enemy: Enemy, threat: ReturnType<typeof threatAt>): Enemy {
  function health(base: number) {
    return Math.round(base * (100 + threat.hpPercent) / 100)
  }
  return {
    ...enemy,
    hp: health(enemy.hp),
    intents: enemy.intents.map(intent => scaleIntentAttack(intent, amount => Math.max(0, amount + threat.attack))),
    phase: enemy.phase && { atHp: health(enemy.phase.atHp), intents: enemy.phase.intents.map(intent =>
      scaleIntentAttack(intent, amount => Math.max(0, amount + threat.attack))) },
  }
}
