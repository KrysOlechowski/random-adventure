import { routesFrom } from '../generator/paths.ts'
import { note } from './log.ts'
import { next } from './random.ts'
import { cardChoices, deckWithoutCard, equipmentStats, removableCards } from './rewards.ts'
import { changeDeck } from './upgrades.ts'
import { pendingChapter, storyFinaleEffects } from './story.ts'
import type { Action, Adventure, Game, MerchantOffer, Quest, Room, TrapChoice, WorldModifier } from './types.ts'

const discoveries = (game: Game) => game.visited.length - 1

export function questProgress(game: Game, quest: Quest) {
  if (quest.goal.kind === 'wins') return { progress: Math.min(game.wins, quest.goal.amount), total: quest.goal.amount }
  const site = quest.goal.site
  const arrived = game.rooms.some(room => room.site === site && game.visited.includes(room.id))
  return { progress: arrived ? 1 : 0, total: 1 }
}

export function updateQuests(adventure: Adventure, game: Game): Game {
  if (!game.world) return game
  let result = game
  const quests = { ...game.world.quests }
  for (const quest of adventure.expedition?.quests ?? []) {
    const state = quests[quest.id]
    if (state?.status !== 'active') continue
    const age = discoveries(game) - state.started
    const { progress, total } = questProgress(game, quest)
    if (progress === total && (quest.limit === undefined || age <= quest.limit)) {
      quests[quest.id] = { ...state, status: 'complete' }
      result = note({ ...result, gold: result.gold + quest.gold }, `${quest.name} · +${quest.gold} złota`)
    } else if (quest.limit !== undefined && age >= quest.limit) {
      quests[quest.id] = { ...state, status: 'expired' }
      result = note(result, `Minął termin: ${quest.name}`)
    }
  }
  return { ...result, world: { ...game.world, quests } }
}

export function gateClosed(adventure: Adventure, game: Game) {
  return pendingChapter(adventure, game)
    || (adventure.expedition?.gate?.requires.some(id => game.world?.quests[id]?.status !== 'complete') ?? false)
}

export function moveBlock(adventure: Adventure, game: Game, from: Room, to: Room): string | null {
  if (to.kind === 'boss' && pendingChapter(adventure, game)) return 'Najpierw ukończ rozdziały wyprawy.'
  if (to.kind === 'boss' && gateClosed(adventure, game)) return 'Finał wymaga ukończenia misji.'
  if (from.kind === 'trap' && !game.resolved.includes(from.id) && !game.visited.includes(to.id)) return 'Najpierw rozwiąż pułapkę.'
  if (from.chapter && !game.resolved.includes(from.id) && !game.visited.includes(to.id)) return 'Najpierw ukończ bieżący rozdział.'
  return null
}

function modifierDetail(modifier: WorldModifier) {
  return [
    modifier.enemyAttack ? `${modifier.enemyAttack > 0 ? '+' : '−'}${Math.abs(modifier.enemyAttack)} ataku wrogów` : '',
    modifier.startBlock ? `+${modifier.startBlock} obrony na początku walki` : '',
  ].filter(Boolean).join(' · ')
}

export function activeModifiers(adventure: Adventure, game: Game) {
  return (adventure.expedition?.modifiers ?? []).flatMap(modifier => {
    const state = game.world?.modifiers.find(active => active.id === modifier.id)
    const remaining = state ? Math.max(0, state.until - discoveries(game)) : 0
    return remaining ? [{ ...modifier, remaining, detail: modifierDetail(modifier) }] : []
  })
}

export function battleModifiers(adventure: Adventure, game: Game, room: Room) {
  const weakening = adventure.expedition?.gate?.weakenedBy
  const bossHp = room.kind === 'boss' && weakening && game.world?.quests[weakening.quest]?.status === 'complete' ? weakening.hp : 0
  const finale = room.kind === 'boss' ? storyFinaleEffects(adventure, game) : { bossHp: 0, startBlock: 0 }
  return activeModifiers(adventure, game).reduce((total, modifier) => ({
    enemyAttack: total.enemyAttack + (room.kind === 'battle' ? modifier.enemyAttack ?? 0 : 0),
    startBlock: total.startBlock + (modifier.startBlock ?? 0),
    bossHp,
  }), { enemyAttack: 0, startBlock: finale.startBlock, bossHp: bossHp + finale.bossHp })
}

export function onDiscovery(adventure: Adventure, game: Game) {
  if (!game.world) return game
  return updateQuests(adventure, { ...game, world: { ...game.world,
    modifiers: game.world.modifiers.filter(active => active.until > discoveries(game)),
  } })
}

export function openMerchant(adventure: Adventure, game: Game): Game {
  const shop = adventure.expedition?.merchant
  if (!shop || !game.world) return game
  const scheduled = shop.afterWins.includes(game.wins)
  const [roll, rng] = !scheduled && shop.extraChance ? next(game.rng) : [1, game.rng]
  const appears = scheduled || roll < (shop.extraChance ?? 0)
  return appears ? { ...game, rng, world: { ...game.world, merchant: { roomId: game.roomId, bought: [] } } } : { ...game, rng }
}

function merchantOffers(adventure: Adventure, game: Game) {
  const merchant = game.world?.merchant
  if (merchant?.roomId !== game.roomId) return []
  const stock = adventure.expedition?.merchant?.stock ?? []
  const removed = stock.some(offer => offer.kind === 'remove' && merchant.bought.includes(offer.id))
  return stock.filter(offer => !merchant.bought.includes(offer.id) && !(removed && offer.kind === 'remove'))
}

export function afterPurchase(adventure: Adventure, game: Game, id: string | undefined): Game | null {
  if (id === undefined) return game
  const offer = merchantOffers(adventure, game).find(offer => offer.id === id)
  const merchant = game.world?.merchant
  if (!offer || !merchant || game.gold < offer.price) return null
  return { ...game, gold: game.gold - offer.price,
    world: { ...game.world!, merchant: { ...merchant, bought: [...merchant.bought, id] } } }
}

function trade(adventure: Adventure, game: Game, action: Extract<Action, { type: 'visitShop' }>): Game {
  const offer = merchantOffers(adventure, game).find(offer => offer.id === action.offer)
  if (!offer || game.gold < offer.price) return game
  switch (offer.kind) {
    case 'heal': {
      if (game.hp === game.maxHp) return game
      const hp = Math.min(game.hp + offer.amount, game.maxHp)
      return note({ ...afterPurchase(adventure, game, offer.id)!, hp }, `Leczenie · +${hp - game.hp} PŻ · −${offer.price} złota`)
    }
    case 'remove': {
      const deck = action.remove === undefined ? null : deckWithoutCard(adventure, game.deck, action.remove)
      return deck ? note({ ...afterPurchase(adventure, game, offer.id)!, ...changeDeck(game, deck, action.remove!, true) },
        `Usunięto kartę · −${offer.price} złota`) : game
    }
    case 'card':
      return { ...game, phase: 'reward', reward: { kind: 'cards', offers: [offer.card], purchase: offer.id } }
    case 'item':
      return { ...game, phase: 'reward', reward: { kind: 'item', item: offer.item, purchase: offer.id } }
  }
}

function trapOptions(adventure: Adventure, game: Game, room: Room) {
  const trap = room.trap
  if (!trap || game.resolved.includes(room.id)) return []
  const stats = equipmentStats(adventure, game.equipment)
  const damage = Math.min(trap.damage, game.hp - 1)
  const options: { id: TrapChoice; label: string; detail: string; allowed: boolean; gold: number; hp: number }[] = []
  trap.mechanism?.parts.forEach((label, index) => options.push({
    id: index === 0 ? 'part-0' : 'part-1', label, detail: '', allowed: true, gold: 0, hp: -damage / 2,
  }))
  if (trap.check) options.push({ id: 'disarm', label: 'Rozbrój', detail: `${trap.check.stat === 'attack' ? 'Atak' : 'Obrona'} +${trap.check.minimum}`,
    allowed: stats[trap.check.stat] >= trap.check.minimum, gold: 0, hp: 0 })
  if (trap.toll) options.push({ id: 'pay', label: 'Zapłać', detail: `−${trap.toll} złota`,
    allowed: game.gold >= trap.toll, gold: -trap.toll, hp: 0 })
  options.push({ id: 'risk', label: 'Przejdź ostrożnie', detail: damage ? `−${damage} PŻ` : '0 PŻ',
    allowed: true, gold: 0, hp: -damage })
  return options
}

function eventOptions(adventure: Adventure, game: Game, room: Room) {
  if (game.resolved.includes(room.id)) return []
  return (room.event ?? []).map(choice => {
    const gold = choice.gold ?? 0
    const hp = choice.hp ?? 0
    const modifier = adventure.expedition?.modifiers?.find(item => item.id === choice.modifier)
    const baseEnergy = game.baseEnergy ?? adventure.rules.energy
    const energy = Math.min(choice.energy ?? 0, (adventure.rules.maxEnergy ?? adventure.rules.energy) - baseEnergy)
    const card = choice.card && cardChoices(adventure, game.deck, choice.card).add
      ? adventure.cards.find(card => card.id === choice.card) : undefined
    const detail = [
      energy > 0 ? `+${energy} energii na turę do końca wyprawy` : '',
      card ? `Karta: ${card.name}` : '',
      gold ? `${gold > 0 ? '+' : '−'}${Math.abs(gold)} złota` : '',
      hp ? `${hp > 0 ? '+' : '−'}${Math.abs(hp)} PŻ` : '',
      modifier ? `${modifier.name} · ${modifierDetail(modifier)} · Działa w kolejnych ${modifier.discoveries} nieodwiedzonych komnatach` : '',
      choice.finale?.bossHp ? `Boss zacznie z PŻ mniejszymi o ${choice.finale.bossHp}` : '',
      choice.finale?.startBlock ? `+${choice.finale.startBlock} obrony na start finału` : '',
    ].filter(Boolean).join(' · ')
    return { ...choice, gold, hp, energy, card, detail, effect: modifier, allowed: game.gold + gold >= 0 && game.hp + hp > 0 }
  })
}

type Interaction = Extract<Action, { type: 'acceptQuest' | 'npcHeal' | 'trap' | 'event' | 'visitShop' }>

export function interact(adventure: Adventure, game: Game, room: Room, action: Interaction): Game {
  if (game.phase !== 'map' || !game.world || !adventure.expedition) return game
  switch (action.type) {
    case 'acceptQuest': {
      const quest = adventure.expedition.quests.find(quest => quest.id === room.npc?.quest)
      if (!quest || game.world.quests[quest.id]) return game
      return updateQuests(adventure, note({ ...game, world: { ...game.world,
        quests: { ...game.world.quests, [quest.id]: { started: discoveries(game), status: 'active' } },
      } }, `Przyjęto misję: ${quest.name}`))
    }
    case 'npcHeal': {
      if (!room.npc?.heal || game.resolved.includes(room.id) || game.hp === game.maxHp) return game
      const hp = Math.min(game.maxHp, game.hp + room.npc.heal)
      return note({ ...game, hp, resolved: [...game.resolved, room.id] }, `Pomoc NPC · +${hp - game.hp} PŻ`)
    }
    case 'trap': {
      const option = trapOptions(adventure, game, room).find(option => option.id === action.choice && option.allowed)
      if (!option) return game
      if (option.id === 'part-0' || option.id === 'part-1') {
        const correct = option.id === `part-${room.trap!.mechanism!.safe}`
        const damage = correct ? 0 : Math.min(room.trap!.damage, game.hp - 1)
        const message = correct ? 'Pułapka rozbrojona' : `Pułapka zadziałała · −${damage} PŻ`
        return note({ ...game, hp: game.hp - damage, resolved: [...game.resolved, room.id] }, message)
      }
      return note({ ...game, resolved: [...game.resolved, room.id], hp: game.hp + option.hp, gold: game.gold + option.gold },
        `${option.label} · ${option.detail}`)
    }
    case 'event': {
      const option = eventOptions(adventure, game, room).find(option => option.id === action.choice && option.allowed)
      if (!option) return game
      const modifier = adventure.expedition.modifiers?.find(modifier => modifier.id === option.modifier)
      const modifiers = modifier
        ? [...game.world.modifiers.filter(active => active.id !== modifier.id), { id: modifier.id, until: discoveries(game) + modifier.discoveries }]
        : game.world.modifiers
      const storyChoices = room.chapter ? { ...game.world.storyChoices, [room.chapter]: option.id } : game.world.storyChoices
      return note({ ...game, resolved: [...game.resolved, room.id], hp: Math.min(game.hp + option.hp, game.maxHp),
        gold: game.gold + option.gold,
        ...(option.energy > 0 && { baseEnergy: (game.baseEnergy ?? adventure.rules.energy) + option.energy }),
        ...(option.card && changeDeck(game, [...game.deck, option.card.id], game.deck.length)),
        world: { ...game.world, modifiers, ...(storyChoices && { storyChoices }) } },
        [option.label, option.detail].filter(Boolean).join(' · '))
    }
    case 'visitShop':
      return trade(adventure, game, action)
  }
}

function describeOffer(adventure: Adventure, offer: MerchantOffer) {
  switch (offer.kind) {
    case 'heal': return { name: 'Leczenie', detail: `+${offer.amount} PŻ` }
    case 'remove': return { name: 'Usuń kartę', detail: 'Pozostaw atak i obronę' }
    case 'card': return { name: adventure.cards.find(card => card.id === offer.card)!.name, detail: 'Karta' }
    case 'item': return { name: adventure.items!.find(item => item.id === offer.item)!.name, detail: 'Wyposażenie' }
  }
}

function observeQuest({ id, name, description, gold, limit, goal }: Quest) {
  return { id, name, description, gold, limit, goal: { kind: goal.kind } }
}

export function questTrails(adventure: Adventure, game: Game) {
  const hints = new Map<string, boolean>()
  const quests = (adventure.expedition?.quests ?? []).filter(quest => quest.goal.kind === 'visit'
    && game.world?.quests[quest.id]?.status === 'active')
  if (!quests.length) return hints
  const blocked = new Set(game.rooms.filter(room => room.kind === 'boss').map(room => room.id))
  const paths = routesFrom(game.rooms, game.roomId, blocked)
  for (const { id, goal } of quests) {
    if (goal.kind !== 'visit') continue
    const site = game.rooms.find(room => room.site === goal.site)
    const next = site && paths.get(site.id)?.[1]
    if (next) hints.set(next.id, !!hints.get(next.id) || !!adventure.expedition?.gate?.requires.includes(id))
  }
  return hints
}

export function observeExpedition(adventure: Adventure, game: Game, room: Room) {
  if (!game.world || !adventure.expedition) return null
  const { quests } = adventure.expedition
  const availableQuest = quests.find(quest => quest.id === room.npc?.quest)
  const npcQuestState = availableQuest && game.world.quests[availableQuest.id]
  const merchant = game.world.merchant?.roomId === room.id
  const removeChoices = merchant ? removableCards(adventure, game.deck) : []
  return {
    quests: quests.flatMap(quest => {
      const state = game.world!.quests[quest.id]
      if (!state) return []
      const definition = state.completedAs ?? quest
      return [{ ...observeQuest(definition), ...questProgress(game, definition), status: state.status,
        ...(state.status === 'expired' && { progress: 0 }),
        remaining: quest.limit === undefined ? undefined : Math.max(0, quest.limit - discoveries(game) + state.started) }]
    }),
    gate: gateClosed(adventure, game),
    gateLabels: (adventure.expedition.gate?.requires ?? []).flatMap(id =>
      game.world!.quests[id]?.status === 'complete' ? [] : [quests.find(quest => quest.id === id)!.name]),
    modifiers: activeModifiers(adventure, game),
    npc: room.npc && {
      name: room.npc.name,
      quest: availableQuest && observeQuest(npcQuestState?.completedAs ?? availableQuest),
      status: npcQuestState?.status,
      heal: !game.resolved.includes(room.id) ? room.npc.heal : undefined,
    },
    trap: trapOptions(adventure, game, room),
    trapClue: room.trap?.mechanism?.clue,
    event: eventOptions(adventure, game, room).map(({ id, label, gold, hp, energy, card, detail, effect, allowed, finale }) =>
      ({ id, label, gold, hp, energy, card, detail, effect, allowed, finale: finale && { bossHp: finale.bossHp, startBlock: finale.startBlock } })),
    merchant: merchant ? {
      offers: merchantOffers(adventure, game).map(offer => ({ ...offer, ...describeOffer(adventure, offer),
        cardChoices: offer.kind === 'card' ? cardChoices(adventure, game.deck, offer.card) : undefined,
        equipment: offer.kind === 'item' ? adventure.items!.find(item => item.id === offer.item) : undefined,
        allowed: game.gold >= offer.price && (offer.kind === 'heal' ? game.hp < game.maxHp : offer.kind !== 'remove' || removeChoices.length > 0),
      })),
      removeChoices,
    } : null,
    price: adventure.expedition.merchant?.stock.find(offer => offer.id === game.reward?.purchase)?.price,
  }
}
