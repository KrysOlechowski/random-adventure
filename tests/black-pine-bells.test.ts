import { expect, it } from 'vitest'
import definition from '../adventures/black-pine-bells.json'
import { act, createGame, observe } from '../src/engine/game'
import type { Adventure } from '../src/engine/types'

const bells = definition as unknown as Adventure
const seeds = { map: 854002, combat: 2377847715 }

it('skaluje walkę według klątwy i pokazuje skutki jej przytłumienia', () => {
  const started = act(bells, createGame(bells, seeds), { type: 'start', starter: 'herbalist' })
  const ledger = started.rooms.find(room => room.chapter === 'ledger')!
  const nextBattle = started.rooms.find(room => ledger.links.includes(room.id) && room.enemies?.includes('husk'))!
  const cursed = { ...started, roomId: ledger.id, visited: [...started.visited, ledger.id], world: { ...started.world!, pressure: 8 } }
  const purged = act(bells, cursed, { type: 'event', choice: 'erase' })
  expect(purged.log.at(-1)).toContain('Klątwa cichnie między sosnami.')
  expect(observe(bells, purged).threatBonus).toEqual({ hpPercent: 0, attack: 0 })

  // Compare entering the same fight with the chapter completed and the same map discoveries.
  const move = { type: 'move', room: nextBattle.id } as const
  const high = act(bells, { ...purged, world: cursed.world }, move)
  const low = act(bells, purged, move)
  expect(high.combat!.foes[0].hp).toBeGreaterThan(low.combat!.foes[0].hp)
  expect(observe(bells, high).combat!.foes[0].intent).toMatchObject({ effects: [
    { kind: 'block' }, { kind: 'attack', amount: 9 },
  ] })
  expect(observe(bells, low).combat!.foes[0].intent).toMatchObject({ effects: [
    { kind: 'block' }, { kind: 'attack', amount: 8 },
  ] })
})

it('misja i decyzja przed finałem odejmują PŻ opatowi i zachowują siłę kantora', () => {
  const started = act(bells, createGame(bells, seeds), { type: 'start', starter: 'sentinel' })
  const verdict = started.rooms.find(room => room.chapter === 'verdict')!
  const boss = started.rooms.find(room => room.kind === 'boss')!
  const arrived = { ...started, roomId: verdict.id, resolved: started.rooms.filter(room => room.chapter && room !== verdict).map(room => room.id),
    world: { ...started.world!, quests: { signal: { started: 0, status: 'complete' as const } } } }
  const packed = act(bells, arrived, { type: 'event', choice: 'break' })
  const { combat } = act(bells, packed, { type: 'move', room: boss.id })
  const abbot = bells.enemies.find(enemy => enemy.id === 'abbot')!
  const cantor = bells.enemies.find(enemy => enemy.id === 'choir')!
  expect(combat?.foes.map(foe => [foe.enemy.id, foe.hp])).toEqual([['abbot', abbot.hp - 23], ['choir', cantor.hp]])
})
