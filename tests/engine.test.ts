import { describe, expect, it } from 'vitest'
import definition from '../adventures/legacy/iron-keep-v1.json'
import { act, createGame, observe } from '../src/engine/game'
import type { Action, Adventure } from '../src/engine/types'

const adventure = definition as Adventure
const seeds = { map: 45, combat: 17 }
const start: Action = { type: 'start', starter: 'scout' }
const guardroom: Action = { type: 'move', room: 'guardroom' }
const run = (...actions: Action[]) => actions.reduce((game, action) => act(adventure, game, action), createGame(adventure, seeds))

describe('wyprawa', () => {
  it('odtwarza stan z seedów i komend, bez ujawniania zawartości sąsiadów najpierw', () => {
    const view = observe(adventure, run(start))
    expect(view.map.map(room => room.id).sort()).toEqual(['camp', 'entry', 'guardroom'])
    expect(view.map.find(room => room.id === 'guardroom')).toMatchObject({ kind: null, reachable: true, links: ['entry'] })
    const combat = run(start, guardroom)
    expect(combat).toEqual(run(start, guardroom))
    expect(combat.combat?.hand).toHaveLength(3)
    const changedMap = act(adventure, act(adventure, createGame(adventure, { ...seeds, map: 93 }), start), guardroom)
    expect(changedMap.combat).toEqual(combat.combat)
    expect(observe(adventure, combat).combat).not.toHaveProperty('draw')
  })

  it('odrzuca ruch bez połączenia, blokuje wyjście z walki i nie nalicza ponownie zagrożenia', () => {
    const initial = run(start)
    expect(act(adventure, initial, { type: 'move', room: 'throne' })).toBe(initial)
    const combat = run(start, guardroom)
    expect(act(adventure, combat, { type: 'move', room: 'entry' })).toBe(combat)
    const back = run(start, { type: 'move', room: 'camp' }, { type: 'move', room: 'entry' })
    expect(observe(adventure, back).threat).toBe(1)
  })

  it('blokuje obrażenia, odnawia energię i przenosi niewykorzystane karty', () => {
    const game = run(start, guardroom, { type: 'endTurn' })
    const guard = game.combat!.hand.find(card => card.cardId === 'guard')!
    const blocked = act(adventure, game, { type: 'play', key: guard.key })
    expect(blocked.combat).toMatchObject({ block: 7, energy: 1 })
    expect(act(adventure, blocked, { type: 'play', key: guard.key })).toBe(blocked)
    const next = act(adventure, blocked, { type: 'endTurn' })
    expect(next.hp).toBe(35)
    expect(next.combat).toMatchObject({ turn: 3, block: 0, energy: 2 })
    expect(observe(adventure, next).combat?.foes[0].intent).toEqual({ kind: 'block', amount: 4 })
    expect(next.combat?.hand).toHaveLength(3)
  })

  it('trzyma wyczerpaną kartę w odrzuconych i zużywa odpoczynek raz', () => {
    let game = run(start, guardroom)
    let salve = game.combat!.hand.find(card => card.cardId === 'salve')
    while (!salve && game.combat) {
      game = act(adventure, game, { type: 'endTurn' })
      salve = game.combat?.hand.find(card => card.cardId === 'salve')
    }
    expect(salve).toBeDefined()
    game = act(adventure, game, { type: 'play', key: salve!.key })
    for (let i = 0; i < 3; i++) {
      game = act(adventure, game, { type: 'endTurn' })
      expect(game.combat!.hand.some(card => card.cardId === 'salve')).toBe(false)
      expect(game.combat!.discard).toContainEqual({ cardId: 'salve', key: salve!.key, used: 1 })
    }
    const camp = { ...run(start, { type: 'move', room: 'camp' }), hp: 15 }
    const rested = act(adventure, camp, { type: 'rest' })
    expect(rested.hp).toBe(27)
    expect(act(adventure, rested, { type: 'rest' })).toBe(rested)
  })

  it('kończy wyprawę po śmierci bohatera', () => {
    let game = run(start, guardroom)
    for (let i = 0; i < 20 && game.phase === 'combat'; i++) game = act(adventure, game, { type: 'endTurn' })
    expect(game).toMatchObject({ phase: 'defeat', hp: 0, combat: null })
    expect(act(adventure, game, start)).toBe(game)
  })
})
