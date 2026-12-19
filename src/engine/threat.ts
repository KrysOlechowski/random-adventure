import { scaleIntentAttack } from './effects.ts'
import type { Adventure, Enemy } from './types.ts'

export function threatAt(adventure: { rules: Pick<Adventure['rules'], 'threat'> }, discoveries: number) {
  const rules = adventure.rules.threat
  return {
    hpPercent: rules ? Math.min(rules.hpMaxPercent, Math.floor(discoveries / rules.hpEvery) * rules.hpStepPercent) : 0,
    attack: rules ? Math.min(rules.attackMax, Math.floor(discoveries / rules.attackEvery)) : 0,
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
