import { combinationKey, zeroCard } from './run.ts'
import { strategies, type CardUse, type EffectUse, type Fight, type Healing, type Run } from './types.ts'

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
    averageTurns: mean(fights.map(fight => fight.turns)),
    ...(fights.some(fight => fight.hpAfter !== undefined) && {
      averageHpAfter: mean(fights.flatMap(fight => fight.hpAfter === undefined ? [] : [fight.hpAfter])),
    }) }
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

export function upgradeStats(runs: Run[]) {
  const measured = runs.flatMap(run => run.upgrades ? [run.upgrades] : [])
  if (!measured.length) return
  const byCard: Record<string, number> = {}
  const byUpgrade: Record<string, number> = {}
  const levels: Record<number, number> = {}
  const combinations: Record<string, { card: string; upgrades: string[]; copies: number; available: number; uses: number }> = {}
  const largest: number[] = []
  let scheduled = 0, offered = 0, affordable = 0, spent = 0, applied = 0
  const combination = (card: string, upgrades: string[]) =>
    combinations[combinationKey(card, upgrades)] ??= { card, upgrades: [...upgrades], copies: 0, available: 0, uses: 0 }
  for (const run of measured) {
    scheduled += run.scheduled
    offered += run.offered
    affordable += run.affordable
    spent += run.spent
    applied += run.applied.length
    const perCopy: Record<number, number> = {}
    for (const change of run.applied) {
      byCard[change.card] = (byCard[change.card] ?? 0) + 1
      byUpgrade[change.upgrade] = (byUpgrade[change.upgrade] ?? 0) + 1
      perCopy[change.key] = (perCopy[change.key] ?? 0) + 1
    }
    if (run.applied.length) largest.push(Math.max(...Object.values(perCopy)) / run.applied.length)
    for (const copy of run.finalCopies) {
      levels[copy.upgrades.length] = (levels[copy.upgrades.length] ?? 0) + 1
      if (copy.upgrades.length) combination(copy.card, copy.upgrades).copies++
    }
    for (const row of Object.values(run.appearances)) {
      const result = combination(row.card, row.upgrades)
      result.available += row.available
      result.uses += row.uses
    }
  }
  const played = Object.values(combinations).reduce((sum, combo) => sum + combo.uses, 0)
  const appearances = Object.values(combinations).reduce((sum, combo) => sum + combo.available, 0)
  const allPlays = runs.reduce((sum, run) => sum + Object.values(run.cards).reduce((total, card) => total + card.uses, 0), 0)
  return { scheduled, offered, affordable, spent, applied, byCard, byUpgrade, levels,
    largestCopyShare: mean(largest), runsApplying: largest.length, played, appearances, playRate: share(played, appearances),
    playedShare: share(played, allPlays), combinations: Object.values(combinations).map(row => ({ ...row, playRate: share(row.uses, row.available) })) }
}

export function summarize(runs: Run[]) {
  const fights = runs.flatMap(run => run.fights)
  const cards: Record<string, CardUse & { runsUsing: number; victories: number; observedRuns: number }> = {}
  const effects: Record<string, EffectUse> = {}
  const healing: Record<string, Healing> = {}
  const quests: Record<string, { offered: number; accepted: number; complete: number; expired: number }> = {}
  for (const run of runs) {
    for (const [id, usage] of Object.entries(run.cards)) {
      const row = cards[id] ??= { ...zeroCard(), runsUsing: 0, victories: 0, observedRuns: 0 }
      for (const key of Object.keys(usage) as (keyof CardUse)[]) row[key] += usage[key]
      if (usage.available !== undefined) row.observedRuns++
      if (usage.uses > 0) {
        row.runsUsing++
        if (run.outcome === 'win') row.victories++
      }
    }
    for (const [id, usage] of Object.entries(run.effects ?? {})) {
      const row = effects[id] ??= { occurrences: 0, amount: 0, blocked: 0 }
      row.occurrences += usage.occurrences
      row.amount += usage.amount
      row.blocked += usage.blocked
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
  const levels: Record<number, Fight[]> = {}
  for (const fight of fights) {
    if (fight.levels?.length) (levels[Math.max(...fight.levels)] ??= []).push(fight)
  }
  const cardRewards = runs.reduce((sum, run) => sum + (run.offeredCardRewards ?? 0), 0)
  const upgrades = upgradeStats(runs)
  const objectives: Record<string, { kind: NonNullable<Fight['objective']>['kind']; offered: number; successes: number }> = {}
  for (const fight of fights) if (fight.objective) {
    const { name, kind, success } = fight.objective
    const row = objectives[name] ??= { kind, offered: 0, successes: 0 }
    row.offered++
    row.successes += Number(success)
  }
  const controls: Record<string, { attempts: number; successes: number; expected: number }> = {}
  for (const run of runs) for (const [kind, control] of Object.entries(run.controls ?? {})) {
    const row = controls[kind] ??= { attempts: 0, successes: 0, expected: 0 }
    row.attempts += control.attempts
    row.successes += control.successes
    row.expected += control.expected
  }
  const progression = runs.flatMap(run => run.progression ? [run.progression] : [])
  const sacrifices: Record<string, number> = {}
  for (const run of progression) for (const [id, count] of Object.entries(run.sacrifices)) {
    sacrifices[id] = (sacrifices[id] ?? 0) + count
  }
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
      ...(row.observedRuns > 0 && { available: row.available, playable: row.playable, playRate: share(row.uses, row.available),
        playableRate: share(row.uses, row.playable), blockBrokenPerUse: share(row.blockBroken, row.uses),
        cleansedPerUse: share(row.cleansed, row.uses), statusApplicationsPerUse: share(row.statusApplications, row.uses) }),
      damagePerUse: share(row.damage, row.uses), blockPerUse: share(row.block, row.uses),
      healingPerUse: share(row.healing, row.uses), drawPerUse: share(row.draw, row.uses), energyPerUse: share(row.energy, row.uses),
    }])),
    effects, enemyLevels: Object.fromEntries(Object.entries(levels).map(([level, bucket]) => [level, fightStats(bucket)])),
    cardRewards: { offered: cardRewards, skipRate: share(runs.reduce((sum, run) =>
      sum + (run.offeredCardRewards === undefined ? 0 : run.skippedRewards.card), 0), cardRewards) },
    ...(upgrades && { upgrades }),
    ...((Object.keys(objectives).length || Object.keys(controls).length) && { tactics: { objectives, controls } }),
    ...(progression.length > 0 && { progression: {
      finalEnergy: counts(progression.map(run => String(run.baseEnergy))), sacrifices,
    } }),
    equipment, quests, modifiers,
    bossFights: fightStats(fights.filter(fight => fight.boss)),
  }
}

export function unexpected(runs: Run[]) {
  return runs.filter(run => run.outcome !== 'win' && run.outcome !== 'defeat')
}
