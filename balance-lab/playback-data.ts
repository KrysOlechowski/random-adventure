import { observe } from '../src/engine/game.ts'
import { ReplayError, replayCommands, recordReplay, rulesVersion, type Replay } from '../src/engine/replay.ts'
import type { Action, Adventure, Game } from '../src/engine/types.ts'
import { createCombatAudit } from '../src/simulation/diagnostics/combat.ts'
import { dominatedExpeditionChoice } from '../src/simulation/diagnostics/expedition.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { run } from '../src/simulation/run.ts'
import { strategies, combatPolicies, expeditionPolicies, type Scenario } from '../src/simulation/types.ts'
import { compactTrial, type Trial } from './history-data.ts'

export const maxReplayBytes = 5 * 1024 * 1024
const maxSteps = 3000
const phaseLabels: Record<Game['phase'], string> = {
  setup: 'Wybór talii', map: 'Eksploracja', combat: 'Walka', reward: 'Nagroda', victory: 'Zwycięstwo', defeat: 'Porażka',
}
export const phases = phaseLabels
export const diagnosticLabels: Record<string, string> = {
  worseGearQuote: 'Płatna oferta bez poprawy wyposażenia', paidHealingCoveredByFreeSource: 'Leczenie dostępne bez kosztu',
  moreExpensiveFullHealing: 'Droższa oferta pełnego leczenia', worseGearEquipped: 'Słabsze wyposażenie',
  avoidableTrapCost: 'Możliwy do uniknięcia koszt pułapki', win: 'Pominięta wygrana', survive: 'Możliwe do uniknięcia zgony',
  health: 'Różnica zdrowia', target: 'Lepszy cel', order: 'Lepsza kolejność', draw: 'Zakryte dobieranie',
  phase: 'Zmiana fazy', summon: 'Nieujawniony wynik przywołania', invalid: 'Brak rozstrzygnięcia fragmentu',
}

export type Reconstruction = { config: Adventure; scenario: Scenario; expected?: Trial; engineVersion?: number }
export type ReplayCase = { file: string; id: string; step?: number; scenario?: Partial<Scenario>; inspection?: Record<string, unknown> }
export type RunSource = { group: string; config?: Adventure; rows: { seed: Trial['seed']; result?: Trial; strategy?: Scenario['strategy']; witness?: ReplayCase }[] }
export type PlaybackIndex = { problem?: string; cases: ReplayCase[]; groups: RunSource[]; strategy?: Scenario['strategy'];
  policies?: Pick<Scenario, 'combatPolicy' | 'expeditionPolicy'>; engineVersion?: number }
export type OpenPlayback = { kind: 'original'; data: unknown; title: string; witness?: ReplayCase }
  | { kind: 'reconstruction'; input: Reconstruction; title: string }

function validHeader(data: unknown): asserts data is Replay {
  if (!data || typeof data !== 'object') throw new ReplayError(0, 'Oczekiwano zapisu JSON z gry lub CLI.')
  const replay = data as Partial<Replay>
  if (!Array.isArray(replay.steps)) throw new ReplayError(0, 'Brak listy komend pełnego odtworzenia.')
  if (replay.steps.length > maxSteps) throw new ReplayError(0, 'Przekroczono limit ' + maxSteps + ' kroków.')
  if (!['player', 'bot', 'diagnostic'].includes(replay.source?.kind ?? '')) throw new ReplayError(0, 'Nierozpoznane źródło zapisu.')
}

export async function reconstruct({ config, scenario, expected, engineVersion }: Reconstruction) {
  if (engineVersion !== undefined && engineVersion !== rulesVersion) {
    throw new ReplayError(0, 'Nieobsługiwana wersja reguł silnika w raporcie.')
  }
  let recording!: ReturnType<typeof recordReplay>
  const actual = compactTrial(run(config, scenario, undefined, (adventure, initial) => {
    recording = recordReplay(adventure, initial, { kind: 'bot', seed: scenario.bot, strategy: scenario.strategy,
      combatPolicy: scenario.combatPolicy, expeditionPolicy: scenario.expeditionPolicy, deckSize: scenario.deckSize }, 'seeds')
    return recording.append
  }))
  const differences: string[] = []
  if (expected && engineVersion === undefined) differences.push('nieznana wersja reguł historycznego wyniku')
  if (expected) {
    if (expected.outcome !== actual.outcome) differences.push('wynik rozgrywki')
    for (const key of new Set([...Object.keys(expected.values), ...Object.keys(actual.values)])) {
      if (expected.values[key] !== actual.values[key]) differences.push(metricNames[key] ?? key)
    }
    if (JSON.stringify(expected.fightTurns) !== JSON.stringify(actual.fightTurns)) differences.push('tury poszczególnych walk')
  }
  return { tape: await recording.finish(), comparison: { hasExpected: Boolean(expected), differences, engineKnown: engineVersion !== undefined } }
}

const metricNames: Record<string, string> = { hpBeforeBoss: 'PŻ przed bossem', hpAtEnd: 'końcowe PŻ', fights: 'walki',
  fightTurns: 'średnia długość walki', damage: 'utrata PŻ', endedTurns: 'zakończone tury', cards: 'rozmiar talii',
  goldEarned: 'zdobyte złoto', goldSpent: 'wydane złoto', goldLeft: 'pozostałe złoto', purchases: 'zakupy', rooms: 'odwiedzone miejsca' }

type Visible = ReturnType<typeof observe>
export function nameAction(action: Action, view: Visible, config: Pick<Adventure, 'cards' | 'starters'>, after?: Visible): string {
  const cardName = (id: string) => config.cards.find(card => card.id === id)?.name ?? id
  switch (action.type) {
    case 'start': return 'Wybierz talię: ' + (config.starters.find(deck => deck.id === action.starter)?.name ?? action.starter)
    case 'move': return 'Przejdź: ' + (after?.room.name ?? view.map.find(room => room.id === action.room)?.name ?? action.room)
    case 'play':
    case 'sacrifice': {
      const card = view.combat?.hand.find(card => card.key === action.key)
      return (action.type === 'sacrifice' ? 'Poświęć: ' : 'Zagraj: ') + (card ? card.name + (card.upgrades.length ? ' +' + card.upgrades.length : '') : 'karta ' + action.key)
    }
    case 'upgradeCard': {
      const copy = view.reward?.kind === 'upgrade' && view.reward.copies.find(copy => copy.key === action.key)
      const option = copy && copy.options.find(option => option.id === action.upgrade)
      return option && copy ? 'Ulepsz: ' + copy.card.name + ' +' + (copy.upgrades.length + 1) + ' · ' + option.name : 'Ulepsz kartę'
    }
    case 'target': return 'Wybierz cel: ' + (view.combat?.foes.find(foe => foe.key === action.key)?.name ?? action.key)
    case 'endTurn': return 'Zakończ turę'
    case 'focus': return 'Użyj Skupienia'
    case 'rest': return 'Odpocznij'
    case 'openChest': return 'Otwórz skrzynię'
    case 'equip': return 'Załóż wyposażenie' + (view.reward?.kind === 'item' ? ': ' + view.reward.item.name : '')
    case 'takeCard': return 'Weź kartę: ' + cardName(action.card)
    case 'removeCard': return 'Usuń kartę: ' + cardName(view.deck[action.index] ?? '—')
    case 'skipReward': return view.reward?.kind === 'upgrade' ? 'Pomiń ulepszenie' : view.expedition?.price !== undefined ? 'Pomiń zakup' : 'Zakończ wybór nagrody'
    case 'acceptQuest': return 'Przyjmij misję' + (view.expedition?.npc?.quest ? ': ' + view.expedition.npc.quest.name : '')
    case 'npcHeal': return 'Przyjmij pomoc NPC'
    case 'trap': return 'Pułapka: ' + (view.expedition?.trap.find(option => option.id === action.choice)?.label ?? action.choice)
    case 'event': {
      const option = view.expedition?.event.find(option => option.id === action.choice)
      const card = option?.uses.find(copy => copy.key === action.card)
      return 'Wydarzenie: ' + (option?.label ?? action.choice) + (card ? ` · ${card.name}` : '')
    }
    case 'visitShop': return 'Handlarz: ' + (view.expedition?.merchant?.offers.find(offer => offer.id === action.offer)?.name ?? action.offer)
  }
}

export type TimelineRow = { step: number; label: string; room: string; hp: number; maxHp: number;
  changes: string[]; mark?: 'fight' | 'heal' | 'boss'; notable: boolean }
function entry(step: number, view: Visible, action?: Action, before?: Visible, config?: Adventure): TimelineRow {
  const changes: string[] = []
  const difference = (label: string, value: number, previous: number) => {
    if (value !== previous) changes.push(label + ' ' + (value > previous ? '+' : '') + (value - previous))
  }
  if (before) {
    difference('PŻ', view.hp, before.hp)
    difference('Maks. PŻ', view.maxHp, before.maxHp)
    difference('Złoto', view.gold, before.gold)
    difference('Talia', view.deck.length, before.deck.length)
    difference('Zagrożenie', view.threat, before.threat)
    if (view.deck.length === before.deck.length && JSON.stringify(view.deck) !== JSON.stringify(before.deck)) changes.push('Zmiana składu talii')
    if (view.equipment.map(item => item.id).join() !== before.equipment.map(item => item.id).join()) changes.push('Zmiana wyposażenia')
    if (view.combat && !before.combat) changes.push(view.room.kind === 'boss' ? 'Początek finału' : 'Początek walki')
    if (!view.combat && before.combat) changes.push('Koniec walki')
    if (view.reward && !before.reward) changes.push(view.expedition?.price === undefined ? 'Nagroda' : 'Oferta zakupu')
    if (view.log !== before.log && view.log.at(-1)) changes.push(view.log.at(-1)!)
  }
  const mark = before && view.combat && !before.combat ? view.room.kind === 'boss' ? 'boss' : 'fight' :
    before && view.hp > before.hp ? 'heal' : undefined
  return { step, label: action && before && config ? nameAction(action, before, config, view) : 'Stan początkowy',
    room: view.room.name, hp: view.hp, maxHp: view.maxHp, changes, mark,
    notable: !before || Boolean(mark) || Boolean(before.combat) !== Boolean(view.combat) || view.phase !== before.phase ||
      Boolean(action && ['visitShop', 'event', 'trap', 'acceptQuest', 'takeCard', 'equip', 'removeCard', 'upgradeCard', 'openChest'].includes(action.type)) }
}

export async function preparePlayback(open: OpenPlayback) {
  const rebuilt = open.kind === 'reconstruction' ? await reconstruct(open.input) : undefined
  const tape = open.kind === 'original' ? open.data : rebuilt?.tape
  validHeader(tape)
  const config = tape.adventure.configuration
  const states: Game[] = []
  const result = await replayCommands(tape, undefined, before => { states.push(before) })
  states.push(result.game)
  // Run observe once during verification; slider reads the cached public states.
  const views = states.map(game => observe(config, game))
  const timeline = views.map((view, index) => entry(index, view, tape.steps[index - 1]?.action, views[index - 1], config))
  return { tape, states, views, timeline, title: open.title, comparison: rebuilt?.comparison,
    witness: open.kind === 'original' ? open.witness : undefined }
}

type Playback = Awaited<ReturnType<typeof preparePlayback>>
export function frame(playback: Playback, step: number) {
  const view = playback.views[step]
  const config = playback.tape.adventure.configuration
  const next = playback.tape.steps[step]?.action
  return { step, view, deck: view.copies.map(copy => copy.card.name + (copy.upgrades.length ? ' +' + copy.upgrades.length : '')),
    next: next && nameAction(next, view, config), phase: phases[view.phase] }
}

export function inspectDecision(playback: Playback, step: number) {
  const { tape, states, views } = playback
  const game = states[step]
  const action = tape.steps[step]?.action
  if (!game || !action) return undefined
  const source = tape.source
  const config = tape.adventure.configuration
  const strategy = source.kind === 'bot' ? strategies.find(value => value === source.strategy) : undefined
  const cards = new Map(config.cards.map(card => [card.id, card]))
  const context = (index: number) => ({ view: views[index], deck: views[index].copies.map(copy => copy.card),
    starters: views[index].phase === 'setup' ? config.starters.map(starter => ({ id: starter.id, cards: starter.cards.map(id => cards.get(id)!) })) : [] })
  let plan: import('../src/simulation/turn-planner.ts').TurnPlan | undefined
  let expedition: import('../src/simulation/expedition-policy.ts').ExpeditionDecision | undefined
  const bot = makeBot(strategy ?? 'balanced', source.kind === 'bot' ? source.seed : 17, {
    combatPolicy: source.kind === 'bot' && strategy ? combatPolicies.find(value => value === source.combatPolicy) : 'planner',
    expeditionPolicy: source.kind === 'bot' && strategy ? expeditionPolicies.find(value => value === source.expeditionPolicy) : 'competent',
    get explain() { return diagnosing },
    onPlan: value => { if (diagnosing) plan = value },
    onExpeditionDecision: value => { if (diagnosing) expedition = value },
  })
  let diagnosing = false
  if (strategy) for (let index = 0; index < step; index++) bot(context(index))
  diagnosing = true
  const suggested = bot(context(step))
  const view = views[step]
  const label = (command: Action) => nameAction(command, view, config)
  const same = Boolean(suggested && Object.keys(suggested).length === Object.keys(action).length &&
    Object.entries(suggested).every(([key, value]) => Object.entries(action).some(([field, stored]) => field === key && stored === value)))
  let audit
  if (game.combat) {
    let end = step
    while (end < tape.steps.length && states[end].combat && states[end].roomId === game.roomId &&
      states[end].combat?.turn === game.combat.turn) end++
    const result = createCombatAudit(config).assess(game, tape.steps.slice(step, end).map(item => item.action))
    audit = { certified: result.certifiedError, limited: result.limited, states: result.states, cut: result.cut,
      stopped: 'stop' in result.actual ? result.actual.stop : undefined,
      actual: 'end' in result.actual ? result.actual.end : undefined,
      proofs: Object.entries(result.proofs).map(([key, proof]) => ({
        key, hp: proof.end.hp, won: proof.end.won, actions: proof.actions.map(label),
      })) }
  }
  const combatPlan = plan as import('../src/simulation/turn-planner.ts').TurnPlan | undefined
  const choice = expedition as import('../src/simulation/expedition-policy.ts').ExpeditionDecision | undefined
  return { step, original: label(action), suggested: suggested && label(suggested), same, profile: strategy ?? 'balanced',
    fresh: !strategy || tape.start.kind === 'snapshot', dominated: dominatedExpeditionChoice(view, action), audit,
    result: playback.timeline[step + 1].changes,
    plan: combatPlan && { reason: combatPlan.reason, states: combatPlan.states, limited: combatPlan.limited,
      alternatives: [combatPlan.chosen, ...combatPlan.alternatives].map(candidate => ({
        ...candidate, actions: candidate.actions.map(label),
        remaining: candidate.foes.map(foe => ({
          name: view.combat?.foes.find(current => current.key === foe.key)?.name ?? 'Przeciwnik', hp: foe.hp, block: foe.block,
        })),
      })) },
    expedition: choice?.options.map(option => ({ ...option, label: label(option.action), selected: option === choice.selected })).slice(0, 20),
  }
}
