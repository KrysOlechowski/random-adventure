import { buildLayout } from '../generator/layout.ts'
import { announcedIntent, cardForInstance, controlChance, endCombatTurn, focus, focusCost, hasUses, noDraw, playCard, resolveCard, sacrificeCard, startCombat, supportedAlly, weakThreat, type CombatEvent } from './combat.ts'
import { cardSteps, attackValue, enemyLevel, hasStep, scaleIntentAttack } from './effects.ts'
import { afterPurchase, battleModifiers, interact, moveBlock, observeExpedition, onMove, openMerchant, questTrails, updateQuests } from './expedition.ts'
import { note } from './log.ts'
import { shuffle } from './random.ts'
import { acceptsDeck, battleRemovalPrice, cardChoices, deckWithReward, deckWithoutCard, equipmentStats, removableCards } from './rewards.ts'
import { availableRest, changePressure, pressureView, threatAt } from './threat.ts'
import { observeStory } from './story.ts'
import { afterBattleReward, changeDeck, newDeckState, ownedCards, upgradeOptions } from './upgrades.ts'
import type { Action, Adventure, Game, Room, Seeds } from './types.ts'

export type MissionMarker = {
  id: string
  name: string
  kind: 'main' | 'side'
  status: 'available' | 'active' | 'complete' | 'expired'
  timed: boolean
}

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
  if (moved.world && (moved.world.merchant || moved.world.shops)) moved.world = { ...moved.world, merchant: moved.world.shops?.[room.id] ?? null }
  const arrived = onMove(adventure, moved, !known)
  if ((!room.enemy && !room.enemies?.length) || game.resolved.includes(room.id)) return arrived
  const modifiers = battleModifiers(adventure, room.kind === 'boss' && adventure.expedition?.pressure ? arrived : game, room)
  const started = startCombat(adventure, arrived, room, modifiers)
  const { foes } = started.combat
  return note({ ...arrived, phase: 'combat', ...started }, foes.length === 1 ? foes[0].enemy.name : room.name)
}

function settle(adventure: Adventure, game: Game, room: Room, result: ReturnType<typeof endCombatTurn>): Game {
  const objective = result.combat.objective
  const wonFight = result.hp > 0 && result.combat.foes.every(foe => !foe.hp)
  const resolvedObjective = objective && objective.status !== 'active' ? objective.status : undefined
  const finale = room.kind === 'boss'
  const earnsGold = !finale || adventure.rules.finaleRewards !== false
  const gold = earnsGold ? result.combat.gold + (resolvedObjective === 'success' ? objective!.goal.gold : 0) : 0
  let changed: Game = { ...game, hp: result.hp, combat: result.combat, rng: result.rng,
    ...((wonFight || result.hp === 0) && resolvedObjective && { objectives: { ...game.objectives, [room.id]: resolvedObjective } }),
  }
  const outcome = resolvedObjective && game.combat?.objective?.status === 'active'
    ? (resolvedObjective === 'success' ? objective!.goal.success : objective!.goal.failure) : undefined
  if (outcome && resolvedObjective === 'failure') {
    changed = changePressure(adventure, changed, objective?.goal.failurePressure ?? 0, outcome)
  }
  if (result.hp === 0) return note({ ...changed, phase: 'defeat', combat: null }, [result.message, outcome].filter(Boolean).join(' · '))
  if (!wonFight) return note(changed, [result.message, outcome].filter(Boolean).join(' · '))

  const won: Game = {
    ...changed, combat: null, phase: finale ? 'victory' : 'map',
    resolved: [...game.resolved, room.id], gold: game.gold + gold, wins: game.wins + 1,
  }
  if (won.world?.committedCard !== undefined) {
    const { committedCard: _, ...world } = won.world
    won.world = world
  }
  if (won.phase === 'map' && adventure.rules.deck) {
    const { items, seed } = shuffle([...new Set(adventure.rules.deck.rewards)], result.rng)
    won.phase = 'reward'
    won.rng = seed
    won.reward = { kind: 'cards', offers: items.slice(0, 3), battleGold: gold }
  }
  const resultWithLog = note(won, ['Zwycięstwo', earnsGold && `+${gold} złota`, outcome].filter(Boolean).join(' · '))
  if (finale) return resultWithLog
  const finished = openMerchant(adventure, updateQuests(adventure, resultWithLog))
  return won.reward ? finished : afterBattleReward(adventure, finished)
}

export function act(adventure: Adventure, game: Game, action: Action, report?: (event: CombatEvent) => void): Game {
  const room = game.rooms.find(room => room.id === game.roomId)!
  switch (action.type) {
    case 'start': {
      if (game.phase !== 'setup') return game
      const starter = adventure.starters.find(starter => starter.id === action.starter)
      return starter && acceptsDeck(adventure, starter.cards)
        ? { ...game, phase: 'map', starterId: starter.id, deck: [...starter.cards],
          ...(adventure.upgrades || adventure.cards.some(card => card.sacrifice)
            ? { deckState: newDeckState(starter.cards.length) } : {}) } : game
    }
    case 'move': {
      if (game.phase !== 'map' || !room.links.includes(action.room)) return game
      const target = game.rooms.find(room => room.id === action.room)!
      return moveBlock(adventure, game, room, target) ? game : enter(adventure, game, target)
    }
    case 'rest': {
      const heal = availableRest(adventure, game, room)
      if (game.phase !== 'map' || !heal || game.resolved.includes(room.id) || game.hp === game.maxHp) return game
      const hp = Math.min(game.maxHp, game.hp + heal)
      return note({ ...game, hp, resolved: [...game.resolved, room.id] }, `Odpoczynek · +${hp - game.hp} PŻ`)
    }
    case 'target': {
      if (game.phase !== 'combat' || !game.combat?.foes.some(foe => foe.key === action.key && foe.hp > 0)) return game
      return { ...game, combat: { ...game.combat, target: action.key } }
    }
    case 'play': {
      if (game.phase !== 'combat' || !game.combat) return game
      const result = playCard(adventure, game, game.combat, action.key, report)
      return result ? settle(adventure, game, room, result) : game
    }
    case 'sacrifice': {
      const combat = game.combat
      if (game.phase !== 'combat' || !combat || combat.sacrificed) return game
      const copy = ownedCards(adventure, game).find(item => item.key === action.key)
      const index = game.deckState?.copies.findIndex(item => item.key === action.key) ?? action.key
      const deck = copy?.card.sacrifice && deckWithoutCard(adventure, game.deck, index)
      if (!deck) return game
      const result = sacrificeCard(adventure.cards, game, combat, action.key, copy.card,
        equipmentStats(adventure, game.equipment), undefined, report, true)
      if (!result) return game
      const changed = { ...game, ...changeDeck(game, deck, index, true) }
      return settle(adventure, result.combat.foes.every(foe => !foe.hp) ? note(changed, result.message) : changed, room, result)
    }
    case 'endTurn':
      return game.phase === 'combat' && game.combat ? settle(adventure, game, room, endCombatTurn(adventure, game, game.combat, report)) : game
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
      const received = note({ ...paid, ...changeDeck(game, deck, action.replace ?? game.deck.length), phase: pending ? 'reward' : 'map',
        reward: pending ? { ...game.reward, taken: action.card } : null },
        `Nowa karta: ${adventure.cards.find(card => card.id === action.card)!.name}`)
      return !pending && !game.reward?.purchase ? afterBattleReward(adventure, received) : received
    }
    case 'removeCard': {
      if (game.reward?.kind !== 'cards' || game.reward.removed) return game
      const price = battleRemovalPrice(adventure, game)
      if (price === undefined || game.gold < price) return game
      const deck = deckWithoutCard(adventure, game.deck, action.index)
      if (!deck) return game
      const id = game.deck[action.index]
      return note({ ...game, ...changeDeck(game, deck, action.index, true), gold: game.gold - price, reward: { ...game.reward, removed: id } },
        `Usunięto kartę: ${adventure.cards.find(card => card.id === id)!.name} · −${price} złota`)
    }
    case 'upgradeCard': {
      if (game.phase !== 'reward' || game.reward?.kind !== 'upgrade') return game
      const offer = upgradeOptions(adventure, game, ownedCards(adventure, game))
      const copy = offer?.copies.find(copy => copy.key === action.key)
      const selected = copy?.options.find(option => option.id === action.upgrade)
      if (!offer?.affordable || !copy || !selected) return game
      const state = game.deckState ?? newDeckState(game.deck.length)
      const copies = [...state.copies]
      const upgrades = [...copy.upgrades, selected.id]
      copies[copy.index] = { key: copy.key, upgrades }
      return note({ ...game, deckState: { ...state, copies }, gold: game.gold - offer.price, phase: 'map', reward: null },
        `${copy.card.name} +${upgrades.length} · ${selected.name}`)
    }
    case 'skipReward': {
      if (game.phase !== 'reward') return game
      return game.reward?.kind === 'cards' && !game.reward.purchase
        ? afterBattleReward(adventure, game) : { ...game, phase: 'map', reward: null }
    }
    case 'acceptQuest':
    case 'npcHeal':
    case 'trap':
    case 'event':
    case 'visitShop':
      return interact(adventure, game, room, action)
  }
}

export function observe(adventure: Adventure, game: Game, previews = true) {
  const here = game.rooms.find(room => room.id === game.roomId)!
  const seen = new Set(game.visited)
  const visible = new Set(game.rooms.filter(room => seen.has(room.id)).flatMap(room => [room.id, ...room.links]))
  const hints = questTrails(adventure, game)
  const story = observeStory(adventure, game)
  const finale = game.rooms.find(room => room.kind === 'boss' && here.links.includes(room.id))
  const map = game.rooms.filter(room => visible.has(room.id)).map(room => {
    const adjacent = here.links.includes(room.id)
    const locked = adjacent ? moveBlock(adventure, game, here, room) : null
    const trails = hints.get(room.id) ?? []
    const giver = seen.has(room.id) && adventure.expedition?.quests.find(quest => quest.id === room.npc?.quest)
    const quests = giver && !trails.some(quest => quest.id === giver.id) ? [...trails, giver] : trails
    const missions: MissionMarker[] = quests.map(quest => ({
      id: quest.id, name: quest.name,
      kind: adventure.expedition?.gate?.requires.includes(quest.id) ? 'main' : 'side',
      status: game.world?.quests[quest.id]?.status ?? 'available',
      timed: quest.limit !== undefined,
    }))
    const mainTrail = story?.trail ?? story?.next?.roomId
    if (mainTrail === room.id || (room.kind === 'boss' && !story?.next && (adjacent || seen.has(room.id)))) {
      missions.unshift({
        id: 'story', name: story?.next?.title ?? adventure.objective, kind: 'main',
        status: game.phase === 'victory' ? 'complete' : 'active', timed: false,
      })
    }
    return {
      id: room.id, x: room.x, y: room.y,
      links: seen.has(room.id) ? room.links : room.links.filter(link => seen.has(link)),
      name: seen.has(room.id) || room.preview ? room.name : 'Nieodkryta komnata',
      kind: seen.has(room.id) ? room.kind : null,
      preview: room.preview ? { kind: room.kind, detail: room.preview, bypass: !!room.bypass } : undefined,
      shortcut: here.shortcut === room.id,
      current: room.id === game.roomId, adjacent, locked, finaleLock: !!locked && room.kind === 'boss',
      finale: room.kind === 'boss' && (adjacent || seen.has(room.id)),
      hint: hints.has(room.id) || story?.trail === room.id && room.kind !== 'boss',
      questHint: hints.has(room.id), requiredHint: trails.some(quest => adventure.expedition?.gate?.requires.includes(quest.id)),
      storyHint: story?.trail === room.id, missions,
      reachable: game.phase === 'map' && adjacent && !locked,
      resolved: game.resolved.includes(room.id),
      blocksDiscovery: seen.has(room.id) && (room.kind === 'trap' || !!room.chapter) && !game.resolved.includes(room.id),
    }
  })
  const combat = game.combat
  const drawableDiscard = combat?.discard.filter(instance =>
    hasUses(cardForInstance(adventure.cards, combat, instance), instance.used)).length ?? 0
  const incomingWeak = combat ? weakThreat(combat) : false
  const equipment = (adventure.items ?? []).filter(item => game.equipment[item.slot] === item.id)
  const stats = equipmentStats(adventure, game.equipment)
  const cardReward = game.reward?.kind === 'cards' ? game.reward : null
  const itemId = game.reward?.kind === 'item' ? game.reward.item : null
  const itemReward = adventure.items?.find(item => item.id === itemId)
  const removalPrice = battleRemovalPrice(adventure, game)
  const removalChoices = removalPrice !== undefined && !cardReward?.removed ? removableCards(adventure, game.deck) : []
  const copies = ownedCards(adventure, game)
  const reward = itemReward ? { kind: 'item' as const, item: itemReward, current: equipment.find(item => item.slot === itemReward.slot) }
    : cardReward ? { kind: 'cards' as const, battleGold: cardReward.battleGold,
      taken: adventure.cards.find(card => card.id === cardReward.taken),
      removed: adventure.cards.find(card => card.id === cardReward.removed),
      removal: removalPrice === undefined ? null : { price: removalPrice, choices: removalChoices, affordable: game.gold >= removalPrice },
      offers: cardReward.taken ? [] : cardReward.offers.map(id => cardChoices(adventure, game.deck, id)) }
    : upgradeOptions(adventure, game, copies)
  const objective = combat?.objective
  const completed = game.objectives?.[here.id]
  const goal = objective?.goal ?? here.objective
  const objectiveView = goal && (objective || completed) ? {
    goal: here.kind === 'boss' && adventure.rules.finaleRewards === false ? { ...goal, gold: 0 } : goal,
    status: objective?.status ?? completed!, hp: objective?.hp,
    remaining: combat && objective?.status === 'active' ? Math.max(0, goal.turns - combat.turn + 1) : 0,
    enemyName: goal.kind === 'protect' ? undefined : adventure.enemies.find(enemy => enemy.id === goal.enemy)?.name,
  } : null
  return {
    phase: game.phase, hp: game.hp, maxHp: game.maxHp, gold: game.gold, wins: game.wins, deck: game.deck, copies,
    deckLimit: adventure.rules.deck ? adventure.rules.deck.max : 5,
    battleRules: { energy: game.baseEnergy ?? adventure.rules.energy, draw: adventure.rules.draw,
      openingDraw: adventure.rules.openingDraw ?? adventure.rules.draw },
    threatRules: adventure.rules.threat, pressure: pressureView(adventure, game),
    intro: story?.intro ?? adventure.intro,
    explored: game.visited.length, total: game.rooms.length, objective: objectiveView, threat: game.world?.pressure ?? game.visited.length - 1, story,
    finale: finale && {
      id: finale.id, name: finale.name,
      enemies: [...(finale.enemies ?? (finale.enemy ? [finale.enemy] : [])),
        ...[battleModifiers(adventure, game, finale).helper].filter(Boolean)].map(id => adventure.enemies.find(enemy => enemy.id === id)!.name),
      description: adventure.expedition?.story?.briefing ?? finale.description,
    },
    threatBonus: threatAt(adventure, game.visited.length - 1), map, log: game.log, equipment, stats, reward, expedition: observeExpedition(adventure, game, here),
    room: { id: here.id, kind: here.kind, name: here.name, description: here.description, heal: availableRest(adventure, game, here), preview: here.preview,
      chapter: here.chapter, resolved: game.resolved.includes(here.id),
      canOpenChest: here.kind === 'chest' && !!here.loot && !game.resolved.includes(here.id) },
    combat: combat && {
      foes: combat.foes.filter(foe => foe.hp > 0).map(foe => {
        const baseIntent = announcedIntent(combat, foe)
        const intent = baseIntent.kind === 'sequence' ? { ...baseIntent, effects: baseIntent.effects.map(step =>
          step.kind === 'attack' ? { ...step, amount: attackValue(step.amount, foe.effects, step.target === 'objective' ? {} : combat.effects) } : step) }
          : scaleIntentAttack(baseIntent, amount => attackValue(amount, foe.effects, combat.effects))
        const ally = supportedAlly(combat, foe)
        return { key: foe.key, enemyId: foe.enemy.id, name: foe.enemy.name,
          control: foe.control, controlUsed: foe.controlUsed, ally: ally?.enemy.name, art: foe.enemy.art, maxHp: foe.enemy.hp, hp: foe.hp, block: foe.block,
          level: enemyLevel(foe.enemy), intent, baseIntent, secondPhase: foe.secondPhase, effects: foe.effects,
          canSummon: !foe.summoned && combat.foes.filter(enemy => enemy.hp > 0).length < 3,
        }
      }),
      objective, target: combat.target, effects: combat.effects, counter: combat.counter, turn: combat.turn,
      energy: combat.energy, block: combat.block, drawCount: combat.draw.length, discardCount: combat.discard.length,
      drawableDiscard, sacrificed: !!combat.sacrificed,
      focus: { cost: focusCost, state: combat.focus, incomingWeak },
      hand: combat.hand.map(instance => {
        const card = cardForInstance(adventure.cards, combat, instance)
        const events: CombatEvent[] = []
        let drawable = combat.draw.length + drawableDiscard
        const preview = previews
          ? resolveCard(adventure.cards, { hp: game.hp, maxHp: game.maxHp, rng: 0 }, combat,
            instance.key, stats, noDraw, event => {
              if (event.kind === 'draw') {
                const amount = Math.min(drawable, event.requested!)
                drawable -= amount
                events.push({ ...event, amount })
              } else events.push(event)
            }, false, card, false, () => true)
          : null
        const damage = preview && hasStep(card, 'attack') ? events.reduce((total, event) =>
          total + (event.kind === 'attack' ? event.amount : 0), 0) : undefined
        const control = previews ? cardSteps(card).flatMap(step => {
          if (!('chance' in step)) return []
          const event = events.find(event => event.kind === step.kind)
          const target = combat.foes.find(foe => foe.key === combat.target)!
          const chance = preview ? event?.chance ?? 0 : controlChance(combat, target, step)
          const ally = event ? combat.foes.find(foe => foe.key === event.redirectTo) : supportedAlly(combat, target)
          return [{ kind: step.kind, chance, target: target.enemy.name, ally: ally?.enemy.name }]
        }) : []
        return { ...card, key: instance.key, upgrades: combat.variants?.[instance.key]?.upgrades ?? [],
          canSacrifice: !!card.sacrifice && !combat.sacrificed
            && !!deckWithoutCard(adventure, game.deck, copies.findIndex(copy => copy.key === instance.key)),
          control, used: instance.used, damage, preview: preview ? events : undefined }
      }),
    },
  }
}

export type GameView = ReturnType<typeof observe>
