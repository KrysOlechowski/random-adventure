import previousDefinition from '../adventures/legacy/sluice-below-v5.json'
import definition from '../adventures/sluice-below.json'
import { searchAdventure } from './fixtures/adventure'
import { describe, expect, it } from 'vitest'
import { act, createGame, observe } from '../src/engine/game'
import type { Adventure } from '../src/engine/types'
import { buildLayout } from '../src/generator/layout'
import { routesFrom } from '../src/generator/paths'
import { run, scenarios } from '../src/simulation/run'

const pumps = definition as unknown as Adventure

describe('konfiguracje wypraw', () => {
  it('buduje odmienne topologie z tego samego seeda', () => {
    for (let seed = 0; seed < 100; seed++) {
      const fixture = buildLayout(searchAdventure, seed)
      const station = buildLayout(pumps, seed)
      const fixtureBoss = fixture.find(room => room.kind === 'boss')!
      const pumpBoss = station.find(room => room.kind === 'boss')!
      expect(routesFrom(fixture, 'entry').get(fixtureBoss.id)!.length).toBeLessThanOrEqual(10)
      expect(routesFrom(station, 'entry').get(pumpBoss.id)!.length).toBeGreaterThanOrEqual(12)
      expect(fixture.some(room => room.site === 'cache')).toBe(true)
      expect(station.some(room => room.enemies?.length === 2)).toBe(true)
    }
  })

  it('otwiera finał po odnalezieniu celu bez wymagania wygranych walk', () => {
    const initial = createGame(searchAdventure, { map: 5, combat: 11 })
    const issuer = initial.rooms.find(room => room.npc?.quest === 'seal')!
    const site = initial.rooms.find(room => room.site === 'cache')!
    const started = act(searchAdventure, initial, { type: 'start', starter: searchAdventure.starters[0].id })
    const before = { ...started, roomId: issuer.id, visited: ['entry', issuer.id] }
    const active = act(searchAdventure, before, { type: 'acceptQuest' })
    expect(observe(searchAdventure, active).expedition?.gate).toBe(true)
    const paths = routesFrom(active.rooms, issuer.id)
    const parent = paths.get(site.id)!.at(-2)!
    const onPath = { ...active, roomId: parent.id, resolved: [...active.resolved, parent.id] }
    const discovered = act(searchAdventure, onPath, { type: 'move', room: site.id })
    expect(discovered.wins).toBe(0)
    expect(observe(searchAdventure, discovered).expedition?.gate).toBe(false)
  })

  it('strategia szybkiego finału podąża za śladem obowiązkowej misji poszukiwawczej', () => {
    const scenario = scenarios(0, 1, ['rush'])[0]
    const result = run(searchAdventure, scenario)
    expect(result.quests.seal?.status).toBe('complete')
    expect(['win', 'defeat']).toContain(result.outcome)
    expect(result.reachedBoss).toBe(true)
  })

  it('rozbraja mechanizm bez wyposażenia i rozstrzyga pułapkę po jednej próbie', () => {
    const initial = createGame(pumps, { map: 45, combat: 17 })
    const started = act(pumps, initial, { type: 'start', starter: 'keeper' })
    const trap = started.rooms.find(room => room.trap?.mechanism)!
    const arrived = act(pumps, { ...started, roomId: trap.links[0] }, { type: 'move', room: trap.id })
    const mechanism = trap.trap!.mechanism!
    const safe = mechanism.safe === 0 ? 'part-0' : 'part-1'
    expect(observe(pumps, arrived).expedition?.trapClue).toBe(mechanism.clue)
    const solved = act(pumps, arrived, { type: 'trap', choice: safe })
    expect(solved).toMatchObject({ hp: arrived.hp, gold: arrived.gold })
    expect(solved.resolved).toContain(trap.id)
    const failed = act(pumps, arrived, { type: 'trap', choice: safe === 'part-0' ? 'part-1' : 'part-0' })
    expect(failed.hp).toBe(arrived.hp - trap.trap!.damage)
    expect(act(pumps, failed, { type: 'trap', choice: safe })).toBe(failed)
  })

  it('Skupienie zapobiega Osłabieniu lub usuwa je za energię raz na walkę', () => {
    const previous = previousDefinition as unknown as Adventure
    const initialized = createGame(previous, { map: 45, combat: 3 })
    const started = act(previous, initialized, { type: 'start', starter: 'mechanic' })
    expect(started.deck).toHaveLength(10)
    const room = started.rooms.find(room => room.enemies?.includes('seal'))!
    const fighting = act(previous, { ...started, roomId: room.links[0], resolved: [...started.resolved, room.links[0]] },
    { type: 'move', room: room.id })
    expect(fighting.combat!.hand).toHaveLength(5)
    expect(act(previous, fighting, { type: 'focus' })).toBe(fighting)

    const warned = act(previous, act(previous, fighting, { type: 'endTurn' }), { type: 'endTurn' })
    expect(observe(previous, warned).combat?.focus.incomingWeak).toBe(true)
    const prepared = act(previous, warned, { type: 'focus' })
    expect(prepared.combat).toMatchObject({ energy: 1, focus: 'prepared' })
    const continued = act(previous, prepared, { type: 'endTurn' })
    expect(continued.combat?.effects.weak).toBeUndefined()
    expect(continued.combat?.focus).toBe('spent')
    expect(continued.log.at(-1)).toContain('Skupienie powstrzymuje Osłabienie')
    expect(act(previous, continued, { type: 'focus' })).toBe(continued)

    const weakened = act(previous, warned, { type: 'endTurn' })
    expect(weakened.combat?.effects.weak?.turns).toBe(1)
    const cleared = act(previous, weakened, { type: 'focus' })
    expect(cleared.combat).toMatchObject({ energy: 1, focus: 'spent' })
    expect(cleared.combat?.effects.weak).toBeUndefined()
    expect(cleared.combat?.effects.poison).toEqual(weakened.combat?.effects.poison)
    const card = observe(previous, cleared).combat!.hand.find(card => card.effect === 'attack' && card.cost <= 1)!
    const before = observe(previous, weakened).combat!.hand.find(previous => previous.key === card.key)!
    expect(card.damage! - before.damage!).toBe(weakened.combat!.effects.weak!.amount)
    const hit = act(previous, cleared, { type: 'play', key: card.key })
    expect(cleared.combat!.foes[0].hp - hit.combat!.foes[0].hp).toBe(card.damage)
  })
})
