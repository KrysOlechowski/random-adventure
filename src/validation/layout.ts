import { intentSteps } from '../engine/effects.ts'
import type { Adventure, BudgetKind, Generation, Room, RoomKind, RoomRange } from '../engine/types.ts'

import { validateExpedition } from './expedition.ts'

const budgetKinds: BudgetKind[] = ['battle', 'rest', 'chest', 'npc', 'trap', 'event']
const kinds: RoomKind[] = ['entrance', 'boss', 'empty', ...budgetKinds]

export function assertGeneration(config: Generation) {
  function range(value: RoomRange, label: string) {
    if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isSafeInteger) || value[0] < 0 || value[0] > value[1]) {
      throw new Error(`Nieprawidłowy zakres: ${label}`)
    }
  }

  range(config.size, 'size')
  range(config.mainPath, 'mainPath')
  for (const kind of budgetKinds) range(config.counts[kind] ?? [0, 0], kind)
  if (config.route) {
    const { spine, branches, shortcuts = [] } = config.route
    const poolOf = (pool: readonly { kind: RoomKind }[], kind: RoomKind) =>
      pool.length > 0 && pool.every(room => room.kind === kind)
    if (spine.length !== config.required.length + 2
        || !spine.every((pool, index) => poolOf(pool, index === 0 ? 'entrance' : index === spine.length - 1 ? 'boss' : config.required[index - 1]))
        || branches.some(({ from, to, side, rooms }) => !Number.isSafeInteger(from) || from < 0 || from >= spine.length - 1
          || ![-1, 1].includes(side) || !rooms.length || rooms.some(pool => !pool.length || !budgetKinds.some(kind => kind === pool[0].kind) || !poolOf(pool, pool[0].kind))
          || (to !== undefined && (!Number.isSafeInteger(to) || to <= from || to >= spine.length - 1 || rooms.length !== to - from + 1)))
        || shortcuts.some(({ from, side }, index) => !Number.isSafeInteger(from) || from < 0 || from + 3 >= spine.length - 1
          || ![-1, 1].includes(side) || (index > 0 && from < shortcuts[index - 1].from + 3))) {
      throw new Error('Nieprawidłowa trasa lub odnoga wyprawy.')
    }
    return
  }
  if (config.size[0] < 18 || config.size[1] > 22 || config.mainPath[0] < 2 || config.mainPath[1] > config.size[0]) {
    throw new Error('Rozmiar musi mieścić się w 18–22 komnatach, a trasa główna w najmniejszej mapie.')
  }
  if (!Array.isArray(config.required) || config.required.some(kind => !budgetKinds.includes(kind))
      || config.required.length > config.mainPath[0] - 2) {
    throw new Error('Nie można rozmieścić wymaganych komnat na najkrótszej trasie.')
  }
  const minimum = (kind: BudgetKind) => config.counts[kind]?.[0] ?? 0
  const requiredFits = budgetKinds.every(kind => config.required.filter(entry => entry === kind).length <= minimum(kind))
  const reserved = budgetKinds.reduce((sum, kind) => sum + minimum(kind), 0) - config.required.length
  if (!requiredFits || reserved > config.size[0] - config.mainPath[1]) {
    throw new Error('Budżet walk, odpoczynków i skrzyń nie mieści się na trasach bocznych.')
  }
  for (const kind of kinds) {
    if (kind !== 'entrance' && kind !== 'empty' && kind !== 'boss' && !config.counts[kind]?.[1]) continue
    const items = config.templates[kind]
    if (!Array.isArray(items) || !items.length || items.some(item => item.kind !== kind)) {
      throw new Error(`Brak prawidłowych szablonów komnat: ${kind}`)
    }
  }
}

export function layoutBudget(adventure: Adventure, rooms: readonly Room[]) {
  const battles = rooms.filter(room => room.kind === 'battle')
  const rests = rooms.filter(room => room.kind === 'rest')
  const chests = rooms.filter(room => room.kind === 'chest')
  const battleGold = battles.flatMap(room => room.enemies ?? [room.enemy])
    .reduce((sum, id) => sum + (adventure.enemies.find(enemy => enemy.id === id)?.gold ?? 0), 0)
  return {
    rooms: rooms.length, battles: battles.length, rests: rests.length, chests: chests.length,
    npcs: rooms.filter(room => room.kind === 'npc').length,
    traps: rooms.filter(room => room.kind === 'trap').length,
    events: rooms.filter(room => room.kind === 'event').length,
    gold: battleGold + chests.reduce((sum, room) => sum + (room.loot?.gold ?? 0), 0),
    healing: rests.reduce((sum, room) => sum + (room.heal ?? 0), 0) + chests.reduce((sum, room) => sum + (room.loot?.heal ?? 0), 0),
  }
}

export function validateLayout(adventure: Adventure, rooms: readonly Room[]): string[] {
  const errors: string[] = []
  const byId = new Map<string, Room>()
  const coordinates = new Set<string>()
  const items = new Set((adventure.items ?? []).map(item => item.id))
  const enemies = new Map(adventure.enemies.map(enemy => [enemy.id, enemy]))
  for (const room of rooms) {
    if (!room.id || byId.has(room.id)) errors.push(`Zduplikowany lub pusty identyfikator: ${room.id}`)
    byId.set(room.id, room)
    const coordinate = `${room.x},${room.y}`
    if (!Number.isSafeInteger(room.x) || !Number.isSafeInteger(room.y) || coordinates.has(coordinate)) {
      errors.push(`Nieprawidłowe lub zajęte pole: ${room.id}`)
    }
    coordinates.add(coordinate)
    if (!kinds.includes(room.kind) || !room.name?.trim()) errors.push(`Nieprawidłowa zawartość: ${room.id}`)
    if (room.kind === 'battle' || room.kind === 'boss') {
      const ids = room.enemies ?? (room.enemy ? [room.enemy] : [])
      if (ids.length < 1 || ids.length > 3 || (room.enemy && room.enemies)
          || ids.some(id => {
            const enemy = enemies.get(id)
            return !enemy || !Number.isSafeInteger(enemy.hp) || enemy.hp <= 0 || !Number.isSafeInteger(enemy.gold) || enemy.gold < 0
          })) {
        errors.push(`Nieprawidłowi przeciwnicy lub nagroda: ${room.id}`)
      }
    } else if (room.enemy || room.enemies) errors.push(`Przeciwnik poza komnatą walki: ${room.id}`)
    if (room.objective) {
      const goal = room.objective
      const ids = room.enemies ?? (room.enemy ? [room.enemy] : [])
      const positive = (value: number) => Number.isSafeInteger(value) && value > 0
      const intents = (id: string) => {
        const enemy = enemies.get(id)
        return [...(enemy?.intents ?? []), ...(enemy?.phase?.intents ?? [])]
      }
      if (!['battle', 'boss'].includes(room.kind) || !goal.name?.trim() || !goal.success?.trim() || !goal.failure?.trim()
          || !positive(goal.turns) || !positive(goal.gold) || !['protect', 'defeat', 'prevent'].includes(goal.kind)
          || (goal.kind === 'protect' ? (!positive(goal.hp) || !['npc', 'object'].includes(goal.subject)
            || !ids.some(id => intents(id).some(intent => intentSteps(intent).some(step => step.target === 'objective'))))
            : !ids.includes(goal.enemy) || goal.kind === 'prevent' && !intents(goal.enemy).some(intent => intent.special === goal.special))) {
        errors.push(`Nieprawidłowy cel walki: ${room.id}`)
      }
    }
    if (room.kind === 'chest') {
      const { item, gold = 0, heal = 0 } = room.loot ?? {}
      if ((!item && !gold && !heal) || (item && !items.has(item)) || ![gold, heal].every(value => Number.isSafeInteger(value) && value >= 0)) {
        errors.push(`Nieprawidłowa zawartość skrzyni: ${room.id}`)
      }
    } else if (room.loot) errors.push(`Łup poza skrzynią: ${room.id}`)
    if (room.kind === 'rest' ? !Number.isSafeInteger(room.heal) || room.heal! <= 0 : room.heal !== undefined) {
      errors.push(`Nieprawidłowe leczenie: ${room.id}`)
    }
  }

  for (const room of rooms) {
    if (new Set(room.links).size !== room.links.length) errors.push(`Powtórzone przejście: ${room.id}`)
    for (const id of room.links) {
      const target = byId.get(id)
      if (!target || !target.links.includes(room.id)
          || Math.abs(room.x - target.x) + Math.abs(room.y - target.y) !== 1) {
        errors.push(`Nieprawidłowe przejście: ${room.id} → ${id}`)
      }
    }
  }

  const entries = rooms.filter(room => room.kind === 'entrance')
  const bosses = rooms.filter(room => room.kind === 'boss')
  if (entries.length !== 1 || bosses.length !== 1) errors.push('Mapa wymaga jednego wejścia i jednego finału.')
  if (errors.length) return errors

  const [entry] = entries
  const [boss] = bosses
  const parents = new Map<string, Room | null>([[entry.id, null]])
  const queue = [entry]
  for (const room of queue) {
    const undiscovered = room.links.filter(id => !parents.has(id))
    if (undiscovered.length > 2) errors.push(`Za dużo nowych przejść: ${room.id}`)
    for (const id of undiscovered) {
      parents.set(id, room)
      queue.push(byId.get(id)!)
    }
  }
  if (parents.size !== rooms.length) errors.push('Mapa zawiera odizolowane komnaty.')
  if (!parents.has(boss.id) || boss.links.length !== 1) errors.push('Finał wymaga osiągalnej komnaty końcowej.')
  const design = adventure.generation?.route
  const loops = (design?.branches.filter(branch => branch.to !== undefined).length ?? 0) + (design?.shortcuts?.length ?? 0)
  if (rooms.reduce((count, room) => count + room.links.length, 0) !== 2 * (rooms.length - 1 + loops)) {
    errors.push('Mapa wymaga rozgałęzień bez pętli.')
  }

  errors.push(...validateExpedition(adventure, rooms, entry, boss))
  const config = adventure.generation
  if (!config || !parents.has(boss.id)) return errors
  const route: Room[] = []
  for (let current: Room | null = boss; current; current = parents.get(current.id)!) route.unshift(current)
  const inside = (value: number, [min, max]: RoomRange) => value >= min && value <= max
  const budget = layoutBudget(adventure, rooms)
  if (!inside(rooms.length, config.size)) errors.push('Liczba komnat poza budżetem.')
  if (!inside(budget.battles, config.counts.battle)) errors.push('Liczba walk poza budżetem.')
  if (!inside(budget.rests, config.counts.rest)) errors.push('Liczba odpoczynków poza budżetem.')
  if (!inside(budget.chests, config.counts.chest ?? [0, 0])) errors.push('Liczba skrzyń poza budżetem.')
  if (!inside(budget.npcs, config.counts.npc ?? [0, 0])) errors.push('Liczba NPC poza budżetem.')
  if (!inside(budget.traps, config.counts.trap ?? [0, 0])) errors.push('Liczba pułapek poza budżetem.')
  if (!inside(budget.events, config.counts.event ?? [0, 0])) errors.push('Liczba wydarzeń poza budżetem.')
  if (!inside(route.length, config.mainPath)) errors.push('Długość drogi do finału poza budżetem.')
  const placed = (config.route ? rooms.slice(0, config.route.spine.length) : route)
    .filter(room => budgetKinds.some(kind => room.kind === kind)).map(room => room.kind)
  if (placed.join(',') !== config.required.join(',')) errors.push('Brak wymaganych komnat na drodze do finału.')
  return errors
}
