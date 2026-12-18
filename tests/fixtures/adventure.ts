import type { Adventure, Card, Enemy, Generation, RoomContent } from '../../src/engine/types.ts'

const room = (kind: RoomContent['kind'], name: string = kind, content: Partial<RoomContent> = {}): RoomContent =>
  ({ kind, name, description: '', ...content })

const cards: Card[] = [
  { id: 'strike', name: 'Cios', cost: 1, effect: 'attack', amount: 6 },
  { id: 'guard', name: 'Osłona', cost: 1, effect: 'block', amount: 7 },
  { id: 'cleave', name: 'Silny cios', cost: 2, effect: 'attack', amount: 13 },
  { id: 'bastion', name: 'Silna osłona', cost: 2, effect: 'block', amount: 14 },
  { id: 'salve', name: 'Opatrunek', cost: 1, effect: 'heal', amount: 5, uses: 1 },
  { id: 'sweep', name: 'Zamach', cost: 2, effect: 'attack', amount: 8, target: 'all' },
  { id: 'double', name: 'Podwójny cios', cost: 1, effect: 'attack', amount: 4, hits: 2 },
  { id: 'venom', name: 'Trucizna', cost: 1, effect: 'status', amount: 3, status: 'poison', duration: 2 },
  { id: 'rush', name: 'Energia', cost: 0, effect: 'energy', amount: 1, uses: 1 },
  { id: 'plan', name: 'Dobranie', cost: 0, effect: 'draw', amount: 2, uses: 1 },
]
const enemies: Enemy[] = [
  { id: 'sentry', name: 'Przeciwnik', hp: 16, gold: 9, art: '', intents: [
    { kind: 'attack', amount: 5 }, { kind: 'attack', amount: 7 }, { kind: 'block', amount: 4 },
  ] },
  { id: 'support', name: 'Pomocnik', hp: 17, gold: 10, art: '', intents: [
    { kind: 'attack', amount: 4 }, { kind: 'heal', amount: 2 },
  ] },
  { id: 'chief', name: 'Boss', hp: 34, gold: 20, art: '', intents: [
    { kind: 'attack', amount: 8 }, { kind: 'block', amount: 7 }, { kind: 'attack', amount: 10 },
  ], phase: { atHp: 16, intents: [
    { kind: 'attack', amount: 12 }, { kind: 'summon', enemy: 'support' }, { kind: 'block', amount: 5 },
  ] } },
]
const base = {
  id: 'test-adventure', version: 1, title: 'Wyprawa testowa', subtitle: '', objective: '',
  theme: { accent: '', accentLight: '', floor: '', portrait: '', texture: '' },
  rules: { hp: 40, energy: 2, draw: 3, gold: 10 },
  cards, enemies,
  starters: [{ id: 'scout', name: 'Talia testowa', description: '', cards: ['strike', 'cleave', 'guard', 'salve'] }],
}
export const fixedAdventure: Adventure = { ...base, rooms: [
  { ...room('entrance'), id: 'entry', x: 0, y: 1, links: ['guardroom', 'camp'] },
  { ...room('rest', 'Odpoczynek', { heal: 12 }), id: 'camp', x: -1, y: 1, links: ['entry'] },
  { ...room('battle', 'Walka', { enemy: 'sentry' }), id: 'guardroom', x: 0, y: 0, links: ['entry', 'throne'] },
  { ...room('boss', 'Finał', { enemy: 'chief' }), id: 'throne', x: 0, y: -1, links: ['guardroom'] },
] }

const generation: Generation = {
  size: [18, 22], mainPath: [9, 10], counts: { battle: [7, 9], rest: [1, 2] },
  required: ['battle', 'battle', 'rest', 'battle'],
  templates: {
    entrance: [room('entrance')], boss: [room('boss', 'Finał', { enemy: 'chief' })], empty: [room('empty')],
    battle: [room('battle', 'Starcie', { enemy: 'sentry' }), room('battle', 'Starcie z pomocą', { enemy: 'support' })],
    rest: [room('rest', 'Obóz', { heal: 14 })],
  },
}
export const layoutAdventure = { ...base, rules: { ...base.rules,
  threat: { hpEvery: 5, hpStepPercent: 10, hpMaxPercent: 30, attackEvery: 10, attackMax: 2 },
}, generation } satisfies Adventure

export const rewardAdventure = {
  ...layoutAdventure,
  rules: { ...layoutAdventure.rules, deck: { min: 3, max: 5, rewards: cards.map(card => card.id) } },
  items: [
    { id: 'sabre', name: 'Broń', slot: 'weapon', rarity: 'common', attack: 2 },
    { id: 'war-axe', name: 'Druga broń', slot: 'weapon', rarity: 'common', attack: 3 },
    { id: 'buckler', name: 'Tarcza', slot: 'shield', rarity: 'common', defense: 2 },
    { id: 'mail', name: 'Pancerz', slot: 'armor', rarity: 'common', hp: 6 },
  ],
  generation: { ...generation, counts: { ...generation.counts, chest: [3, 4] },
    required: ['chest', ...generation.required],
    templates: { ...generation.templates,
      battle: [...generation.templates.battle, room('battle', 'Grupa', { enemies: ['sentry', 'support', 'sentry'] })],
      chest: [
        room('chest', 'Broń', { loot: { item: 'sabre', gold: 6 } }),
        room('chest', 'Druga broń', { loot: { item: 'war-axe' } }),
        room('chest', 'Tarcza', { loot: { item: 'buckler', heal: 4 } }),
        room('chest', 'Pancerz', { loot: { item: 'mail' } }),
      ],
    },
  },
} satisfies Adventure

export const missionAdventure = {
  ...rewardAdventure,
  generation: { ...rewardAdventure.generation,
    counts: { ...rewardAdventure.generation.counts, npc: [2, 3], trap: [1, 2], event: [1, 2] },
    required: ['npc', 'chest', 'battle', 'battle', 'trap', 'rest', 'battle'],
    templates: { ...rewardAdventure.generation.templates,
      npc: [room('npc', 'Zleceniodawca', { npc: { name: 'Zleceniodawca', quest: 'passage' } }),
        room('npc', 'Poszukiwacz', { npc: { name: 'Poszukiwacz', quest: 'seal' } }), room('npc', 'Medyk', { npc: { name: 'Medyk', heal: 5 } })],
      trap: [room('trap', 'Przeszkoda', { trap: { damage: 5, toll: 4, check: { stat: 'defense', minimum: 2 } } })],
      event: [room('event', 'Decyzja', { event: [{ id: 'oath', label: 'Osłona', gold: -4, modifier: 'barrier' }] })],
    },
  },
  expedition: {
    quests: [
      { id: 'passage', name: 'Dostęp do finału', description: 'Wygraj dwie walki.', goal: { kind: 'wins', amount: 2 }, gold: 12 },
      { id: 'seal', name: 'Znalezisko', description: 'Odwiedź wskazane miejsce.', goal: { kind: 'visit', site: 'cache' }, gold: 15, limit: 4 },
    ],
    gate: { requires: ['passage'], weakenedBy: { quest: 'seal', hp: 6 } },
    modifiers: [{ id: 'barrier', name: 'Osłona', discoveries: 3, startBlock: 4 }],
    merchant: { afterWins: [2, 5], stock: [
      { id: 'salve', kind: 'heal', amount: 10, price: 12 },
      { id: 'prune', kind: 'remove', price: 15 },
      { id: 'double', kind: 'card', card: 'double', price: 25 },
      { id: 'buckler', kind: 'item', item: 'buckler', price: 15 },
    ] },
  },
} satisfies Adventure

export const searchAdventure = { ...missionAdventure, expedition: { ...missionAdventure.expedition,
  gate: { requires: ['seal'] }, quests: missionAdventure.expedition.quests.map(quest => ({ ...quest, limit: undefined })),
} } satisfies Adventure
