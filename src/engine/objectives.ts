import type { BattleObjective, Combat, Fighter, Intent, ObjectiveState } from './types.ts'

export function startObjective(goal: BattleObjective): ObjectiveState {
  return { goal, status: 'active', ...(goal.kind === 'protect' && { hp: goal.hp }) }
}

export function hurtObjective(combat: Combat, amount: number) {
  const objective = combat.objective
  if (objective?.status !== 'active' || objective.goal.kind !== 'protect') return 0
  const damage = Math.min(objective.hp!, amount)
  const hp = objective.hp! - damage
  combat.objective = { ...objective, hp, status: hp > 0 ? 'active' : 'failure' }
  return damage
}

export function performSpecial(combat: Combat, foe: Fighter, intent: Intent) {
  const objective = combat.objective
  if (objective?.status !== 'active' || objective.goal.kind !== 'prevent') return
  if (objective.goal.enemy === foe.enemy.id && objective.goal.special === intent.special) {
    combat.objective = { ...objective, status: 'failure' }
  }
}

export function resolveObjective(combat: Combat, heroHp: number, afterEnemyPhase = false): ObjectiveState | undefined {
  const objective = combat.objective
  if (objective?.status !== 'active') return objective
  const { goal } = objective
  const living = combat.foes.filter(foe => foe.hp > 0)
  const deadline = afterEnemyPhase && combat.turn >= goal.turns
  if (!heroHp || goal.kind === 'defeat' && deadline && living.some(foe => foe.enemy.id === goal.enemy)) {
    return { ...objective, status: 'failure' }
  }
  if (!living.length || goal.kind !== 'protect' && !living.some(foe => foe.enemy.id === goal.enemy)
      || goal.kind !== 'defeat' && deadline) {
    return { ...objective, status: 'success' }
  }
  return objective
}
