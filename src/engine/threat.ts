import type { Adventure, Enemy, Intent } from './types.ts'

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
  function scaleIntent(intent: Intent) {
    return intent.kind === 'attack' ? { ...intent, amount: Math.max(0, intent.amount + threat.attack) } : intent
  }
  return {
    ...enemy,
    hp: health(enemy.hp),
    intents: enemy.intents.map(scaleIntent),
    phase: enemy.phase && { atHp: health(enemy.phase.atHp), intents: enemy.phase.intents.map(scaleIntent) },
  }
}
