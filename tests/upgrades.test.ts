import { describe, expect, it } from 'vitest'
import { act, createGame, observe } from '../src/engine/game'
import { cardSteps } from '../src/engine/effects'
import { recordReplay, replayCommands } from '../src/engine/replay'
import { compatibleUpgrade, ownedCards } from '../src/engine/upgrades'
import type { Action, Adventure, Game, Room } from '../src/engine/types'
import { makeBot } from '../src/simulation/bot'
import { run } from '../src/simulation/run'
import { summarize } from '../src/simulation/statistics'
import { applyOverrides, parameters, validateExperiment } from '../balance-lab/experiment'
import { preparePlayback } from '../balance-lab/playback-data'
import { fixedAdventure, rewardAdventure } from './fixtures/adventure'
import pumpsDefinition from '../adventures/legacy/sluice-below-v4.json'
import oldPumpsDefinition from '../adventures/legacy/sluice-below-v3.json'

const pumps = pumpsDefinition as unknown as Adventure
const rules = pumps.upgrades!
const ids = ['entry', 'one', 'two', 'three', 'four', 'final']
const rooms = ids.map((id, index): Room => ({
  id, x: index, y: 0, name: id, description: '', links: ids.slice(Math.max(index - 1, 0), index + 2).filter(link => link !== id),
  ...(index === 0 ? { kind: 'entrance' } : index === ids.length - 1 ? { kind: 'boss', enemy: 'chief' }
    : { kind: 'battle', enemy: 'sentry' }),
}))
const config: Adventure = { ...fixedAdventure, version: 2, rooms, generation: undefined, items: rewardAdventure.items,
  rules: { ...fixedAdventure.rules, draw: 4, deck: { min: 3, max: 5, rewards: ['strike', 'cleave', 'guard'], removeAfterBattle: undefined } },
  starters: [{ ...fixedAdventure.starters[0], cards: ['strike', 'strike', 'guard', 'salve'] }],
  enemies: fixedAdventure.enemies.map(enemy => enemy.id === 'sentry' ? { ...enemy, hp: 1 } : enemy),
  upgrades: { ...rules, pool: rules.pool.filter(item => ['honed', 'piercing', 'reinforced'].includes(item.id)) },
}
const seeds = { map: 45, combat: 17 }
const start = () => act(config, createGame(config, seeds), { type: 'start', starter: 'scout' })
const offer = (game: Game, room: string) => {
  const fight = act(config, game, { type: 'move', room })
  const won = act(config, fight, { type: 'play', key: 0 })
  expect(won.reward?.kind).toBe('cards')
  return act(config, won, { type: 'skipReward' })
}
const upgrade = (game: Game, key: number, upgrade: string) => act(config, game, { type: 'upgradeCard', key, upgrade })

describe('ulepszenia kopii kart', () => {
  it('zachowuje własne ulepszenia dwóch identycznych kart przez walki, tasowanie i dobieranie', () => {
    const initial = start()
    const first = upgrade(offer(initial, 'one'), 0, 'honed')
    const second = upgrade(offer(first, 'two'), 0, 'honed')
    const third = upgrade(offer(second, 'three'), 1, 'piercing')
    expect(third.deck).toEqual(initial.deck)
    expect(third.deckState?.copies.map(copy => [copy.key, copy.upgrades]))
      .toEqual([[0, ['honed', 'honed']], [1, ['piercing']], [2, []], [3, []]])
    expect(config.cards.find(card => card.id === 'strike')).toMatchObject({ effect: 'attack', amount: 6 })
    const last = upgrade(offer(third, 'four'), 0, 'piercing')
    expect(last.deckState?.copies[0].upgrades).toEqual(['honed', 'honed', 'piercing'])
    expect(ownedCards(config, last).slice(0, 2).map(copy => cardSteps(copy.card))).toMatchObject([
      [{ kind: 'attack', amount: 10, piercing: true }], [{ kind: 'attack', amount: 6, piercing: true }],
    ])
    const fight = act(config, last, { type: 'move', room: 'final' })
    const afterHit = act(config, fight, { type: 'play', key: 0 })
    const next = act(config, afterHit, { type: 'endTurn' })
    expect(observe(config, next).combat?.hand.find(card => card.key === 0)?.upgrades).toEqual(['honed', 'honed', 'piercing'])
    expect(observe(config, next).combat?.hand.find(card => card.key === 1)?.upgrades).toEqual(['piercing'])
    expect(start().deckState?.copies.every(copy => copy.upgrades.length === 0)).toBe(true)
  })

  it('utrwala trzy kompatybilne opcje, nie pobiera złota przed decyzją i odrzuca złą kopię, limit lub brak środków', () => {
    const all = { ...config, upgrades: { ...rules, limit: 1 } }
    const before = { ...start(), wins: 1, reward: { kind: 'cards' as const, offers: ['strike'] }, phase: 'reward' as const }
    const first = act(all, before, { type: 'skipReward' })
    const repeated = observe(all, JSON.parse(JSON.stringify(first))).reward
    expect(repeated).toEqual(observe(all, first).reward)
    expect(repeated?.kind).toBe('upgrade')
    if (repeated?.kind !== 'upgrade') throw new Error('Brak ulepszenia')
    const options = repeated.copies.find(copy => copy.key === 0)!.options
    expect(options).toHaveLength(3)
    expect(first.rng).toBe(before.rng)
    expect(first.gold).toBe(before.gold)
    expect(act(all, first, { type: 'upgradeCard', key: 99, upgrade: options[0].id })).toBe(first)
    expect(act(all, first, { type: 'upgradeCard', key: 0, upgrade: 'readout' })).toBe(first)
    const broke = { ...first, gold: 0 }
    expect(act(all, broke, { type: 'upgradeCard', key: 0, upgrade: options[0].id })).toBe(broke)
    const accepted = act(all, first, { type: 'upgradeCard', key: 0, upgrade: options[0].id })
    expect(accepted.gold).toBe(first.gold - rules.price)
    expect(accepted).toMatchObject({ reward: null, phase: 'map' })
    const later = { ...accepted, wins: 2, reward: before.reward, phase: before.phase }
    const next = observe(all, act(all, later, { type: 'skipReward' })).reward
    expect(next?.kind === 'upgrade' && next.copies.some(copy => copy.key === 0)).toBe(false)
    expect(next?.kind === 'upgrade' && next.copies.some(copy => copy.key === 1)).toBe(true)
  })

  it('pilnuje powtórzeń, rozłączności i silnych kombinacji kosztu, przebicia i liczby trafień', () => {
    const base = (id: string) => pumps.cards.find(card => card.id === id)!
    const candidate = (card: string, applied: string[], id: string) =>
      compatibleUpgrade(base(card), { key: 0, upgrades: applied }, { ...rules, limit: 6 }, rules.pool.find(item => item.id === id)!)
    expect(candidate('double', [], 'third-hit')?.effect).toBe('sequence')
    expect(candidate('double', ['third-hit'], 'honed')).toBeUndefined()
    expect(candidate('double', ['honed'], 'third-hit')).toBeUndefined()
    expect(candidate('double', [], 'piercing')).toBeUndefined()
    expect(candidate('lever', [], 'efficient')).toBeUndefined()
    expect(candidate('lever', ['honed'], 'piercing')).toBeUndefined()
    expect(candidate('lever', ['lye'], 'concentrated')).toBeUndefined()
    expect(candidate('shear', ['honed', 'honed'], 'honed')).toBeUndefined()
    expect(candidate('shear', ['lye'], 'dampen')).toBeUndefined()
    expect(candidate('arc', [], 'piercing')).toBeUndefined()
    expect(candidate('arc', [], 'efficient')?.cost).toBe(1)
    expect(candidate('arc', ['efficient'], 'honed')).toBeUndefined()
    expect(candidate('surge', [], 'readout')).toBeUndefined()
    expect(candidate('patch', [], 'readout')?.uses).toBe(1)
    expect(candidate('meter', [], 'efficient')).toBeUndefined()
  })

  it('rozlicza koszt po ulepszeniu, premię wyposażenia i podgląd tej samej kopii', () => {
    const discounts = { ...config, upgrades: { ...rules }, cards: config.cards.map(card =>
      card.id === 'sweep' && card.effect === 'attack' ? { ...card, amount: 6 } : card) }
    const room = createGame(discounts, seeds).rooms.find(room => room.id === 'final')!
    const state: Game = { ...start(), roomId: room.links[0], equipment: { weapon: 'sabre', shield: 'buckler' },
      deck: ['strike', 'sweep', 'guard', 'salve'], deckState: { nextKey: 4,
        copies: [{ key: 0, upgrades: [] }, { key: 1, upgrades: ['efficient'] }, { key: 2, upgrades: ['reinforced'] }, { key: 3, upgrades: [] }] } }
    const fight = act(discounts, state, { type: 'move', room: room.id })
    fight.combat!.foes[0].block = 3
    fight.combat!.energy = 1
    const hand = observe(discounts, fight).combat!.hand
    expect(hand.find(card => card.key === 1)).toMatchObject({ cost: 1, damage: 5, upgrades: ['efficient'] })
    const played = act(discounts, fight, { type: 'play', key: 1 })
    expect(played.combat?.energy).toBe(0)
    expect(played.combat?.foes[0].hp).toBe(fight.combat!.foes[0].hp - 5)
    expect(hand.find(card => card.key === 2)?.preview).toMatchObject([{ kind: 'block', amount: 11 }])
  })

  it('zachowuje identyfikatory pozostałych kopii po usunięciu i nie dziedziczy ulepszeń przy wymianie', () => {
    const one = upgrade(offer(start(), 'one'), 0, 'honed')
    const reward = { kind: 'cards' as const, offers: ['strike', 'guard'] }
    const added = act(config, { ...one, phase: 'reward', reward }, { type: 'takeCard', card: 'strike' })
    const full = { ...added, phase: 'reward' as const, reward }
    const replaced = act(config, full, { type: 'takeCard', card: 'guard', replace: 0 })
    expect(replaced.deckState?.copies.map(copy => copy.key)).toEqual([5, 1, 2, 3, 4])
    expect(replaced.deckState?.copies[0].upgrades).toEqual([])
    const removal = { ...config, rules: { ...config.rules, deck: { ...config.rules.deck!, removeAfterBattle: 1 } } }
    const removed = act(removal, { ...added, phase: 'reward', reward }, { type: 'removeCard', index: 1 })
    expect(removed.deckState?.copies.map(copy => copy.key)).toEqual([0, 2, 3, 4])
    expect(removed.deckState?.copies[0].upgrades).toEqual(['honed'])
  })

  it('wybiera skuteczną kopię w planerze i rozważa zmianę kosztu oraz cenę w polityce wyprawy', () => {
    const upgraded = upgrade(offer(start(), 'one'), 1, 'honed')
    const fight = act(config, upgraded, { type: 'move', room: 'two' })
    fight.combat!.foes[0].hp = 8
    fight.combat!.energy = 1
    fight.combat!.hand.sort((a, b) => a.key - b.key)
    const choose = makeBot('balanced', 17)
    const context = (definition: Adventure, game: Game) => {
      const view = observe(definition, game)
      return { view, deck: view.copies.map(copy => copy.card), starters: [] }
    }
    expect(choose(context(config, fight))).toEqual({ type: 'play', key: 1 })

    const affordable = { ...config, rules: { ...config.rules, energy: 1 },
      cards: config.cards.map(card => card.id === 'guard' ? { ...card, cost: 2 } : card),
      upgrades: { ...rules, pool: rules.pool.filter(item => ['honed', 'efficient'].includes(item.id)) } }
    const ready = { ...start(), wins: 1, phase: 'reward' as const, reward: { kind: 'cards' as const, offers: ['strike'] } }
    const choice = act(affordable, ready, { type: 'skipReward' })
    expect(choose(context(affordable, choice))).toEqual({ type: 'upgradeCard', key: 2, upgrade: 'efficient' })
    expect(choose(context(affordable, { ...choice, gold: 0 }))).toEqual({ type: 'skipReward' })
  })

  it('odtwarza zatwierdzenie, zapis, ulepszoną rękę i starsze komendy bez biblioteki ulepszeń', async () => {
    let game = offer(start(), 'one')
    const recorder = recordReplay(config, game, { kind: 'player' })
    for (const action of [{ type: 'upgradeCard', key: 0, upgrade: 'honed' }, { type: 'move', room: 'two' }] satisfies Action[]) {
      game = act(config, game, action)
      recorder.append(action, game)
      game = JSON.parse(JSON.stringify(game))
    }
    const tape = await recorder.finish()
    expect((await replayCommands(tape)).game).toEqual(game)
    expect((await replayCommands({ ...tape, rulesVersion: 3 })).game).toEqual(game)
    const playback = await preparePlayback({ kind: 'original', data: tape, title: 'Próba ulepszenia' })
    expect(playback.views[2].combat?.hand.find(card => card.key === 0)?.upgrades).toEqual(['honed'])
    expect(playback.timeline[1].label).toContain('Cios +1')

    const historic = oldPumpsDefinition as unknown as Adventure
    const entry = createGame(historic, seeds)
    const recording = recordReplay(historic, entry, { kind: 'player' }, 'seeds')
    const action = { type: 'start', starter: 'mechanic' } as const
    recording.append(action, act(historic, entry, action))
    await expect(replayCommands({ ...await recording.finish(), rulesVersion: 2 })).resolves.toMatchObject({ step: 1 })
    await expect(replayCommands({ ...tape, rulesVersion: 2 })).rejects.toMatchObject({ step: 0 })
  })

  it('liczy okazje i zagrania ulepszonych kopii, a wyłączony wariant zachowuje harmonogram przy limicie zero', () => {
    const input = { adventure: pumps.id + '@' + pumps.version, name: '', trials: 1, seed: 830500, compare: true,
      strategy: 'balanced', combatPolicy: 'auto', expeditionPolicy: 'auto',
      overrides: { upgradesEnabled: 0, upgradeLimit: 1, upgradeFrequency: 2, upgradePrice: 1.5 } }
    const changes = validateExperiment(pumps, input).overrides
    expect(applyOverrides(pumps, changes).upgrades).toMatchObject({ enabled: false, limit: 1, everyWins: 2, price: 3 })
    expect(parameters(pumps).upgradeLimit.defaultValue).toBe(3)
    const scenario = { map: 830500, combat: 2377824373, bot: 571373983, strategy: 'balanced' } as const
    const enabled = run(pumps, scenario)
    const without = run(applyOverrides(pumps, { upgradeLimit: 0 }), scenario)
    expect(enabled.upgrades?.offered).toBeGreaterThan(1)
    expect(without.upgrades).toMatchObject({ offered: 0, spent: 0, applied: [] })
    expect(without.upgrades?.scheduled).toBe(enabled.upgrades?.scheduled)
    const stats = summarize([enabled]).upgrades!
    expect(stats.played).toBeGreaterThan(0)
    expect(stats.appearances).toBeGreaterThanOrEqual(stats.played)
    expect(stats.spent).toBe(stats.applied * rules.price)
    expect(stats.combinations.some(row => row.uses > 0 && row.upgrades.length > 0)).toBe(true)
  })
})
