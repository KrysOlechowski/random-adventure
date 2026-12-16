import type { Room } from '../engine/types.ts'

export function routesFrom(rooms: readonly Room[], start: string, excluded: ReadonlySet<string> = new Set()) {
  const byId = new Map(rooms.map(room => [room.id, room]))
  const origin = byId.get(start)
  const paths = new Map<string, Room[]>()
  if (!origin || excluded.has(start)) return paths
  paths.set(start, [origin])
  const queue = [origin]
  for (const room of queue) {
    for (const link of room.links) {
      const next = byId.get(link)
      if (!next || paths.has(link) || excluded.has(link)) continue
      paths.set(link, [...paths.get(room.id)!, next])
      queue.push(next)
    }
  }
  return paths
}

export function discoveryCosts(rooms: readonly Room[], entry: Room, source: Room, blocked: ReadonlySet<string>) {
  const before = routesFrom(rooms, entry.id, blocked).get(source.id)
  if (!before) return new Map<string, number>()
  const known = new Set(before.map(room => room.id))
  return new Map([...routesFrom(rooms, source.id, blocked)].map(([id, path]) => [
    id, path.filter(room => !known.has(room.id)).length,
  ]))
}
