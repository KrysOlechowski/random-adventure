import type { Adventure, Intent, RoomContent } from '../engine/types.ts'

export const neutral = {
  enemyHp: 1, attack: 0, enemyEffects: 1, healing: 1, price: 1, gold: 1, cards: 1, events: 0,
}
export type Tuning = typeof neutral
export type Bounds = Record<keyof Tuning, readonly [number, number]>

export const defaultBounds: Bounds = {
  enemyHp: [.8, 1.4], attack: [-2, 3], enemyEffects: [.8, 1.25], healing: [.75, 1.25],
  price: [.75, 1.25], gold: [.8, 1.2], cards: [.85, 1.15], events: [-1, 1],
}

export function tuneAdventure(base: Adventure, tuning: Tuning): Adventure {
  const size = (value: number, scalar: number) => value === 0 ? 0 : Math.max(1, Math.round(value * scalar))
  const healing = (value: number | undefined) => value === undefined ? undefined : size(value, tuning.healing)
  const gold = (value: number | undefined) => value === undefined ? undefined : size(value, tuning.gold)
  const intent = (value: Intent): Intent => {
    switch (value.kind) {
      case 'attack': return { ...value, amount: Math.max(1, value.amount + tuning.attack) }
      case 'status': return { ...value, amount: size(value.amount, tuning.enemyEffects) }
      case 'heal': return { ...value, amount: size(value.amount, tuning.enemyEffects) }
      case 'sequence': return { ...value, effects: value.effects.map(step => {
        if (step.kind === 'attack') return { ...step, amount: Math.max(1, step.amount + tuning.attack) }
        if (step.kind === 'heal' || step.kind === 'status') return { ...step, amount: size(step.amount, tuning.enemyEffects) }
        return step
      }) }
      default: return value
    }
  }
  function content<T extends Partial<RoomContent>>(room: T): T {
    return {
      ...room,
      ...(room.heal !== undefined && { heal: healing(room.heal) }),
      ...(room.loot && { loot: { ...room.loot,
        ...(room.loot.heal !== undefined && { heal: healing(room.loot.heal) }),
        ...(room.loot.gold !== undefined && { gold: gold(room.loot.gold) }),
      } }),
      ...(room.npc?.heal !== undefined && { npc: { ...room.npc, heal: healing(room.npc.heal) } }),
      ...(room.event && { event: room.event.map(choice => ({ ...choice,
        ...(choice.hp !== undefined && choice.hp > 0 && { hp: healing(choice.hp) }),
        ...(choice.gold !== undefined && choice.gold > 0 && { gold: gold(choice.gold) }),
      })) }),
    }
  }
  if ((Object.keys(neutral) as (keyof Tuning)[]).every(key => tuning[key] === neutral[key])) return base
  const version = base.version + 1
  const expedition = base.expedition
  const merchant = expedition?.merchant
  const tuned = {
    ...base, version,
    enemies: base.enemies.map(enemy => {
      const hp = size(enemy.hp, tuning.enemyHp)
      return { ...enemy, hp, gold: size(enemy.gold, tuning.gold), intents: enemy.intents.map(intent),
        ...(enemy.phase && { phase: { atHp: Math.min(Math.max(1, hp - 1), size(enemy.phase.atHp, tuning.enemyHp)),
          intents: enemy.phase.intents.map(intent) } }),
      }
    }),
    cards: base.cards.map(card => card.effect === 'sequence' ? { ...card, effects: card.effects.map(step => {
      if ('chance' in step || step.kind === 'cleanse' || step.kind === 'draw' || step.kind === 'energy') return step
      const scalar = step.kind === 'heal' || step.kind === 'status' && step.status === 'regeneration' ? tuning.healing : tuning.cards
      return { ...step, amount: size(step.amount, scalar) }
    }) } : {
      ...card, amount: card.effect === 'draw' || card.effect === 'energy' ? card.amount
        : size(card.amount, card.effect === 'heal' || card.status === 'regeneration' ? tuning.healing : tuning.cards),
    }),
    ...(expedition && { expedition: { ...expedition, quests: expedition.quests.map(quest => ({ ...quest, gold: size(quest.gold, tuning.gold) })),
      ...(expedition.story && { story: { ...expedition.story,
        chapters: expedition.story.chapters.map(chapter => ({ ...chapter, room: content(chapter.room) })) } }),
      ...(merchant && { merchant: { ...merchant, stock: merchant.stock.map(offer => ({
        ...offer, price: size(offer.price, tuning.price),
        ...(offer.kind === 'heal' && { amount: healing(offer.amount) }),
      })) } }),
    } }),
  }
  const config = base.generation
  if (!config) return { ...tuned, generation: undefined, rooms: base.rooms.map(room => ({
    ...content(room), ...(room.variants && { variants: room.variants.map(content) }),
  })) }
  if (config.route) return { ...tuned, rooms: undefined, generation: { ...config, route: {
    ...config.route,
    spine: config.route.spine.map(pool => pool.map(content)),
    branches: config.route.branches.map(branch => ({ ...branch, rooms: branch.rooms.map(pool => pool.map(content)) })),
  } } }
  const counts = { ...config.counts }
  if (counts.event && tuning.events) {
    const [min, max] = counts.event
    const cap = Math.max(min, Math.min(3, max + tuning.events))
    counts.event = [min, cap]
  }
  const templates = Object.fromEntries(Object.entries(config.templates).map(([kind, rooms]) => [kind, rooms.map(content)])) as typeof config.templates
  return { ...tuned, rooms: undefined, generation: { ...config, counts, templates } }
}
