import { cardForInstance } from '../src/engine/combat.ts'
import { cardSteps, hasStep, intentSteps } from '../src/engine/effects.ts'
import { act, observe } from '../src/engine/game.ts'
import { shuffle } from '../src/engine/random.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { createCombatAudit } from '../src/simulation/diagnostics/combat.ts'
import { phaseChanged } from '../src/simulation/diagnostics/combat-state.ts'
import { dominatedExpeditionChoice } from '../src/simulation/diagnostics/expedition.ts'
import { fightStats, headline, round, summarize, unexpected } from '../src/simulation/statistics.ts'
import { routesFrom } from '../src/generator/paths.ts'

export function increment(target, key, amount = 1) {
  target[key] = (target[key] ?? 0) + amount
}

export function distribution(values) {
  if (!values.length) return { n: 0 }
  const numbers = [...values].sort((a, b) => a - b)
  const quartile = fraction => numbers[Math.floor((numbers.length - 1) * fraction)]
  return { n: numbers.length, mean: round(numbers.reduce((a, b) => a + b, 0) / numbers.length),
    min: numbers[0], q1: quartile(.25), median: quartile(.5), q3: quartile(.75), max: numbers.at(-1) }
}

export function describeRuns(rows) {
  const results = rows.map(row => row.result)
  const technical = results.filter(result => ['win', 'defeat'].includes(result.outcome))
  const byEncounter = {}
  for (const fight of technical.flatMap(result => result.fights)) {
    const id = fight.enemies.toSorted().join('+')
    const group = byEncounter[id] ??= []
    group.push(fight)
  }
  const compositions = {}
  for (const row of rows.filter(row => ['win', 'defeat'].includes(row.result.outcome)))
    increment(compositions, [...row.deck].sort().join('+'))
  const completed = summarize(technical)
  const { effects, enemyLevels, cardRewards } = completed
  return {
    all: headline(results), completed: headline(technical), effects, enemyLevels, cardRewards, anomalies: unexpected(results).map(({ scenario, outcome, cause }) =>
      ({ scenario, outcome, cause })), counts: { wins: technical.filter(row => row.outcome === 'win').length,
      defeats: technical.filter(row => row.outcome === 'defeat').length, completed: technical.length },
    distributions: {
      hpBeforeBoss: distribution(technical.flatMap(row => row.beforeBoss ? [row.beforeBoss.hp] : [])),
      ratioBeforeBoss: distribution(technical.flatMap(row => row.beforeBoss ? [round(row.beforeBoss.hp / row.beforeBoss.maxHp)] : [])),
      hpAtEnd: distribution(technical.map(row => row.hp)),
      hpAmongWins: distribution(technical.filter(row => row.outcome === 'win').map(row => row.hp)),
      endedTurns: distribution(technical.map(row => row.turns)),
      damage: distribution(technical.map(row => row.fights.reduce((damage, fight) => damage + fight.hpLost, 0))),
      cards: distribution(technical.map(row => row.deck)),
      goldLeft: distribution(technical.map(row => row.gold.left)),
      goldSpent: distribution(technical.map(row => row.gold.spent)),
      rooms: distribution(technical.map(row => row.rooms)),
      purchases: distribution(technical.map(row => row.purchases.total)),
      merchantHealing: distribution(technical.map(row => row.healing.merchant?.recovered ?? 0)),
      skippedCardRewards: distribution(technical.map(row => row.skippedRewards.card)),
    },
    byEncounter: Object.fromEntries(Object.entries(byEncounter).map(([id, fights]) => [id, fightStats(fights)])),
    compositions,
    observed: mergeCounts(rows.map(row => row.counters)),
    visits: mergeCounts(rows.map(row => row.shops)), repeatedCards: mergeCounts(rows.map(row => row.repeatedCards)),
    diagnostics: { assessedRuns: rows.filter(row => row.combat).length, sampledDrawDecisions: rows.flatMap(row => row.samples),
      runsWithClearCombatErrors: rows.filter(row => row.combat?.clearError).length,
      runsWithDominatedExpeditionChoices: rows.filter(row => row.counters.dominatedExpedition).length,
      combat: mergeCounts(rows.flatMap(row => row.combat ? [row.combat] : [])) },
  }
}

export function qualityIndex(report) {
  const groups = []
  for (const section of ['production', 'synthetic']) {
    for (const [id, group] of Object.entries(report[section])) {
      const { completed, all, diagnostics, counts } = group
      const combat = diagnostics.combat
      groups.push({
        section, id, runs: all.simulations, ...counts, technicalAnomalies: group.anomalies.length,
        winRate: counts.completed ? completed.winRate : null,
        defeatRate: counts.completed ? round(counts.defeats / counts.completed) : null,
        wilson95: counts.completed ? completed.winInterval95 : null,
        decisions: {
          expedition: { assessed: group.observed.expeditionDecisions ?? 0,
            dominated: group.observed.dominatedExpedition ?? 0,
            runsWithDominatedChoice: diagnostics.runsWithDominatedExpeditionChoices },
          combat: { runsAudited: diagnostics.assessedRuns, runsWithClearError: diagnostics.runsWithClearCombatErrors,
            windows: combat.windows ?? 0, actualVerified: combat.verifiedActual ?? 0, fullyCovered: combat.fullyCovered ?? 0,
            actualUnverified: (combat.windows ?? 0) - (combat.verifiedActual ?? 0),
            oracleLimited: combat.limited ?? 0, certifiedErrors: combat.clearError ?? 0,
            drawCases: diagnostics.sampledDrawDecisions.length },
        },
        planning: all.planning ? { decisions: all.planning.decisions, limited: all.planning.limited } : null,
      })
    }
  }
  return { schemaVersion: report.schemaVersion, engineVersion: report.engineVersion, adventure: report.adventure, seeds: report.seeds,
    elapsedMs: report.elapsedMs, runCount: report.runCount, groups, details: 'summary.json' }
}

function mergeCounts(records) {
  const counts = {}
  for (const record of records) for (const [key, count] of Object.entries(record)) increment(counts, key, count)
  return counts
}

export function pairedComparison(base, alternative) {
  const pairs = base.map((row, i) => [row, alternative[i]])
  const completed = pairs.filter(pair => pair.every(row => ['win', 'defeat'].includes(row.result.outcome)))
  return {
    pairs: pairs.length, completedPairs: completed.length,
    alternativeOnlyWins: completed.filter(([a, b]) => a.result.outcome === 'defeat' && b.result.outcome === 'win').length,
    baseOnlyWins: completed.filter(([a, b]) => a.result.outcome === 'win' && b.result.outcome === 'defeat').length,
    sameVisitedSet: completed.filter(([a, b]) => a.rooms.length === b.rooms.length && a.rooms.every(id => b.rooms.includes(id))).length,
    finalHpDifference: distribution(completed.map(([a, b]) => b.result.hp - a.result.hp)),
  }
}

function suggestions(config, scenario, state) {
  const view = observe(config, state)
  let decision
  const choose = makeBot(scenario.strategy, scenario.bot, { combatPolicy: 'planner', expeditionPolicy: 'competent',
    onExpeditionDecision: value => { decision = value } })
  choose({ view, deck: view.copies.map(copy => copy.card), starters: [] })
  return decision
}

export function scorePurchase(option, ignoreGold = false) {
  const factors = option.factors
  return option.score - (factors.opportunity ?? 0) - (factors.followUp ?? 0) - (ignoreGold ? factors.gold ?? 0 : 0)
}

export function chooseExperiment(mode, view, { selected, options }) {
  const action = selected?.action
  if (!action) return
  const quote = view.expedition?.price
  if (view.reward?.kind === 'cards' && quote === undefined && view.reward.offers.length) {
    if (mode === 'skip-free' && action.type === 'takeCard')
      return options.find(option => option.action.type !== 'takeCard')?.action
    if (mode === 'take-more' && action.type === 'skipReward') {
      const offered = options.find(option => option.action.type === 'takeCard')
      if (offered && offered.score >= -2) return offered.action
    }
  }
  if (mode === 'spend' && quote !== undefined && action.type === 'skipReward') {
    return options.find(option => option.action.type !== 'skipReward' && scorePurchase(option, true) > 0)?.action
  }
  if (view.phase !== 'map') return
  if (mode === 'save' && action.type === 'visitShop') return options.find(option => option.action.type === 'move')?.action
  if (mode === 'spend' && (action.type === 'move' || action.type === 'visitShop')) {
    return options.filter(option => option.action.type === 'visitShop' && scorePurchase(option, true) > 0)
      .sort((a, b) => scorePurchase(b, true) - scorePurchase(a, true))[0]?.action
  }
  if (mode === 'explore-all' && action.type === 'move') {
    return options.find(option => option.action.type === 'move' && view.map.some(tile =>
      tile.id === option.destination && tile.kind === null && !tile.finale && option.factors.finale === undefined))?.action
  }
}

function whatCanBeDrawn(config, scenario, state, selected, alternate) {
  const expectedView = JSON.stringify(observe(config, state))
  const combat = state.combat
  const counts = { samples: 12, selected: { win: 0, survive: 0, lose: 0, incomplete: 0 },
    alternate: { win: 0, survive: 0, lose: 0, incomplete: 0 } }
  for (let i = 0; i < counts.samples; i++) {
    const shuffled = shuffle(combat.draw, (scenario.bot + Math.imul(i + 1, 0x9e3779b9)) >>> 0)
    const snapshot = { ...state, rng: shuffled.seed, combat: { ...combat, draw: shuffled.items } }
    if (JSON.stringify(observe(config, snapshot)) !== expectedView) throw new Error('Zmieniona kolejność ujawniła zakryte dane.')
    for (const [label, first] of [['selected', selected], ['alternate', alternate]]) {
      const bot = makeBot(scenario.strategy, scenario.bot, { combatPolicy: 'planner' })
      let game = act(config, snapshot, first)
      let played = 1
      while (game !== snapshot && game.combat?.turn === combat.turn && played < 48) {
        const view = observe(config, game)
        const action = bot({ view, deck: view.copies.map(copy => copy.card), starters: [] })
        if (!action) break
        const after = act(config, game, action)
        if (after === game) break
        game = after
        played++
      }
      const result = game === snapshot || game.combat?.turn === combat.turn ? 'incomplete'
        : game.hp <= 0 ? 'lose' : game.combat ? 'survive' : 'win'
      counts[label][result]++
    }
  }
  return counts
}

function combatObservation(config, scenario, recorder, audit, sample, onExample) {
  const counters = recorder.counters
  const counts = recorder.combat
  let window
  let plays = []
  let previousCombat
  const used = new Set()

  function finish() {
    const inspection = audit.assess(window.game, plays)
    increment(counts, 'windows')
    increment(counts, 'states', inspection.states)
    if (inspection.limited) increment(counts, 'limited')
    for (const reason of inspection.cut) increment(counts, `cut_${reason}`)
    if ('stop' in inspection.actual) increment(counts, `abstained_${inspection.actual.stop}`)
    else {
      increment(counts, 'verifiedActual')
      if (!inspection.limited && !inspection.cut.length) increment(counts, 'fullyCovered')
      if (inspection.canWin) increment(counts, 'winAvailable')
      if (inspection.canSurvive) increment(counts, 'survivalAvailable')
      if (inspection.certifiedError) increment(counts, 'clearError')
      for (const key of Object.keys(inspection.proofs)) increment(counts, `proof_${key}`)
      increment(counts, 'redundantBlocks', inspection.redundantBlock)
      if (inspection.certifiedError || inspection.redundantBlock) onExample?.(window.game, window.step, plays, inspection)
    }
    window = undefined
    plays = []
  }

  return (before, action, after, step) => {
    const combat = before.combat
    if (!combat) {
      previousCombat = undefined
      return
    }
    if (previousCombat?.turn !== combat.turn || !previousCombat) {
      if (!previousCombat) used.clear()
      const view = observe(config, before)
      const available = view.combat.hand.filter(card => (card.uses === undefined || card.used < card.uses) && card.cost <= combat.energy)
      increment(counters, 'startHands')
      if (available.some(card => hasStep(card, 'attack') || cardSteps(card).some(step => step.kind === 'status' && step.status === 'poison'))) increment(counters, 'handWithOffense')
      if (view.combat.foes.some(foe => intentSteps(foe.intent).reduce((sum, step) =>
        sum + (step.kind === 'attack' ? step.amount * (step.hits ?? 1) : 0), 0) > combat.block)) {
        increment(counters, 'handsFacingAttack')
        if (available.some(card => hasStep(card, 'block') || cardSteps(card).some(step => step.kind === 'status' && step.status === 'weak')))
          increment(counters, 'handWithProtection')
      }
      if (before.hp < before.maxHp) {
        increment(counters, 'woundedHands')
        if (available.some(card => hasStep(card, 'heal') || cardSteps(card).some(step => step.kind === 'status' && step.status === 'regeneration'))) increment(counters, 'handWithHealing')
      }
    }
    previousCombat = combat
    const played = action.type === 'play' && combat.hand.find(card => card.key === action.key)
    if (played) {
      increment(counters, 'cardPlays')
      if (used.has(played.key)) {
        increment(counters, 'repeatInstancePlays')
        increment(recorder.repeatedCards, played.cardId)
      }
      used.add(played.key)
    }
    if (!audit) return
    window ??= { game: before, step }
    plays.push(action)
    const realDraw = played && hasStep(cardForInstance(config.cards, combat, played), 'draw')
      && after.combat?.turn === combat.turn && after.combat.hand.some(card =>
        !combat.hand.some(previous => previous.key === card.key && previous.used === card.used))
    const switchPhase = after.combat && phaseChanged(combat, after.combat)
    if (sample && recorder.samples.length < 2) {
      const offered = combat.hand.find(card => {
        const definition = cardForInstance(config.cards, combat, card)
        return hasStep(definition, 'draw') && (definition.uses === undefined || card.used < definition.uses) && definition.cost <= combat.energy
      })
      const label = realDraw ? 'tookDraw' : 'declinedDraw'
      const hasDrawSource = combat.draw.length > 0 || combat.discard.some(card => {
        const definition = cardForInstance(config.cards, combat, card)
        return definition.uses === undefined || card.used < definition.uses
      })
      if (offered && hasDrawSource && !recorder.samples.some(entry => entry.label === label)
          && (realDraw || action.type === 'endTurn' || action.type === 'play' && played.cardId !== offered.cardId)) {
        const alternate = realDraw ? audit.assess(before, [{ type: 'endTurn' }]).bestPublic?.actions[0] ?? { type: 'endTurn' }
          : { type: 'play', key: offered.key }
        const sampleCounts = whatCanBeDrawn(config, scenario, before, action, alternate)
        recorder.samples.push({ map: scenario.map, step, room: before.roomId, label, card: offered.cardId,
          action, comparedWith: alternate, ...sampleCounts })
      }
    }
    if (!after.combat || after.combat.turn !== combat.turn || realDraw || switchPhase) finish()
  }
}

export function monitor(config, scenario, initial, { audit = false, drawSample = false, onExample, onFork, onOpportunity } = {}) {
  const recorder = { counters: {}, shops: {}, repeatedCards: {}, samples: [], ...(audit && { combat: {} }) }
  const checkCombat = combatObservation(config, scenario, recorder, audit && createCombatAudit(config), drawSample, onExample)
  const entrance = initial.rooms.find(room => room.kind === 'entrance')
  const boss = initial.rooms.find(room => room.kind === 'boss')
  const main = new Set(routesFrom(initial.rooms, entrance.id).get(boss.id).map(room => room.id))
  const mainForks = initial.rooms.filter(room => main.has(room.id) && room.links.some(id => !main.has(id)))
  recorder.counters.mainPathRooms = main.size
  recorder.counters.mainPathForks = mainForks.length
  recorder.counters.availableSideRooms = initial.rooms.length - main.size
  let game = initial
  let step = 0
  let visitStarts
  const visits = new Set()
  const forks = new Set()
  const stocked = new Set()
  const cardRewards = new Set()
  const purchased = new Set()
  let lastVisit = new Map()
  const counter = recorder.counters

  return {
    recorder,
    update(action, after) {
      checkCombat(game, action, after, step)
      if (after.world?.merchant && !game.world?.merchant) {
        lastVisit = new Map()
        visitStarts = game.wins + 1
        visits.add(after.roomId)
      }
      if (!game.combat) {
        const view = observe(config, game)
        const world = view.expedition
        increment(counter, 'expeditionDecisions')
        const dominated = dominatedExpeditionChoice(view, action)
        if (dominated) {
          increment(counter, 'dominatedExpedition')
          increment(counter, dominated)
          onExample?.(game, step, [action], { dominated })
        }
        if (view.reward?.kind === 'cards' && view.reward.offers.length && world?.price === undefined) {
          cardRewards.add(game.wins)
          increment(counter, 'cardOfferDecisions')
          if (action.type === 'takeCard') increment(counter, 'freeCardsTaken')
          if (action.type === 'skipReward') increment(counter, 'freeCardSkips')
          if (onOpportunity) onOpportunity('cards', game, step, action, suggestions(config, scenario, game))
        }

        const tips = view.map.filter(tile => tile.reachable && (!tile.kind || tile.finale))
        if (action.type === 'move' && tips.length > 1 && !forks.has(view.room.id)) {
          forks.add(view.room.id)
          increment(counter, 'observedForks')
          const choice = tips.find(tile => tile.id === action.room)
          const other = tips.find(tile => tile.id !== action.room && main.has(tile.id) !== main.has(action.room))
          if (choice && other) {
            increment(counter, 'observedMainSideForks')
            const paths = routesFrom(game.rooms, game.roomId, new Set([boss.id]))
            const nearestAid = Math.min(...game.rooms.flatMap(room => {
              const path = paths.get(room.id)
              return path && (room.heal || room.npc?.heal) && !game.resolved.includes(room.id) ? [path.length - 1] : []
            }))
            if (Number.isFinite(nearestAid)) increment(counter, 'forksWithAid')
            if (nearestAid > 2 && Number.isFinite(nearestAid)) increment(counter, 'forksWithDistantAid')
            onFork?.(game, step, action, { type: 'move', room: other.id }, main.has(action.room),
              Number.isFinite(nearestAid) ? nearestAid : null)
          }
        }
        if (view.phase === 'map' && world?.merchant?.offers.length) {
          const offers = world.merchant.offers
          if (!lastVisit.size) stocked.add(offers.map(offer => offer.id).sort().join('+'))
          const diagnose = onOpportunity ? suggestions(config, scenario, game) : undefined
          for (const offer of offers) {
            const previous = lastVisit.get(offer.id) ?? { allowed: false, practical: false, priced: false }
            const values = diagnose?.options.filter(option => option.action.type === 'visitShop' && option.action.offer === offer.id)
              ?? []
            lastVisit.set(offer.id, { allowed: previous.allowed || offer.allowed,
              practical: previous.practical || values.some(option => scorePurchase(option, true) > 0),
              priced: previous.priced || values.some(option => scorePurchase(option) > 0) })
          }
          if (action.type === 'move' && diagnose) onOpportunity?.('shop', game, step, action, diagnose)
        }
        if (action.type === 'visitShop' && game.gold > after.gold) purchased.add(`${visitStarts}:${action.offer}`)
        if (game.reward?.purchase && (action.type === 'takeCard' || action.type === 'equip'))
          purchased.add(`${visitStarts}:${game.reward.purchase}`)
      }
      if (game.world?.merchant && !after.world?.merchant) flushVisit()
      game = after
      step++
    },
    finish() {
      if (game.world?.merchant) flushVisit()
      increment(counter, 'sideRoomsVisited', game.visited.filter(id => !main.has(id)).length)
      increment(counter, 'freeRewardEncounters', cardRewards.size)
      increment(counter, 'allMapVisited', Number(game.visited.length === game.rooms.length))
      increment(counter, 'runsWithShop', Number(visits.size > 0))
      increment(counter, 'uniqueAssortmentsPerRun', stocked.size)
      increment(counter, 'merchantVisits', visits.size)
      return { ...recorder, deck: game.deck, rooms: game.visited }
    },
  }

  function flushVisit() {
    if (lastVisit.size) increment(recorder.shops, 'observedVisits')
    for (const [id, offer] of lastVisit) {
      increment(recorder.shops, 'quotes')
      if (offer.allowed) increment(recorder.shops, 'affordable')
      if (offer.practical) increment(recorder.shops, 'benefitBeforePrice')
      if (offer.priced) increment(recorder.shops, 'benefitAfterPrice')
      if (purchased.has(`${visitStarts}:${id}`)) increment(recorder.shops, 'bought')
    }
    lastVisit.clear()
  }
}
