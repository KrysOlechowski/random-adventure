import { strategies, type CardUse, type Fight, type Healing, type Run } from './types.ts'

export const round = (value: number) => Number(value.toFixed(4))
const mean = (values: number[]) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0
const share = (count: number, total: number) => total ? round(count / total) : 0

function counts(values: string[]) {
  const result: Record<string, number> = {}
  for (const value of values) result[value] = (result[value] ?? 0) + 1
  return result
}

export function fightStats(fights: Fight[]) {
  return { fights: fights.length, winRate: share(fights.filter(fight => fight.won).length, fights.length),
    averageHpLost: mean(fights.map(fight => fight.hpLost)), averageHpHealed: mean(fights.map(fight => fight.hpHealed)),
    averageTurns: mean(fights.map(fight => fight.turns)) }
}

function wilson95(wins: number, runs: number): [number, number] {
  if (!runs) return [0, 0]
  const z = 1.96
  const p = wins / runs
  const adjusted = (p + z * z / (2 * runs)) / (1 + z * z / runs)
  const margin = z * Math.sqrt(p * (1 - p) / runs + z * z / (4 * runs * runs)) / (1 + z * z / runs)
  return [round(Math.max(0, adjusted - margin)), round(Math.min(1, adjusted + margin))]
}

export function headline(runs: Run[]) {
  const wins = runs.filter(run => run.outcome === 'win').length
  const withMerchant = runs.filter(run => run.visits > 0)
  const planning = { decisions: 0, states: 0, limited: 0 }
  for (const run of runs) {
    if (!run.planning) continue
    planning.decisions += run.planning.decisions
    planning.states += run.planning.states
    planning.limited += run.planning.limited
  }
  return {
    ...(planning.decisions && { planning: { ...planning,
      limitedRate: share(planning.limited, planning.decisions), averageStates: share(planning.states, planning.decisions) } }),
    simulations: runs.length,
    winRate: share(wins, runs.length),
    winInterval95: wilson95(wins, runs.length),
    bossRate: share(runs.filter(run => run.reachedBoss).length, runs.length),
    averageRooms: mean(runs.map(run => run.rooms)),
    outcomes: counts(runs.map(run => run.outcome)),
    fights: fightStats(runs.flatMap(run => run.fights)),
    economy: {
      averageGoldEarned: mean(runs.map(run => run.gold.earned)),
      averageGoldSpent: mean(runs.map(run => run.gold.spent)),
      averageGoldLeft: mean(runs.map(run => run.gold.left)),
      merchantReachRate: share(withMerchant.length, runs.length),
      averagePurchasesWhenTradingAvailable: mean(withMerchant.map(run => run.purchases.total)),
      averageItemsBought: mean(runs.map(run => run.purchases.item)),
    },
  }
}

export function summarize(runs: Run[]) {
  const fights = runs.flatMap(run => run.fights)
  const cards: Record<string, CardUse & { runsUsing: number; victories: number }> = {}
  const healing: Record<string, Healing> = {}
  const quests: Record<string, { offered: number; accepted: number; complete: number; expired: number }> = {}
  for (const run of runs) {
    for (const [id, usage] of Object.entries(run.cards)) {
      const row = cards[id] ??= { uses: 0, damage: 0, block: 0, healing: 0, draw: 0, energy: 0, runsUsing: 0, victories: 0 }
      for (const key of Object.keys(usage) as (keyof CardUse)[]) row[key] += usage[key]
      row.runsUsing++
      if (run.outcome === 'win') row.victories++
    }
    for (const [id, usage] of Object.entries(run.healing)) {
      const row = healing[id] ??= { available: 0, recovered: 0 }
      row.available += usage.available
      row.recovered += usage.recovered
    }
    for (const [id, state] of Object.entries(run.quests)) {
      const row = quests[id] ??= { offered: 0, accepted: 0, complete: 0, expired: 0 }
      if (state.offered) row.offered++
      if (state.status) row.accepted++
      if (state.status === 'complete') row.complete++
      if (state.status === 'expired') row.expired++
    }
  }
  const equipment = [...new Set(fights.flatMap(fight => fight.equipment))].sort().map(id => ({
    id, with: fightStats(fights.filter(fight => fight.equipment.includes(id))),
    without: fightStats(fights.filter(fight => !fight.equipment.includes(id))),
  }))
  const modifiers = [...new Set(runs.flatMap(run => run.modifiers))].sort().map(id => ({
    id, with: fightStats(fights.filter(fight => fight.modifiers.includes(id))),
    without: fightStats(fights.filter(fight => !fight.modifiers.includes(id))),
  }))
  return {
    ...headline(runs),
    deaths: counts(runs.flatMap(run => run.outcome === 'defeat' && run.cause ? [run.cause] : [])),
    byStrategy: Object.fromEntries(strategies.flatMap(strategy => {
      const bucket = runs.filter(run => run.scenario.strategy === strategy)
      return bucket.length ? [[strategy, headline(bucket)]] : []
    })),
    purchases: {
      averageHeal: mean(runs.map(run => run.purchases.heal)),
      averageCards: mean(runs.map(run => run.purchases.card)),
      averageItems: mean(runs.map(run => run.purchases.item)),
      averageRemovals: mean(runs.map(run => run.purchases.remove)),
    },
    healing: Object.fromEntries(Object.entries(healing).map(([id, source]) => [id, {
      availablePerRun: share(source.available, runs.length), recoveredHpPerRun: share(source.recovered, runs.length),
    }])),
    cards: Object.fromEntries(Object.entries(cards).map(([id, row]) => [id, {
      uses: row.uses, runsUsing: row.runsUsing, winsWhenUsed: share(row.victories, row.runsUsing),
      damagePerUse: share(row.damage, row.uses), blockPerUse: share(row.block, row.uses),
      healingPerUse: share(row.healing, row.uses), drawPerUse: share(row.draw, row.uses), energyPerUse: share(row.energy, row.uses),
    }])),
    equipment, quests, modifiers,
    bossFights: fightStats(fights.filter(fight => fight.boss)),
  }
}

export function unexpected(runs: Run[]) {
  return runs.filter(run => run.outcome !== 'win' && run.outcome !== 'defeat')
}
