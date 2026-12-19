import { describe, expect, it } from 'vitest'
import { act, observe } from '../src/engine/game'
import type { Game } from '../src/engine/types'
import { createCombatAudit } from '../src/simulation/diagnostics/combat'
import { adventure, avoidableDefeat, winningActions } from './fixtures/avoidable-defeat'

describe('niezależna diagnoza walki', () => {
  it('wykazuje pominiętą wygraną i możliwe do uniknięcia zgony przed dobieraniem', () => {
    const initial = avoidableDefeat()
    const result = createCombatAudit(adventure).assess(initial, [{ type: 'play', key: 2 }, { type: 'endTurn' }])
    expect(result.certifiedError).toBe(true)
    const witness = result.proofs.win!
    const won = witness.actions.reduce((game, action) => act(adventure, game, action), initial)
    expect(won.hp).toBe(3)
    expect(won.combat).toBeNull()
    expect(result.proofs.survive).toBeDefined()
    expect(createCombatAudit(adventure).assess(initial, winningActions).certifiedError).toBe(false)
  })

  it('odróżnia niepotrzebną obronę od utraty zdrowia', () => {
    const game = avoidableDefeat()
    const combat = game.combat!
    const make = (attack: number): Game => ({ ...game, hp: 30, combat: { ...combat,
      foes: [{ ...combat.foes[0], enemy: { ...combat.foes[0].enemy, intents: [{ kind: 'attack', amount: attack }] } }],
    } })
    const audit = createCombatAudit(adventure)
    const facingAttack = make(4)
    facingAttack.combat!.hand = [{ cardId: 'brace', key: 3, used: 0 }]
    const blocked = audit.assess(facingAttack, [{ type: 'endTurn' }])
    expect(blocked.proofs.health?.end.hp).toBe(30)
    const proved = audit.assess(make(0), [{ type: 'play', key: 2 }, { type: 'endTurn' }])
    // Brass has counterattack. Even an attack for zero can trigger it.
    expect(proved.redundantBlock).toBe(0)
    const innocent = make(0)
    innocent.combat!.hand = [{ cardId: 'brace', key: 3, used: 0 }]
    expect(audit.assess(innocent, [{ type: 'play', key: 3 }, { type: 'endTurn' }]).redundantBlock).toBe(1)
  })

  it('wstrzymuje ocenę przed losowym doborem niezależnie od wyniku i weryfikuje ujawniony sufiks', () => {
    const game = avoidableDefeat()
    const state: Game = { ...game, deck: ['meter', 'shear', 'joint', 'brace'], combat: { ...game.combat!,
      hand: [{ cardId: 'meter', key: 3, used: 0 }],
      draw: [{ cardId: 'shear', key: 0, used: 0 }, { cardId: 'joint', key: 1, used: 0 }, { cardId: 'brace', key: 2, used: 0 }],
    } }
    const other = { ...state, rng: 91, combat: { ...state.combat!, draw: [...state.combat!.draw].reverse() } }
    expect(observe(adventure, other)).toEqual(observe(adventure, state))
    const draw = { type: 'play', key: 3 } as const
    const audit = createCombatAudit(adventure)
    for (const snapshot of [state, other]) {
      const result = audit.assess(snapshot, [draw])
      expect(result.actual).toEqual({ stop: 'draw' })
      expect(result.certifiedError).toBe(false)
      expect(result.cut).toContain('draw')
    }
    const revealed = act(adventure, state, draw)
    expect(audit.assess(revealed, winningActions)).toMatchObject({ actual: { end: { won: true } }, certifiedError: false })
  })

  it('odnotowuje zmianę fazy i wyczerpanie budżetu jako granice pokrycia', () => {
    const game = avoidableDefeat()
    const foe = game.combat!.foes[0]
    const state: Game = { ...game, combat: { ...game.combat!, foes: [
      { ...foe, enemy: { ...foe.enemy, phase: { atHp: 5, intents: [{ kind: 'block', amount: 5 }] } } },
    ] } }
    const result = createCombatAudit(adventure).assess(state, [{ type: 'play', key: 0 }])
    expect(result.actual).toEqual({ stop: 'phase' })
    expect(result.certifiedError).toBe(false)
    expect(createCombatAudit(adventure, 1).assess(game, winningActions).limited).toBe(true)
  })

  it('wskazuje zły cel, zachowując zagraną kartę i kolejność komend', () => {
    const game = avoidableDefeat()
    const foe = game.combat!.foes[0]
    game.combat!.foes = [
      { ...foe, hp: 4, enemy: { ...foe.enemy, intents: [{ kind: 'block', amount: 1 }] } },
      { ...foe, key: 1, hp: 6 },
    ]
    const result = createCombatAudit(adventure).assess(game, [{ type: 'play', key: 0 }, { type: 'endTurn' }])
    expect(result.proofs.target?.actions).toEqual([{ type: 'target', key: 1 }, { type: 'play', key: 0 }, { type: 'endTurn' }])
  })

  it('wskazuje lepszą kolejność dla tej samej pary kart', () => {
    const game = avoidableDefeat()
    game.combat!.foes[0].hp = 8
    game.combat!.hand[1].cardId = 'gauge'
    const audit = createCombatAudit(adventure)
    const result = audit.assess(game, [{ type: 'play', key: 0 }, { type: 'play', key: 1 }, { type: 'endTurn' }])
    expect(result.proofs.order?.actions).toEqual([{ type: 'play', key: 1 }, { type: 'play', key: 0 }])
  })
})
