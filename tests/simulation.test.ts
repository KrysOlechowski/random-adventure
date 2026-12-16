import { describe, expect, it } from 'vitest'
import definition from '../adventures/legacy/iron-keep-v4.json'
import { createGame, observe } from '../src/engine/game'
import { makeBot } from '../src/simulation/bot'
import { balance, settingsFrom } from '../src/simulation/balance'
import { fixedDeckSize, run, scenarios } from '../src/simulation/run'
import { neutral, tuneAdventure } from '../src/simulation/tuning'
import { buildLayout } from '../src/generator/layout'
import { resourceRisks } from '../src/validation/rewards'
import type { Adventure } from '../src/engine/types'
import type { TraceEntry } from '../src/simulation/types'

const adventure = definition as unknown as Adventure

describe('symulacje', () => {
  it('odtwarza bota i działania z tych samych trzech seedów', () => {
    const [scenario] = scenarios(45, 1)
    const trace: TraceEntry[] = []
    const first = run(adventure, scenario, entry => trace.push(entry))
    const replay: TraceEntry[] = []
    expect(run(adventure, scenario, entry => replay.push(entry))).toEqual(first)
    expect(replay).toEqual(trace)
    expect(trace.length).toBe(first.steps)
    expect(['win', 'defeat']).toContain(first.outcome)
    expect(first.gold.left).toBe(adventure.rules.gold + first.gold.earned - first.gold.spent)
  })

  it('potrafi wybrać ruch z obserwacji bez ukrytych komnat i przyszłych kart', () => {
    const game = createGame(adventure, { map: 45, combat: 17 })
    const view = observe(adventure, { ...game, phase: 'map' })
    expect(view.map.filter(room => !room.current).every(room => room.kind === null)).toBe(true)
    const context = { view, deck: [], starters: [] }
    const choice = makeBot('balanced', 17)(context)
    expect(choice?.type).toBe('move')
    expect(view.map.find(room => choice?.type === 'move' && room.id === choice.room)?.reachable).toBe(true)
    expect(view).not.toHaveProperty('rooms')
    expect(view).not.toHaveProperty('rng')
  })

  it('porównuje legalne talie 3–5 z identycznym seedem mapy i walki', () => {
    const [scenario] = scenarios(17, 1)
    const shapes = ([3, 4, 5] as const).map(deckSize => {
      const variant = fixedDeckSize(adventure, deckSize)
      expect(variant.starters.every(starter => starter.cards.length === deckSize)).toBe(true)
      expect(variant.rules.deck).toMatchObject({ min: deckSize, max: deckSize })
      const result = run(adventure, { ...scenario, deckSize })
      expect(result.deck).toBe(deckSize)
      return buildLayout(variant, scenario.map)
    })
    expect(shapes[0]).toEqual(shapes[1])
    expect(shapes[1]).toEqual(shapes[2])
  })

  it('odrzuca nielimitowane dobieranie i energię przed rozpoczęciem symulacji', () => {
    const invalid = { ...adventure, cards: adventure.cards.map(card =>
      ['energy', 'draw'].includes(card.effect) ? { ...card, uses: undefined } : card) }
    expect(resourceRisks(invalid).sort()).toEqual(['plan', 'rush'])
    expect(() => buildLayout(invalid, 45)).toThrow('Nielimitowane odnawianie zasobów')
  })
})

describe('balansowanie', () => {
  it('nie modyfikuje świata wejściowego i zachowuje mechanikę bossa', () => {
    const tuned = tuneAdventure(adventure, { ...neutral, enemyHp: 1.2, attack: 2, price: .9, cards: .9, events: -1 })
    expect(tuned.version).toBe(adventure.version + 1)
    const boss = tuned.enemies.find(enemy => enemy.id === 'chief')!
    expect(boss.phase?.intents.map(intent => intent.kind)).toEqual(adventure.enemies.find(enemy => enemy.id === 'chief')?.phase?.intents.map(intent => intent.kind))
    expect(tuned.generation?.counts.event).toEqual([1, 1])
    expect(adventure.generation?.counts.event).toEqual([1, 2])
    expect(tuned.expedition?.merchant?.stock[0].price).toBe(11)
    expect(tuned.cards.find(card => card.id === 'rush')?.uses).toBe(1)
    expect(() => buildLayout(tuned, 11)).not.toThrow()
  })

  it('kończy po ustalonym limicie, raportuje wyniki na nowych seedach i nie stroi do losowych decyzji', () => {
    const settings = settingsFrom({ trainRuns: 7, holdoutRuns: 7, deckRuns: 6, maxIterations: 1, validationSeeds: 2,
      winRate: [.4, .6], purchases: [0, 10], maxDeckGap: 1 })
    const { report, details } = balance(adventure, settings)
    expect(details.iterations).toHaveLength(1)
    expect(report.simulations).toBe(32)
    expect(report.sample.training).toBe(7)
    expect(report.sample.holdout).toBe(7)
    expect(report.byStrategy.random.simulations).toBe(1)
    expect(report.baseline.simulations).toBe(7)
    expect(report.resourceCheck).toEqual({ boundedEnergyDrawAndHealing: true, cycles: 0 })
    expect(() => balance(adventure, { ...settings, holdoutSeed: settings.trainSeed })).toThrow('muszą być rozłączne')
  })
})
