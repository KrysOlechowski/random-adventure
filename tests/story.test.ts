import { describe, expect, it } from 'vitest'
import pumpDefinition from '../adventures/sluice-below.json'
import { act, createGame, observe } from '../src/engine/game'
import type { Adventure, Game } from '../src/engine/types'
import { buildLayout } from '../src/generator/layout'
import { routesFrom } from '../src/generator/paths'

const pumps = pumpDefinition as unknown as Adventure
const story = pumps.expedition!.story!

describe('rozdziały wyprawy', () => {
  it('umieszcza rozdziały na trasie o wymaganej długości dla różnych seedów', () => {
    for (let seed = 0; seed < 100; seed++) {
      const rooms = buildLayout(pumps, seed)
      const boss = rooms.find(room => room.kind === 'boss')!
      const route = routesFrom(rooms, 'entry').get(boss.id)!
      expect(route).toHaveLength(27)
      expect(rooms).toHaveLength(47)
      expect(rooms.filter(room => room.shortcut)).toHaveLength(2)
      expect(route.flatMap(room => room.chapter ? [room.chapter] : [])).toEqual(story.chapters.map(chapter => chapter.id))
    }
  })

  it('blokuje finał przed ukończeniem rozdziałów i zachowuje konsekwencję decyzji w zapisie', () => {
    const initial = createGame(pumps, { map: 1280785754, combat: 2784433632 })
    const game = act(pumps, initial, { type: 'start', starter: 'mechanic' })
    const boss = game.rooms.find(room => room.kind === 'boss')!
    const decision = game.rooms.find(room => room.chapter === 'routing')!
    const nearBoss = { ...game, roomId: boss.links[0], visited: [...game.visited, boss.links[0]] }
    expect(observe(pumps, nearBoss).map.find(room => room.id === boss.id)).toMatchObject({ finale: true, reachable: false })
    expect(act(pumps, nearBoss, { type: 'move', room: boss.id })).toBe(nearBoss)

    const remaining = { ...game, gold: 30, roomId: decision.id, resolved: [...game.resolved,
      ...game.rooms.filter(room => room.chapter && room.id !== decision.id).map(room => room.id)] }
    const baseHp = pumps.enemies.find(enemy => enemy.id === boss.enemy)!.hp
    for (const choice of decision.event!.filter(choice => !choice.use)) {
      const selected = act(pumps, remaining, { type: 'event', choice: choice.id })
      expect(act(pumps, selected, { type: 'event', choice: choice.id })).toBe(selected)
      expect(observe(pumps, selected).story?.completed).toHaveLength(story.chapters.length)
      const resumed: Game = JSON.parse(JSON.stringify(selected))
      const fight = act(pumps, { ...resumed, roomId: boss.links[0] }, { type: 'move', room: boss.id })
      expect(fight.combat!.foes[0].hp).toBe(baseHp - (choice.finale?.bossHp ?? 0))
      expect(fight.combat!.block).toBe(choice.finale?.startBlock ?? 0)
      expect(observe(pumps, { ...resumed, phase: 'victory' }).story?.ending).toContain(choice.finale!.epilogue)
    }
  })
})
