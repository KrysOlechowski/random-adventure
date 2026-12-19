import { next, shuffle } from '../engine/random.ts'
import type { Adventure, BudgetKind, Expedition, Generation, Room, RoomContent, RoomKind, RoomRange } from '../engine/types.ts'
import { assertGeneration, validateLayout } from '../validation/layout.ts'
import { assertRewards } from '../validation/rewards.ts'
import { assertExpedition } from '../validation/expedition.ts'
import { assertUpgrades } from '../validation/upgrades.ts'
import { discoveryCosts } from './paths.ts'

type Point = Pick<Room, 'x' | 'y'>
const north = { x: 0, y: -1 }
const steps = [north, { x: 0, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }]
const spineSteps = [north, north, ...steps.slice(2)]

function proceduralLayout(config: Generation, seed: number, expedition?: Expedition): Room[] {
  function roll() {
    const [value, state] = next(seed)
    seed = state
    return value
  }
  function pick<T>(items: readonly T[]): T {
    return items[Math.floor(roll() * items.length)]
  }
  function integer([min, max]: RoomRange) {
    return min + Math.floor(roll() * (max - min + 1))
  }

  if (config.route) {
    const rooms: Room[] = []
    const append = (pool: RoomContent[], x: number, y: number, parent?: Room) => {
      const room: Room = { ...pick(pool), x, y, id: rooms.length ? `room-${rooms.length + 1}` : 'entry', links: [] }
      if (parent) {
        parent.links.push(room.id)
        room.links.push(parent.id)
      }
      rooms.push(room)
      return room
    }
    const { spine, branches, shortcuts = [] } = config.route
    const mirror = roll() < .5 ? 1 : -1
    const main = spine.map((pool, index) => {
      const chapter = expedition?.story?.chapters.find(chapter => chapter.slot === index - 1)
      const bend = shortcuts.find(({ from }) => index === from + 1 || index === from + 2)
      const passed = shortcuts.filter(({ from }) => index >= from + 3).length
      const room = append(chapter ? [chapter.room] : pool, bend ? bend.side * mirror : 0,
        2 * passed - index + (bend ? 1 : 0), rooms.at(-1))
      if (chapter) room.chapter = chapter.id
      return room
    })
    for (const { from, to, side, rooms: branch } of branches) {
      let previous = main[from]
      for (const [index, pool] of branch.entries()) {
        previous = append(pool, main[from].x + mirror * side * (to === undefined ? index + 1 : 1),
          main[from].y - (to === undefined ? 0 : index), previous)
        if (to !== undefined) previous.bypass = true
      }
      if (to !== undefined) {
        previous.links.push(main[to].id)
        main[to].links.push(previous.id)
      }
    }
    for (const { from } of shortcuts) {
      const start = main[from]
      const end = main[from + 3]
      start.links.push(end.id)
      end.links.push(start.id)
      start.shortcut = end.id
      end.shortcut = start.id
    }
    return rooms
  }

  const size = integer(config.size)
  const spineLength = integer(config.mainPath)
  const points: Point[] = [{ x: 0, y: 0 }]
  const links: number[][] = [[]]
  const kinds: RoomKind[] = []
  const occupied = new Set(['0,0'])
  const key = ({ x, y }: Point) => `${x},${y}`
  const neighbors = (point: Point, directions: Point[]) => directions
    .map(step => ({ x: point.x + step.x, y: point.y + step.y }))
    .filter(candidate => !occupied.has(key(candidate)))

  function append(parent: number, point: Point) {
    links[parent].push(points.length)
    links.push([parent])
    points.push(point)
    occupied.add(key(point))
  }

  // The northward spine always has a free continuation. Later branches can grow in any direction.
  for (let i = 1; i < spineLength; i++) {
    append(i - 1, pick(neighbors(points[i - 1], spineSteps)))
  }

  for (let i = spineLength; i < size; i++) {
    const candidates = points.flatMap((point, index) => {
      if (index === spineLength - 1 || links[index].length >= (index === 0 ? 2 : 3)) return []
      const free = neighbors(point, steps)
      return free.length ? [{ index, free }] : []
    })
    const { index, free } = pick(candidates)
    append(index, pick(free))
  }

  kinds[0] = 'entrance'
  kinds[spineLength - 1] = 'boss'
  const interior = spineLength - 2
  const chapters = new Map<number, NonNullable<Expedition['story']>['chapters'][number]>()
  for (const [index, kind] of config.required.entries()) {
    const first = 1 + Math.floor(index * interior / config.required.length)
    const last = Math.floor((index + 1) * interior / config.required.length)
    const position = integer([first, last])
    kinds[position] = kind
    const chapter = expedition?.story?.chapters.find(chapter => chapter.slot === index)
    if (chapter) chapters.set(position, chapter)
  }

  const ids = shuffle(points.map((_, index) => `room-${index + 1}`), seed)
  seed = ids.seed
  ids.items[0] = 'entry'
  const side = shuffle(points.slice(spineLength).map((_, index) => index + spineLength), seed)
  seed = side.seed
  const sideEntrance = side.items.filter(index => links[index][0] < spineLength)

  const budgetOrder: BudgetKind[] = ['rest', 'chest', 'battle', 'npc', 'trap', 'event']
  const planned = (kind: BudgetKind) => config.required.filter(entry => entry === kind).length
  const positions = [...sideEntrance, ...side.items.filter(index => !sideEntrance.includes(index))]
  let free = side.items.length
  for (const [index, kind] of budgetOrder.entries()) {
    const range = config.counts[kind]
    if (!range) continue
    const reserve = budgetOrder.slice(index + 1).reduce((sum, later) => sum + (config.counts[later]?.[0] ?? 0) - planned(later), 0)
    const count = integer([range[0], Math.min(range[1], free - reserve + planned(kind))]) - planned(kind)
    const candidates = kind === 'battle' || kind === 'trap' ? side.items : positions
    for (const position of candidates.filter(position => !kinds[position]).slice(0, count)) kinds[position] = kind
    free -= count
  }

  const required = new Set(expedition?.gate?.requires)
  const npcPriority = (room: RoomContent) => required.has(room.npc?.quest ?? '') ? 0 : room.npc?.quest ? 1 : 2
  const npcs = [...(config.templates.npc ?? [])].sort((a, b) => npcPriority(a) - npcPriority(b))
  let nextNpc = 0

  // Cycle through a shuffled pool before repeating a room template.
  const pools = new Map<RoomKind, RoomContent[]>()
  const rooms = points.map((point, index) => {
    const kind = kinds[index] ?? 'empty'
    const topology = { ...point, id: ids.items[index], links: links[index].map(link => ids.items[link]) }
    const chapter = chapters.get(index)
    if (chapter) return { ...chapter.room, ...topology, chapter: chapter.id }
    if (kind === 'npc') return { ...npcs[nextNpc++ % npcs.length], ...topology }
    let pool = pools.get(kind)
    if (!pool?.length) {
      const result = shuffle(config.templates[kind]!, seed)
      seed = result.seed
      pools.set(kind, pool = result.items)
    }
    return { ...pool.pop()!, ...topology }
  })

  const blocked = new Set([rooms[spineLength - 1].id])
  for (const quest of expedition?.quests ?? []) {
    const { goal } = quest
    if (goal.kind !== 'visit' || rooms.some(room => room.site === goal.site)) continue
    const source = rooms.find(room => room.npc?.quest === quest.id)
    if (!source) continue
    const costs = discoveryCosts(rooms, rooms[0], source, blocked)
    const eligible = rooms.filter(room => {
      const cost = costs.get(room.id)
      return !room.site && room.id !== source.id && room.kind !== 'entrance' && room.kind !== 'npc'
        && cost !== undefined && cost <= (quest.limit ?? Infinity)
    })
    const unknown = eligible.filter(room => costs.get(room.id)! > 0)
    const preferred = unknown.filter(room => room.kind === 'empty' || room.kind === 'event' || room.kind === 'chest')
    const candidates = preferred.length ? preferred : unknown.length ? unknown : eligible
    if (candidates.length) pick(candidates).site = goal.site
  }
  return rooms
}

export function buildLayout(adventure: Adventure, seed: number): Room[] {
  assertRewards(adventure)
  assertUpgrades(adventure)
  assertExpedition(adventure)
  let rooms: Room[]
  if (adventure.generation) {
    assertGeneration(adventure.generation)
    rooms = proceduralLayout(adventure.generation, seed, adventure.expedition)
  } else {
    rooms = adventure.rooms.map(({ variants, ...room }) => {
      if (!variants?.length) return room
      const [roll, state] = next(seed)
      seed = state
      return { ...room, ...variants[Math.floor(roll * variants.length)] }
    })
  }
  const issues = validateLayout(adventure, rooms)
  if (issues.length) throw new Error(issues.join('\n'))
  return rooms
}
