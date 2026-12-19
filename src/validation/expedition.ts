import { discoveryCosts, routesFrom } from '../generator/paths.ts'
import type { Adventure, Room } from '../engine/types.ts'

function positive(value: number | undefined) {
  return Number.isSafeInteger(value) && value! > 0
}

export function assertExpedition(adventure: Adventure) {
  const definition = adventure.expedition
  if (!definition) return
  const story = definition.story
  if (story) {
    const required = adventure.generation?.required
    const allowed = new Set(['battle', 'event', 'chest', 'trap'])
    if (!required || !story.intro || !story.briefing || !story.epilogue || !story.chapters.length
      || new Set(story.chapters.map(chapter => chapter.id)).size !== story.chapters.length
      || story.chapters.some(({ id, slot, title, objective, recap, room }, index) => !id || !title || !objective || !recap
        || !Number.isSafeInteger(slot) || room.kind !== required[slot] || !allowed.has(room.kind)
        || (index > 0 && slot <= story.chapters[index - 1].slot)
        || (room.kind === 'event' && !room.event?.some(choice => !choice.use && !choice.risk
          && (choice.gold ?? 0) >= 0 && (choice.hp ?? 0) >= 0)))) {
      throw new Error('Nieprawidłowa kolejność lub niewykonalny rozdział wyprawy.')
    }
  }
  const quests = new Map(definition.quests.map(quest => [quest.id, quest]))
  const sites = definition.quests.flatMap(quest => quest.goal.kind === 'visit' ? [quest.goal.site] : [])
  if (quests.size !== definition.quests.length || new Set(sites).size !== sites.length) {
    throw new Error('Zduplikowana misja lub znacznik celu.')
  }
  for (const quest of definition.quests) {
    if (!quest.id || !quest.name || !quest.description || !positive(quest.gold)
        || (quest.goal.kind === 'wins' ? !positive(quest.goal.amount) || quest.limit !== undefined : !quest.goal.site)
        || (quest.limit !== undefined && !positive(quest.limit))
        || (quest.clock !== undefined && (quest.clock !== 'moves' || quest.limit === undefined))
        || (quest.relief !== undefined && (!definition.pressure || !positive(quest.relief)))
        || (quest.finale && (!quest.finale.epilogue || !positive(quest.finale.startBlock)))) {
      throw new Error(`Nieprawidłowa misja: ${quest.id}`)
    }
  }
  const gate = definition.gate
  if (gate && ((!gate.requires.length && !gate.weakenedBy) || new Set(gate.requires).size !== gate.requires.length
      || gate.requires.some(id => !quests.has(id) || quests.get(id)?.limit !== undefined)
      || (gate.weakenedBy && (!quests.has(gate.weakenedBy.quest) || !positive(gate.weakenedBy.hp))))) {
    throw new Error('Blokada finału wymaga istniejących misji bez terminu.')
  }
  const modifiers = definition.modifiers ?? []
  if (new Set(modifiers.map(modifier => modifier.id)).size !== modifiers.length
      || modifiers.some(modifier => !modifier.id || !modifier.name || !Number.isSafeInteger(modifier.discoveries)
        || modifier.discoveries < 2 || modifier.discoveries > 5
        || !Number.isSafeInteger(modifier.enemyAttack ?? 0)
        || (modifier.startBlock !== undefined && !positive(modifier.startBlock))
        || (!modifier.enemyAttack && !modifier.startBlock))) {
    throw new Error('Nieprawidłowy modyfikator świata.')
  }
  const shop = definition.merchant
  const pressure = definition.pressure
  if (pressure && (!pressure.name || !pressure.reason || !positive(pressure.discovery) || !pressure.tiers.length
      || pressure.tiers.some((tier, i) => !positive(tier.at) || !tier.detail
        || (i > 0 && tier.at <= pressure.tiers[i - 1].at)
        || (tier.restPenalty !== undefined && !positive(tier.restPenalty))))) {
    throw new Error('Nieprawidłowe progi zagrożenia wyprawy.')
  }
  if (!shop) return
  if (!adventure.rules.deck || !shop.stock.length || new Set(shop.stock.map(offer => offer.id)).size !== shop.stock.length
      || !shop.afterWins.every(positive) || !(0 <= (shop.extraChance ?? 0) && (shop.extraChance ?? 0) <= 1)) {
    throw new Error('Nieprawidłowa konfiguracja handlarza.')
  }
  for (const offer of shop.stock) {
    if (!offer.id || !positive(offer.price) || (offer.kind === 'heal' && !positive(offer.amount))
        || (offer.kind === 'card' && !adventure.cards.some(card => card.id === offer.card))
        || (offer.kind === 'item' && !adventure.items?.some(item => item.id === offer.item))) {
      throw new Error(`Nieprawidłowa oferta handlarza: ${offer.id}`)
    }
  }
  if (shop.selection !== undefined && (!Number.isSafeInteger(shop.selection) || shop.selection < 2
      || shop.selection >= shop.stock.filter(offer => offer.kind === 'item' || offer.kind === 'card').length
      || !shop.stock.some(offer => offer.kind === 'item') || !shop.stock.some(offer => offer.kind === 'card'))) {
    throw new Error('Asortyment losowany wymaga ofert kart i wyposażenia oraz rezerwy towarów.')
  }
}

export function validateExpedition(adventure: Adventure, rooms: readonly Room[], entry: Room, boss: Room): string[] {
  const errors: string[] = []
  const definition = adventure.expedition
  if (!definition) {
    if (rooms.some(room => room.npc || room.trap || room.event || room.site || room.chapter)) errors.push('Interakcje wymagają konfiguracji wyprawy.')
    return errors
  }

  const quests = new Set(definition.quests.map(quest => quest.id))
  const markers = new Set(definition.quests.flatMap(quest => quest.goal.kind === 'visit' ? [quest.goal.site] : []))
  const modifiers = new Set(definition.modifiers?.map(modifier => modifier.id))
  const chapterIds = new Set(definition.story?.chapters.map(chapter => chapter.id))
  for (const room of rooms) {
    if (room.kind === 'npc' ? !room.npc?.name || (room.npc.quest && !quests.has(room.npc.quest))
      || (room.npc.heal !== undefined && !positive(room.npc.heal)) || (!room.npc.quest && !room.npc.heal) : room.npc) {
      errors.push(`Nieprawidłowy NPC: ${room.id}`)
    }
    const trap = room.trap
    if (room.kind === 'trap' ? !trap || !positive(trap.damage)
      || (trap.toll !== undefined && !positive(trap.toll))
      || (trap.mechanism && (!trap.mechanism.clue || trap.mechanism.parts.length !== 2
        || trap.mechanism.parts.some(part => !part) || new Set(trap.mechanism.parts).size !== 2
        || (trap.mechanism.safe !== 0 && trap.mechanism.safe !== 1)))
      || (trap.check && (!positive(trap.check.minimum) || !['attack', 'defense'].includes(trap.check.stat))) : trap) {
      errors.push(`Nieprawidłowa pułapka: ${room.id}`)
    }
    const event = room.event
    if (room.kind === 'event' ? !event?.length || new Set(event.map(choice => choice.id)).size !== event.length
      || event.some(choice => !choice.id || !choice.label || !Number.isSafeInteger(choice.gold ?? 0)
        || (choice.energy !== undefined && (!positive(choice.energy) || adventure.rules.maxEnergy === undefined))
        || (choice.card !== undefined && (!adventure.rules.deck || !adventure.cards.some(card => card.id === choice.card)))
        || !Number.isSafeInteger(choice.hp ?? 0) || (choice.modifier && !modifiers.has(choice.modifier))
        || (choice.use && (!['breakBlock', 'block', 'cleanse', 'heal', 'interrupt', 'stun'].includes(choice.use.effect)
          || (choice.use.minimum !== undefined && !positive(choice.use.minimum))))
        || (choice.pressure !== undefined && (!definition.pressure || !Number.isSafeInteger(choice.pressure)))
        || (choice.risk && (room.chapter || !positive(choice.risk.hp) || !choice.risk.text
          || !positive(choice.risk.chance) || choice.risk.chance >= 100 || (choice.risk.gold !== undefined && !positive(choice.risk.gold))))
        || (choice.finale && (!room.chapter || !choice.finale.epilogue || (!choice.finale.bossHp && !choice.finale.startBlock)
          || (choice.finale.bossHp !== undefined && !positive(choice.finale.bossHp))
          || (choice.finale.startBlock !== undefined && !positive(choice.finale.startBlock))))) : event) {
      errors.push(`Nieprawidłowe wydarzenie: ${room.id}`)
    }
    if (room.site && !markers.has(room.site)) errors.push(`Nieznany znacznik celu: ${room.site}`)
    if (room.chapter && !chapterIds.has(room.chapter)) errors.push(`Nieznany rozdział wyprawy: ${room.chapter}`)
    if (room.floodedAt !== undefined && (!definition.pressure?.tiers.some(tier => tier.at === room.floodedAt)
        || room.links.length !== 1 || room.chapter || room.site || room.npc?.quest || room.kind === 'boss')) {
      errors.push(`Woda może zamknąć tylko opcjonalne przejście końcowe: ${room.id}`)
    }
    const goal = room.objective
    if (goal?.failurePressure !== undefined && (!definition.pressure || !positive(goal.failurePressure))
        || goal?.finale && (!goal.finale.success || !goal.finale.failure
          || (goal.finale.startBlock !== undefined && !positive(goal.finale.startBlock))
          || (goal.finale.enemy && !adventure.enemies.some(enemy => enemy.id === goal.finale?.enemy)))) {
      errors.push(`Nieprawidłowa konsekwencja celu walki: ${room.id}`)
    }
  }

  const blocked = new Set([boss.id])
  const reachable = routesFrom(rooms, entry.id, blocked)
  const finalePath = definition.story ? routesFrom(rooms, entry.id).get(boss.id) ?? [] : []
  for (const [index, chapter] of (definition.story?.chapters ?? []).entries()) {
    const position = finalePath.findIndex(room => room.chapter === chapter.id)
    if (position < 1 || position >= finalePath.length - 1
      || rooms.filter(room => room.chapter === chapter.id).length !== 1
      || (index > 0 && position <= finalePath.findIndex(room => room.chapter === definition.story!.chapters[index - 1].id))) {
      errors.push(`Rozdział poza kolejnością trasy finałowej: ${chapter.id}`)
    }
  }
  const battles = rooms.filter(room => room.kind === 'battle' && reachable.has(room.id)).length
  for (const quest of definition.quests) {
    const sources = rooms.filter(room => room.npc?.quest === quest.id)
    if (sources.length !== 1 || !reachable.has(sources[0].id)) {
      errors.push(`Brak dostępnego zleceniodawcy misji: ${quest.id}`)
      continue
    }
    if (quest.goal.kind === 'wins') {
      if (battles < quest.goal.amount) errors.push(`Za mało dostępnych walk do ukończenia misji: ${quest.id}`)
      continue
    }
    const site = quest.goal.site
    const goals = rooms.filter(room => room.site === site)
    const costs = discoveryCosts(rooms, entry, sources[0], blocked)
    const cost = goals.length !== 1 ? undefined : quest.clock === 'moves'
      ? (routesFrom(rooms, sources[0].id, blocked).get(goals[0].id)?.length ?? Infinity) - 1
      : costs.get(goals[0].id)
    if (cost === undefined) errors.push(`Nieosiągalny cel misji przed finałem: ${quest.id}`)
    else if (quest.limit !== undefined && cost > quest.limit) errors.push(`Za krótki termin misji: ${quest.id} (potrzeba ${cost} ${quest.clock === 'moves' ? 'ruchów' : 'odkryć'})`)
  }
  return errors
}
