import { buildLayout } from '../generator/layout.ts'
import { cardHits, currentIntent, endCombatTurn, focus, focusCost, playCard, startCombat, weakThreat } from './combat.ts'
import { attackValue } from './effects.ts'
import { afterPurchase, battleModifiers, interact, moveBlock, observeExpedition, onDiscovery, openMerchant, questTrails, updateQuests } from './expedition.ts'
import { note } from './log.ts'
import { shuffle } from './random.ts'
import { acceptsDeck, battleRemovalPrice, cardChoices, deckWithReward, deckWithoutCard, equipmentStats, removableCards } from './rewards.ts'
import { threatAt } from './threat.ts'
import { observeStory } from './story.ts'
import type { Action, Adventure, Game, Room, Seeds } from './types.ts'

export function createGame(adventure: Adventure, seeds: Seeds): Game {
  const rooms = buildLayout(adventure, seeds.map)
  const entrance = rooms.find(room => room.kind === 'entrance')!
  return {
    adventure: adventure.id, version: adventure.version, seeds, rng: seeds.combat, rooms,
    roomId: entrance.id, visited: [entrance.id], resolved: [entrance.id], phase: 'setup',
    starterId: null, deck: [], hp: adventure.rules.hp, maxHp: adventure.rules.hp,
    gold: adventure.rules.gold, wins: 0, combat: null, log: [], equipment: {}, reward: null,
    ...(adventure.expedition && { world: { quests: {}, modifiers: [], merchant: null } }),
  }
}

function enter(adventure: Adventure, game: Game, room: Room): Game {
  const known = game.visited.includes(room.id)
  const moved = { ...game, roomId: room.id, visited: known ? game.visited : [...game.visited, room.id] }
  if (moved.world?.merchant) moved.world = { ...moved.world, merchant: null }
  const arrived = known ? moved : onDiscovery(adventure, moved)
  if ((!room.enemy && !room.enemies?.length) || game.resolved.includes(room.id)) return arrived
  const started = startCombat(adventure, arrived, room, battleModifiers(adventure, game, room))
  const { foes } = started.combat
  return note({ ...arrived, phase: 'combat', ...started }, foes.length === 1 ? foes[0].enemy.name : room.name)
}

function settle(adventure: Adventure, game: Game, room: Room, result: ReturnType<typeof endCombatTurn>): Game {
  const changed = { ...game, hp: result.hp, combat: result.combat, rng: result.rng }
  if (result.hp === 0) return note({ ...changed, phase: 'defeat', combat: null }, result.message)
  if (result.combat.foes.some(foe => foe.hp > 0)) return note(changed, result.message)

  const won: Game = {
    ...changed, combat: null, phase: room.kind === 'boss' ? 'victory' : 'map',
    resolved: [...game.resolved, room.id], gold: game.gold + result.combat.gold, wins: game.wins + 1,
  }
  if (won.phase === 'map' && adventure.rules.deck) {
    const { items, seed } = shuffle([...new Set(adventure.rules.deck.rewards)], result.rng)
    won.phase = 'reward'
    won.rng = seed
    won.reward = { kind: 'cards', offers: items.slice(0, 3), battleGold: result.combat.gold }
  }
  const resultWithGold = note(won, `Zwycięstwo · +${result.combat.gold} złota`)
  return room.kind === 'boss' ? resultWithGold : openMerchant(adventure, updateQuests(adventure, resultWithGold))
}

export function act(adventure: Adventure, game: Game, action: Action): Game {
  const room = game.rooms.find(room => room.id === game.roomId)!
  switch (action.type) {
    case 'start': {
      if (game.phase !== 'setup') return game
      const starter = adventure.starters.find(starter => starter.id === action.starter)
      return starter && acceptsDeck(adventure, starter.cards)
        ? { ...game, phase: 'map', starterId: starter.id, deck: [...starter.cards] } : game
    }
    case 'move': {
      if (game.phase !== 'map' || !room.links.includes(action.room)) return game
      const target = game.rooms.find(room => room.id === action.room)!
      return moveBlock(adventure, game, room, target) ? game : enter(adventure, game, target)
    }
    case 'rest': {
      if (game.phase !== 'map' || !room.heal || game.resolved.includes(room.id) || game.hp === game.maxHp) return game
      const hp = Math.min(game.maxHp, game.hp + room.heal)
      return note({ ...game, hp, resolved: [...game.resolved, room.id] }, `Odpoczynek · +${hp - game.hp} PŻ`)
    }
    case 'target': {
      if (game.phase !== 'combat' || !game.combat?.foes.some(foe => foe.key === action.key && foe.hp > 0)) return game
      return { ...game, combat: { ...game.combat, target: action.key } }
    }
    case 'play': {
      if (game.phase !== 'combat' || !game.combat) return game
      const result = playCard(adventure, game, game.combat, action.key)
      return result ? settle(adventure, game, room, result) : game
    }
    case 'endTurn':
      return game.phase === 'combat' && game.combat ? settle(adventure, game, room, endCombatTurn(adventure, game, game.combat)) : game
    case 'focus': {
      if (game.phase !== 'combat' || !game.combat) return game
      const combat = focus(game.combat)
      return combat ? note({ ...game, combat }, combat.focus === 'prepared'
        ? 'Skupienie powstrzyma najbliższe Osłabienie w tej turze.' : 'Skupienie usuwa Osłabienie.') : game
    }
    case 'openChest': {
      if (game.phase !== 'map' || room.kind !== 'chest' || !room.loot || game.resolved.includes(room.id)) return game
      const { item, gold = 0, heal = 0 } = room.loot
      const hp = Math.min(game.maxHp, game.hp + heal)
      const reward = item ? { kind: 'item' as const, item } : null
      return note({ ...game, hp, gold: game.gold + gold, resolved: [...game.resolved, room.id],
        phase: reward ? 'reward' : 'map', reward },
      ['Skrzynia otwarta', gold ? `+${gold} złota` : '', hp > game.hp ? `+${hp - game.hp} PŻ` : ''].filter(Boolean).join(' · '))
    }
    case 'equip': {
      if (game.phase !== 'reward' || game.reward?.kind !== 'item') return game
      const id = game.reward.item
      const item = adventure.items?.find(item => item.id === id)
      const paid = afterPurchase(adventure, game, game.reward.purchase)
      if (!item || !paid) return game
      const equipment = { ...game.equipment, [item.slot]: item.id }
      const maxHp = adventure.rules.hp + equipmentStats(adventure, equipment).hp
      const hp = Math.max(1, Math.min(maxHp, game.hp + maxHp - game.maxHp))
      return note({ ...paid, hp, maxHp, equipment, phase: 'map', reward: null }, `Założono: ${item.name}`)
    }
    case 'takeCard': {
      if (game.phase !== 'reward' || game.reward?.kind !== 'cards') return game
      const deck = deckWithReward(adventure, game, action.card, action.replace)
      const paid = afterPurchase(adventure, game, game.reward.purchase)
      if (!deck || !paid) return game
      const pending = battleRemovalPrice(adventure, game) !== undefined
      return note({ ...paid, deck, phase: pending ? 'reward' : 'map',
        reward: pending ? { ...game.reward, taken: action.card } : null },
        `Nowa karta: ${adventure.cards.find(card => card.id === action.card)!.name}`)
    }
    case 'removeCard': {
      if (game.reward?.kind !== 'cards' || game.reward.removed) return game
      const price = battleRemovalPrice(adventure, game)
      if (price === undefined || game.gold < price) return game
      const deck = deckWithoutCard(adventure, game.deck, action.index)
      if (!deck) return game
      const id = game.deck[action.index]
      return note({ ...game, deck, gold: game.gold - price, reward: { ...game.reward, removed: id } },
        `Usunięto kartę: ${adventure.cards.find(card => card.id === id)!.name} · −${price} złota`)
    }
    case 'skipReward':
      return game.phase === 'reward' ? { ...game, phase: 'map', reward: null } : game
    case 'acceptQuest':
    case 'npcHeal':
    case 'trap':
    case 'event':
    case 'visitShop':
      return interact(adventure, game, room, action)
  }
}

export function observe(adventure: Adventure, game: Game) {
  const here = game.rooms.find(room => room.id === game.roomId)!
  const seen = new Set(game.visited)
  const visible = new Set(game.rooms.filter(room => seen.has(room.id)).flatMap(room => [room.id, ...room.links]))
  const hints = questTrails(adventure, game)
  const story = observeStory(adventure, game)
  const finale = game.rooms.find(room => room.kind === 'boss' && here.links.includes(room.id))
  const map = game.rooms.filter(room => visible.has(room.id)).map(room => {
    const adjacent = here.links.includes(room.id)
    const locked = adjacent ? moveBlock(adventure, game, here, room) : null
    return {
      id: room.id, x: room.x, y: room.y,
      links: seen.has(room.id) ? room.links : room.links.filter(link => seen.has(link)),
      name: seen.has(room.id) ? room.name : 'Nieodkryta komnata',
      kind: seen.has(room.id) ? room.kind : null,
      current: room.id === game.roomId, adjacent, locked, finaleLock: !!locked && room.kind === 'boss',
      finale: room.kind === 'boss' && (adjacent || seen.has(room.id)),
      hint: hints.has(room.id) || story?.trail === room.id && room.kind !== 'boss',
      questHint: hints.has(room.id), requiredHint: hints.get(room.id) === true, storyHint: story?.trail === room.id,
      reachable: game.phase === 'map' && adjacent && !locked,
      resolved: game.resolved.includes(room.id),
      blocksDiscovery: seen.has(room.id) && (room.kind === 'trap' || !!room.chapter) && !game.resolved.includes(room.id),
    }
  })
  const combat = game.combat
  const incomingWeak = combat ? weakThreat(combat) : false
  const equipment = (adventure.items ?? []).filter(item => game.equipment[item.slot] === item.id)
  const stats = equipmentStats(adventure, game.equipment)
  const cardReward = game.reward?.kind === 'cards' ? game.reward : null
  const itemId = game.reward?.kind === 'item' ? game.reward.item : null
  const itemReward = adventure.items?.find(item => item.id === itemId)
  const removalPrice = battleRemovalPrice(adventure, game)
  const removalChoices = removalPrice !== undefined && !cardReward?.removed ? removableCards(adventure, game.deck) : []
  const reward = itemReward ? { kind: 'item' as const, item: itemReward, current: equipment.find(item => item.slot === itemReward.slot) }
    : cardReward ? { kind: 'cards' as const, battleGold: cardReward.battleGold,
      taken: adventure.cards.find(card => card.id === cardReward.taken),
      removed: adventure.cards.find(card => card.id === cardReward.removed),
      removal: removalPrice === undefined ? null : { price: removalPrice, choices: removalChoices, affordable: game.gold >= removalPrice },
      offers: cardReward.taken ? [] : cardReward.offers.map(id => cardChoices(adventure, game.deck, id)) } : null
  return {
    phase: game.phase, hp: game.hp, maxHp: game.maxHp, gold: game.gold, wins: game.wins, deck: game.deck,
    deckLimit: adventure.rules.deck ? adventure.rules.deck.max : 5,
    battleRules: { energy: adventure.rules.energy, draw: adventure.rules.draw,
      openingDraw: adventure.rules.openingDraw ?? adventure.rules.draw },
    threatRules: adventure.rules.threat,
    intro: story?.intro ?? adventure.intro,
    explored: game.visited.length, total: game.rooms.length, threat: game.visited.length - 1, story,
    finale: finale && {
      id: finale.id, name: finale.name,
      enemies: (finale.enemies ?? (finale.enemy ? [finale.enemy] : [])).map(id => adventure.enemies.find(enemy => enemy.id === id)!.name),
      description: adventure.expedition?.story?.briefing ?? finale.description,
    },
    threatBonus: threatAt(adventure, game.visited.length - 1), map, log: game.log, equipment, stats, reward, expedition: observeExpedition(adventure, game, here),
    room: { id: here.id, kind: here.kind, name: here.name, description: here.description, heal: here.heal,
      chapter: here.chapter, resolved: game.resolved.includes(here.id),
      canOpenChest: here.kind === 'chest' && !!here.loot && !game.resolved.includes(here.id) },
    combat: combat && {
      foes: combat.foes.filter(foe => foe.hp > 0).map(foe => {
        const base = currentIntent(foe)
        const intent = base.kind === 'attack' ? { ...base, amount: attackValue(base.amount, foe.effects, combat.effects) } : base
        return { key: foe.key, name: foe.enemy.name, art: foe.enemy.art, maxHp: foe.enemy.hp, hp: foe.hp, block: foe.block,
          intent, secondPhase: foe.secondPhase, effects: foe.effects, canSummon: !foe.summoned && combat.foes.filter(enemy => enemy.hp > 0).length < 3,
        }
      }),
      target: combat.target, effects: combat.effects, counter: combat.counter, turn: combat.turn,
      energy: combat.energy, block: combat.block, drawCount: combat.draw.length, discardCount: combat.discard.length,
      focus: { cost: focusCost, state: combat.focus, incomingWeak },
      hand: combat.hand.map(instance => {
        const card = adventure.cards.find(card => card.id === instance.cardId)!
        const damage = card.effect === 'attack' ? cardHits(card, combat, stats.attack)
          .reduce((total, { foe, amount }) => total + Math.min(foe.hp, Math.max(0, amount - (card.piercing ? 0 : foe.block))), 0) : undefined
        return { ...card, key: instance.key, used: instance.used, damage }
      }),
    },
  }
}

export type GameView = ReturnType<typeof observe>
