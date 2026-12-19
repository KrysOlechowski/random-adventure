import { describe, expect, it } from 'vitest'
import { applyOverrides, effectivePolicies, parameters, validateExperiment } from '../balance-lab/experiment'
import { act, createGame, observe } from '../src/engine/game'
import { startCombat } from '../src/engine/combat'
import { intentSteps } from '../src/engine/effects'
import type { Adventure, Game, Room } from '../src/engine/types'
import { makeBot } from '../src/simulation/bot'
import { run, scenarios } from '../src/simulation/run'
import { planTurn } from '../src/simulation/turn-planner'
import { defaultAdventure } from '../src/worlds'
import { fixedAdventure } from './fixtures/adventure'

const payload = {
  adventure: `${defaultAdventure.id}@${defaultAdventure.version}`, trials: 4, seed: 830500, name: '', compare: true,
  strategy: 'balanced', combatPolicy: 'auto', expeditionPolicy: 'auto', overrides: {},
}
const seeds = { map: 45, combat: 17 }
const modifiers = { bossHp: 0, enemyAttack: 0, startBlock: 0 }
const context = (config: Adventure, game: Game) => ({ view: observe(config, game),
  deck: game.deck.map(id => config.cards.find(card => card.id === id)!), starters: [] })

function combat(config: Adventure, room: Room, deck: string[]) {
  const state = { ...createGame(config, seeds), deck, roomId: room.id, phase: 'combat' as const }
  return { ...state, ...startCombat(config, state, room, modifiers) }
}

describe('lokalne eksperymenty', () => {
  it('odrzuca nieprawidłowe typy, kroki, polityki i seedy oraz korzysta z domyślnych wartości wyprawy', () => {
    const base = defaultAdventure
    const defaults = parameters(base)
    expect(defaults.health.defaultValue).toBe(base.rules.hp)
    expect(defaults.healCost.defaultValue).toBe(base.expedition?.merchant?.stock.find(offer => offer.kind === 'heal')?.price)
    for (const changes of [{ trials: 513 }, { seed: 0xffffffff }, { seed: '1' },
      { overrides: { health: 1.5 } }, { overrides: { rewardGold: 1.013 } }, { overrides: { unknown: 5 } },
      { strategy: 'human' }, { compare: 'true' }]) {
      expect(() => validateExperiment(base, { ...payload, ...changes })).toThrow()
    }
    const input = validateExperiment(base, { ...payload, overrides: { rewardGold: 1.2500000000001, health: base.rules.hp } })
    expect(input.overrides).toEqual({ rewardGold: 1.25 })
    expect(effectivePolicies(input)).toEqual({ combatPolicy: 'planner', expeditionPolicy: 'competent' })
  })

  it('odtwarza domyślne wyniki runnera po resecie i izoluje konfiguracje', () => {
    const base = defaultAdventure
    const original = structuredClone(base)
    const input = validateExperiment(base, payload)
    const plan = scenarios(input.seed, input.trials, [input.strategy]).map(scenario => ({ ...scenario, ...effectivePolicies(input) }))
    const before = plan.map(scenario => run(base, scenario))
    run(applyOverrides(base, { energy: 4, enemyAttack: 1.5, startingGold: 40 }), plan[0])
    run(applyOverrides(base, { healCost: 1, bossHp: 0.5 }), plan[0])
    const reset = validateExperiment(base, { ...payload, overrides: { energy: base.rules.energy, rewardGold: 1 } })
    expect(reset.overrides).toEqual({})
    expect(plan.map(scenario => run(applyOverrides(base, reset.overrides), scenario))).toEqual(before)
    expect(base).toEqual(original)
  })

  it('wypłaca przeliczone złoto przez silnik po rzeczywistym zwycięstwie', () => {
    const base = defaultAdventure
    const variant = applyOverrides(base, { rewardGold: 2 })
    for (const config of [base, variant]) {
      const room = createGame(config, seeds).rooms.find(room => room.kind === 'battle')!
      const game = combat(config, room, ['shear'])
      const weakened = { ...game, combat: { ...game.combat, foes: game.combat.foes.map(foe => ({ ...foe, hp: 1 })) } }
      const after = act(config, weakened, { type: 'play', key: 0 })
      expect(after.reward).toMatchObject({ kind: 'cards', battleGold: game.combat.gold })
      expect(after.gold - game.gold).toBe(game.combat.gold)
      const normalGold = game.combat.foes.reduce((sum, foe) => sum + base.enemies.find(enemy => enemy.id === foe.enemy.id)!.gold, 0)
      expect(game.combat.gold).toBe(normalGold * (config === variant ? 2 : 1))
    }
  })

  it('zmienia legalność zakupu, wycenę kompetentnego bota i kwotę obciążenia', () => {
    const base: Adventure = { ...fixedAdventure, rules: { ...fixedAdventure.rules, deck: { min: 3, rewards: fixedAdventure.cards.map(card => card.id) } }, expedition: { quests: [], merchant: { afterWins: [],
      stock: [{ id: 'aid', kind: 'heal', amount: 10, price: 8 }] } } }
    const cheap = applyOverrides(base, { merchantPrice: 0.5 })
    const expensive = applyOverrides(base, { merchantPrice: 2 })
    const override = applyOverrides(base, { merchantPrice: 2, healCost: 1 })
    const game = act(base, createGame(base, seeds), { type: 'start', starter: base.starters[0].id })
    const atShop = { ...game, hp: 5, gold: 9, world: { quests: {}, modifiers: [], merchant: { roomId: game.roomId, bought: [] } } }
    const buy = { type: 'visitShop', offer: 'aid' } as const
    const decide = (config: Adventure) => makeBot('balanced', 17, { expeditionPolicy: 'competent' })(context(config, atShop))
    expect(observe(cheap, atShop).expedition?.merchant?.offers[0]).toMatchObject({ price: 4, allowed: true })
    expect(decide(cheap)).toEqual(buy)
    expect(act(cheap, atShop, buy)).toMatchObject({ gold: 5, hp: 15 })
    expect(observe(expensive, atShop).expedition?.merchant?.offers[0]).toMatchObject({ price: 16, allowed: false })
    expect(decide(expensive)?.type).toBe('move')
    expect(act(expensive, atShop, buy)).toBe(atShop)
    expect(act(override, atShop, buy)).toMatchObject({ gold: 8, hp: 15 })
  })

  it('podaje zmienioną energię i dobór silnikowi, a planerowi udostępnia legalne zagrania', () => {
    const base = defaultAdventure
    const variant = applyOverrides(base, { energy: 1, draw: 2, openingDraw: 2 })
    for (const config of [base, variant]) {
      const room = createGame(config, seeds).rooms.find(room => room.kind === 'battle')!
      const game = combat(config, room, ['lever', 'lever', 'lever'])
      const { view, deck } = context(config, game)
      const action = { type: 'play', key: game.combat.hand[0].key } as const
      expect(view.combat?.energy).toBe(config.rules.energy)
      if (config === variant) {
        expect(game.combat.hand).toHaveLength(2)
        expect(act(config, game, action)).toBe(game)
        expect(planTurn(view, deck).action.type).toBe('endTurn')
        expect(act(config, game, { type: 'endTurn' }).combat?.hand).toHaveLength(2)
      } else {
        expect(act(config, game, action)).not.toBe(game)
        expect(planTurn(view, deck).action.type).toBe('play')
      }
    }
  })

  it('skaluje PŻ i obrażenia tylko odpowiedniej grupy, włącznie z drugą fazą bossa', () => {
    const base = defaultAdventure
    const variant = applyOverrides(base, { bossHp: 2, bossAttack: 2, enemyAttack: 0.5 })
    const rooms = createGame(base, seeds).rooms
    for (const kind of ['battle', 'boss'] as const) {
      const room = rooms.find(room => room.kind === kind)!
      const start = combat(base, room, ['shear'])
      const modified = combat(variant, room, ['shear'])
      expect(modified.combat.foes.map(foe => foe.hp)).toEqual(start.combat.foes.map(foe => foe.hp * (kind === 'boss' ? 2 : 1)))
      const damage = (config: Adventure, game: Game) => 100 - act(config, { ...game, hp: 100 }, { type: 'endTurn' }).hp
      expect(damage(variant, modified)).toBe(kind === 'boss' ? damage(base, start) * 2 :
        start.combat.foes.reduce((sum, foe) => {
          const intent = foe.enemy.intents[0]
          return sum + intentSteps(intent).reduce((total, step) => total + (step.kind === 'attack' && step.target === 'hero'
            ? Math.round(step.amount / 2) * (step.hits ?? 1) : 0), 0)
        }, 0))
    }
    const definition = base.enemies.find(enemy => enemy.phase)!
    const boss = variant.enemies.find(enemy => enemy.id === definition.id)!
    expect(boss.phase?.atHp).toBe(definition.phase!.atHp * 2)
    const attacks = (enemy: typeof boss) => enemy.phase!.intents.flatMap(intent => intentSteps(intent))
      .flatMap(step => step.kind === 'attack' ? [step.amount] : [])
    expect(attacks(boss)).toEqual(attacks(definition).map(amount => amount * 2))
  })
})
