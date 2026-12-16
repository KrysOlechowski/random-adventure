import { describe, expect, it } from 'vitest'
import definition from '../adventures/legacy/iron-keep-v2.json'
import { act, createGame, observe } from '../src/engine/game'
import { threatAt } from '../src/engine/threat'
import type { Adventure, Room } from '../src/engine/types'
import { buildLayout } from '../src/generator/layout'
import { layoutBudget, validateLayout } from '../src/validation/layout'

const adventure = definition as unknown as Adventure

describe('proceduralna mapa', () => {
  it('odtwarza mapę niezależnie od seeda walki i realizuje różne budżety', () => {
    const rooms = buildLayout(adventure, 45)
    expect(createGame(adventure, { map: 45, combat: 1 }).rooms).toEqual(rooms)
    expect(createGame(adventure, { map: 45, combat: 53 }).rooms).toEqual(rooms)
    const sizes = new Set<number>()
    const shapes = new Set<string>()
    for (let seed = 0; seed < 100; seed++) {
      const layout = buildLayout(adventure, seed)
      const budget = layoutBudget(adventure, layout)
      sizes.add(budget.rooms)
      shapes.add(layout.map(({ x, y }) => `${x},${y}`).join(';'))
      expect(budget.battles).toBeGreaterThanOrEqual(7)
      expect(budget.battles).toBeLessThanOrEqual(9)
      expect(budget.gold).toBeGreaterThanOrEqual(budget.battles * 9)
      expect(budget.gold).toBeLessThanOrEqual(budget.battles * 12)
      expect(budget.healing).toBe(budget.rests * 14)
    }
    expect([...sizes].sort()).toEqual([18, 19, 20, 21, 22])
    expect(shapes.size).toBeGreaterThan(90)
  })

  it('odrzuca przerwane przejście, izolowaną komnatę i brak dojścia do bossa', () => {
    const layout = buildLayout(adventure, 45)
    const boss = layout.find(room => room.kind === 'boss')!
    const neighbor = layout.find(room => room.id === boss.links[0])!
    const noReturn = layout.map(room => room.id === neighbor.id ? { ...room, links: room.links.filter(id => id !== boss.id) } : room)
    expect(validateLayout(adventure, noReturn)).toContainEqual(expect.stringContaining('Nieprawidłowe przejście'))
    const isolated = noReturn.map(room => room.id === boss.id ? { ...room, links: [] } : room)
    expect(validateLayout(adventure, isolated)).toEqual(expect.arrayContaining([
      'Mapa zawiera odizolowane komnaty.',
      'Finał wymaga osiągalnej komnaty końcowej.',
    ]))
    const invalid = { ...adventure, generation: { ...adventure.generation!, size: [18, 22], mainPath: [18, 18] } } as Adventure
    expect(() => buildLayout(invalid, 10)).toThrow('Budżet walk, odpoczynków i skrzyń')
  })

  it('wykrywa brak odpoczynku na trasie, mimo tego samego budżetu sumarycznego', () => {
    const layout = buildLayout(adventure, 45)
    function route(room: Room, previous?: string): Room[] {
      if (room.kind === 'boss') return [room]
      for (const id of room.links.filter(id => id !== previous)) {
        const path = route(layout.find(candidate => candidate.id === id)!, room.id)
        if (path.length) return [room, ...path]
      }
      return []
    }
    const path = route(layout.find(room => room.kind === 'entrance')!)
    const rest = path.find(room => room.kind === 'rest')!
    const side = layout.find(room => !path.includes(room) && room.kind === 'empty')!
    const swap = layout.map(room => room.id === rest.id ? { ...room, kind: 'empty' as const, heal: undefined }
      : room.id === side.id ? { ...room, kind: 'rest' as const, heal: rest.heal } : room)
    expect(layoutBudget(adventure, swap)).toEqual(layoutBudget(adventure, layout))
    expect(validateLayout(adventure, swap)).toContain('Brak wymaganych komnat na drodze do finału.')
  })
})

describe('zagrożenie', () => {
  it('nalicza progi w odkrytych komnatach z ograniczeniem', () => {
    expect(threatAt(adventure, 4)).toEqual({ hpPercent: 0, attack: 0 })
    expect(threatAt(adventure, 5)).toEqual({ hpPercent: 10, attack: 0 })
    expect(threatAt(adventure, 10)).toEqual({ hpPercent: 20, attack: 1 })
    expect(threatAt(adventure, 45)).toEqual({ hpPercent: 30, attack: 2 })
  })

  it('skaluje nowych przeciwników przy wejściu, bez wzrostu przy powrocie i bez premii dla bossa', () => {
    const baseGame = act(adventure, createGame(adventure, { map: 45, combat: 17 }), { type: 'start', starter: 'scout' })
    const room = baseGame.rooms.find(room => room.kind === 'battle' && room.enemy === 'sentry')!
    const boss = baseGame.rooms.find(room => room.kind === 'boss')!
    const alreadySeen = baseGame.rooms.filter(candidate => candidate.id !== room.id && candidate.id !== boss.id).slice(0, 10).map(room => room.id)
    const prepared = { ...baseGame, roomId: room.links[0], visited: alreadySeen }
    const battle = act(adventure, prepared, { type: 'move', room: room.id })
    expect(battle.combat).toMatchObject({ foes: [{ hp: 19, enemy: { intents: [{ kind: 'attack', amount: 6 }, expect.anything(), expect.anything()] } }] })
    expect(battle.combat?.foes[0].enemy.intents[2]).toEqual({ kind: 'block', amount: 4 })
    expect(observe(adventure, battle).threat).toBe(10)
    const resolved = { ...prepared, visited: [...alreadySeen, room.id], resolved: [room.id] }
    const revisit = act(adventure, resolved, { type: 'move', room: room.id })
    expect(revisit.combat).toBeNull()
    expect(observe(adventure, revisit).threat).toBe(10)
    const final = act(adventure, { ...prepared, roomId: boss.links[0] }, { type: 'move', room: boss.id })
    expect(final.combat).toMatchObject({ foes: [{ hp: 34 }] })
  })
})
