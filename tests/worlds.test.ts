import fungus from '../adventures/mycelial-hollow.json'
import fortress from '../adventures/iron-keep.json'
import { describe, expect, it } from 'vitest'
import { act, createGame, observe } from '../src/engine/game'
import type { Adventure } from '../src/engine/types'
import { buildLayout } from '../src/generator/layout'
import { routesFrom } from '../src/generator/paths'
import { run, scenarios } from '../src/simulation/run'

const iron = fortress as unknown as Adventure
const hollow = fungus as unknown as Adventure

describe('dwa światy', () => {
  it('buduje odmienne topologie z tego samego seeda i wybiera odmienną zawartość', () => {
    for (let seed = 0; seed < 100; seed++) {
      const fortress = buildLayout(iron, seed)
      const mycelium = buildLayout(hollow, seed)
      const ironBoss = fortress.find(room => room.kind === 'boss')!
      const sporeBoss = mycelium.find(room => room.kind === 'boss')!
      expect(routesFrom(fortress, 'entry').get(ironBoss.id)!.length).toBeGreaterThanOrEqual(9)
      expect(routesFrom(mycelium, 'entry').get(sporeBoss.id)!.length).toBeLessThanOrEqual(7)
      expect(mycelium.some(room => room.enemies?.includes('tender') && room.enemies?.includes('sporeling'))).toBe(true)
      expect(mycelium.some(room => room.site === 'mycelial-knot')).toBe(true)
    }
    const boss = hollow.enemies.find(enemy => enemy.id === 'heart')!
    expect(boss.intents.some(intent => intent.kind === 'heal')).toBe(true)
    expect(boss.intents.some(intent => intent.kind === 'status' && intent.status === 'poison')).toBe(true)
    expect(boss.phase!.intents.some(intent => intent.kind === 'heal' || intent.kind === 'summon')).toBe(false)
    expect(iron.enemies.some(enemy => enemy.phase?.intents.some(intent => intent.kind === 'summon'))).toBe(true)
    expect(hollow.cards.some(card => card.effect === 'status' && card.status === 'poison' && card.target === 'all')).toBe(true)
    expect(hollow.theme).not.toEqual(iron.theme)
  })

  it('otwiera finał grzybni po odnalezieniu węzła bez wymagania wygranych walk', () => {
    const initial = createGame(hollow, { map: 5, combat: 11 })
    const issuer = initial.rooms.find(room => room.npc?.quest === 'knot')!
    const site = initial.rooms.find(room => room.site === 'mycelial-knot')!
    const started = act(hollow, initial, { type: 'start', starter: hollow.starters[0].id })
    const before = { ...started, roomId: issuer.id, visited: ['entry', issuer.id] }
    const active = act(hollow, before, { type: 'acceptQuest' })
    expect(observe(hollow, active).expedition?.gate).toBe(true)
    const paths = routesFrom(active.rooms, issuer.id)
    const parent = paths.get(site.id)!.at(-2)!
    const onPath = { ...active, roomId: parent.id, resolved: [...active.resolved, parent.id] }
    const discovered = act(hollow, onPath, { type: 'move', room: site.id })
    expect(discovered.wins).toBe(0)
    expect(observe(hollow, discovered).expedition?.gate).toBe(false)
  })

  it('strategia szybkiego finału podąża za śladem obowiązkowej misji poszukiwawczej', () => {
    const scenario = scenarios(12, 1, ['rush'])[0]
    const result = run(hollow, scenario)
    expect(result.quests.knot?.status).toBe('complete')
    expect(['win', 'defeat']).toContain(result.outcome)
    expect(result.reachedBoss).toBe(true)
  })

  it('rozbraja mechanizm bez wyposażenia i rozstrzyga pułapkę po jednej próbie', () => {
    const initial = createGame(iron, { map: 45, combat: 17 })
    const started = act(iron, initial, { type: 'start', starter: 'iron' })
    const trap = started.rooms.find(room => room.trap?.mechanism)!
    const arrived = act(iron, { ...started, roomId: trap.links[0] }, { type: 'move', room: trap.id })
    const mechanism = trap.trap!.mechanism!
    const safe = mechanism.safe === 0 ? 'part-0' : 'part-1'
    expect(observe(iron, arrived).expedition?.trapClue).toBe(mechanism.clue)
    const solved = act(iron, arrived, { type: 'trap', choice: safe })
    expect(solved).toMatchObject({ hp: arrived.hp, gold: arrived.gold })
    expect(solved.resolved).toContain(trap.id)
    const failed = act(iron, arrived, { type: 'trap', choice: safe === 'part-0' ? 'part-1' : 'part-0' })
    expect(failed.hp).toBe(arrived.hp - trap.trap!.damage)
    expect(act(iron, failed, { type: 'trap', choice: safe })).toBe(failed)
  })

  it('Skupienie zapobiega Osłabieniu lub usuwa je za energię raz na walkę', () => {
    const initialized = createGame(hollow, { map: 45, combat: 3 })
    const started = act(hollow, initialized, { type: 'start', starter: 'scythe' })
    expect(started.deck).toHaveLength(6)
    const nursery = started.rooms.find(room => room.enemies?.includes('tender'))!
    const fighting = act(hollow, { ...started, roomId: nursery.links[0] }, { type: 'move', room: nursery.id })
    expect(fighting.combat!.hand).toHaveLength(5)
    expect(act(hollow, fighting, { type: 'focus' })).toBe(fighting)

    const warned = act(hollow, fighting, { type: 'endTurn' })
    expect(observe(hollow, warned).combat?.focus.incomingWeak).toBe(true)
    const prepared = act(hollow, warned, { type: 'focus' })
    expect(prepared.combat).toMatchObject({ energy: 1, focus: 'prepared' })
    const continued = act(hollow, prepared, { type: 'endTurn' })
    expect(continued.combat?.effects.weak).toBeUndefined()
    expect(continued.combat?.focus).toBe('spent')
    expect(continued.log.at(-1)).toContain('Skupienie powstrzymuje Osłabienie')
    expect(act(hollow, continued, { type: 'focus' })).toBe(continued)

    const weakened = act(hollow, warned, { type: 'endTurn' })
    expect(weakened.combat?.effects.weak?.turns).toBe(1)
    const cleared = act(hollow, weakened, { type: 'focus' })
    expect(cleared.combat).toMatchObject({ energy: 1, focus: 'spent' })
    expect(cleared.combat?.effects.weak).toBeUndefined()
    expect(cleared.combat?.effects.poison).toEqual(weakened.combat?.effects.poison)
    const card = observe(hollow, cleared).combat!.hand.find(card => card.effect === 'attack' && card.cost <= 1)!
    const before = observe(hollow, weakened).combat!.hand.find(previous => previous.key === card.key)!
    expect(card.damage! - before.damage!).toBe(weakened.combat!.effects.weak!.amount)
    const hit = act(hollow, cleared, { type: 'play', key: card.key })
    expect(hit.log.at(-1)).toBe(`Zadajesz ${card.damage} obrażeń.`)
  })
})
