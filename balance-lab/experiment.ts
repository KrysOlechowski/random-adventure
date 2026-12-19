import { intentSteps, scaleIntentAttack } from '../src/engine/effects.ts'
import type { Adventure, Enemy, Intent, RoomContent } from '../src/engine/types.ts'
import { neutral, tuneAdventure } from '../src/simulation/tuning.ts'
import { combatPolicies, defaultCombatPolicy, defaultExpeditionPolicy, expeditionPolicies, strategies,
  type CombatPolicy, type ExpeditionPolicy, type Strategy } from '../src/simulation/types.ts'

export const maxTrials = 512
export const seedSpace = 0x100000000
export const strategyDescriptions: Record<Strategy, { name: string; detail: string }> = {
  balanced: { name: 'Zrównoważona', detail: 'Równoważy ofensywę, obronę i leczenie. Domyślnie używa planera i polityki competent.' },
  offense: { name: 'Ofensywna', detail: 'Preferuje obrażenia i szybsze pokonywanie wrogów.' },
  defense: { name: 'Defensywna', detail: 'Wyżej wycenia blok i bezpieczeństwo w walce.' },
  explore: { name: 'Eksploracyjna', detail: 'Preferuje odkrywanie komnat i odkłada finał przy polityce legacy.' },
  rush: { name: 'Szybki finał', detail: 'Preferuje krótsze trasy do celu przy polityce legacy.' },
  cautious: { name: 'Ostrożna', detail: 'Wyżej wycenia leczenie i zachowanie zdrowia.' },
  random: { name: 'Losowa', detail: 'Punkt odniesienia z losowymi decyzjami. Jawna polityka walki zastępuje losowanie w walce.' },
}

const multiplier = { min: 0.25, max: 3, step: 0.05, defaultValue: 1 }
const absolute = (value: number | undefined, min: number, max: number) => ({
  min: Math.min(min, value ?? min), max: Math.max(max, value ?? max), step: 1, defaultValue: value,
})
const uniformCost = (offers: { price: number }[] | undefined) => {
  const values = [...new Set(offers?.map(offer => offer.price))]
  return values.length === 1 ? values[0] : undefined
}

export function parameters(adventure: Adventure) {
  const stock = adventure.expedition?.merchant?.stock
  const rules = adventure.rules
  return {
    rewardGold: { section: 'Ekonomia', label: 'Mnożnik złota z nagród', ...multiplier,
      help: 'Złoto z walk, skrzyń, misji i dodatnich nagród wydarzeń. Dodatnie kwoty po zaokrągleniu mają minimum 1.' },
    merchantPrice: { section: 'Ekonomia', label: 'Mnożnik cen handlarzy', ...multiplier,
      defaultValue: stock?.length ? 1 : undefined, help: 'Skaluje ceny w sklepie. Zmienione koszty usług wpisane poniżej mają pierwszeństwo.' },
    startingGold: { section: 'Ekonomia', label: 'Złoto na początku', ...absolute(rules.gold, 0, 100),
      help: 'Złoto dostępne przed pierwszą decyzją.' },
    healCost: { section: 'Ekonomia', label: 'Koszt leczenia u handlarza', ...absolute(uniformCost(stock?.filter(offer => offer.kind === 'heal')), 1, 100),
      help: 'Zmiana zastępuje cenę leczenia po zastosowaniu mnożnika sklepu.' },
    shopRemoveCost: { section: 'Ekonomia', label: 'Koszt usunięcia karty u handlarza', ...absolute(uniformCost(stock?.filter(offer => offer.kind === 'remove')), 1, 100),
      help: 'Zmiana zastępuje cenę usunięcia po zastosowaniu mnożnika sklepu.' },
    battleRemoveCost: { section: 'Ekonomia', label: 'Koszt usunięcia karty po walce', ...absolute(rules.deck?.removeAfterBattle, 1, 100),
      help: 'Opłata za usunięcie karty przy nagrodzie za walkę.' },
    health: { section: 'Bohater', label: 'Początkowe maksymalne PŻ', ...absolute(rules.hp, 1, 120),
      help: 'Limit i aktualne zdrowie przy rozpoczęciu. Premie talii startowej nadal obowiązują.' },
    energy: { section: 'Bohater', label: 'Bazowa energia na turę', ...absolute(rules.energy, 1, 6),
      help: 'Energia na początku i po odnowieniu tury. Planer korzysta z widocznej energii.' },
    draw: { section: 'Bohater', label: 'Dobierane karty na turę', ...absolute(rules.draw, 1, 10),
      help: 'Bazowa wielkość doboru. Osobna wartość pierwszej ręki ma pierwszeństwo.' },
    openingDraw: { section: 'Bohater', label: 'Dobierane karty w pierwszej turze', ...absolute(rules.openingDraw, 1, 10),
      help: 'Bazowy dobór przy wejściu do walki, jeśli wyprawa definiuje go osobno.' },
    enemyHp: { section: 'Przeciwnicy', label: 'Mnożnik PŻ zwykłych wrogów', ...multiplier,
      help: 'Skaluje bazowe PŻ i progi faz zwykłych wrogów, również posiłków.' },
    enemyAttack: { section: 'Przeciwnicy', label: 'Mnożnik obrażeń zwykłych wrogów', ...multiplier,
      help: 'Skaluje wartości zamiarów ataku przed premiami zagrożenia i modyfikatorami.' },
    bossHp: { section: 'Przeciwnicy', label: 'Mnożnik PŻ bossa', ...multiplier,
      help: 'Skaluje bazowe PŻ i próg fazy bossów przed efektami fabularnymi.' },
    bossAttack: { section: 'Przeciwnicy', label: 'Mnożnik obrażeń bossa', ...multiplier,
      help: 'Skaluje zamiary ataku we wszystkich fazach bossa.' },
    healing: { section: 'Pozostałe', label: 'Mnożnik skuteczności leczenia', ...multiplier,
      help: 'Skaluje leczenie bohatera z kart, odpoczynku, skrzyń, NPC, wydarzeń i sklepu.' },
    upgradesEnabled: { section: 'Ulepszenia kart', label: 'Ulepszenia kart włączone',
      ...absolute(adventure.upgrades && Number(adventure.upgrades.enabled !== false), 0, 1),
      help: 'Wyłącza pojawianie się okazji do ulepszenia.' },
    upgradeLimit: { section: 'Ulepszenia kart', label: 'Limit ulepszeń jednej kopii',
      ...absolute(adventure.upgrades?.limit, 0, 6), help: 'Limit zero wyłącza oferty przy zachowaniu tego samego harmonogramu pomiaru.' },
    upgradeFrequency: { section: 'Ulepszenia kart', label: 'Zwycięstwa między okazjami do ulepszeń',
      ...absolute(adventure.upgrades?.everyWins, 1, 30), help: 'Liczba zwykłych zwycięstw przypadająca na okazję.' },
    upgradePrice: { section: 'Ulepszenia kart', label: 'Mnożnik ceny ulepszeń', ...multiplier,
      defaultValue: adventure.upgrades?.price ? 1 : undefined, help: 'Skaluje cenę w złocie i zaokrągla do pełnych monet.' },
  }
}

export type Parameter = keyof ReturnType<typeof parameters>
export type Overrides = Partial<Record<Parameter, number>>
export type ExperimentInput = {
  adventure: string; name: string; trials: number; seed: number; compare: boolean
  strategy: Strategy; combatPolicy: CombatPolicy | 'auto'; expeditionPolicy: ExpeditionPolicy | 'auto'; overrides: Overrides
}
export type ExperimentStatus = 'running' | 'cancelling' | 'completed' | 'cancelled' | 'failed' | 'interrupted'
export type Comparison = { metric: string; base?: number; variant?: number; delta?: number; baseN: number; variantN: number; rate?: boolean }
export type ExperimentJob = {
  id: string; name: string; date: string; status: ExperimentStatus; path: string; error?: string
  completed: number; total: number; elapsedMs: number; comparison?: Comparison[]
}
export type ExperimentAdventure = {
  key: string; id: string; version: number; name: string; parameters: ReturnType<typeof parameters>
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Oczekiwano obiektu konfiguracji.')
  return value as Record<string, unknown>
}

function bounded(value: unknown, min: number, max: number, step: number, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(label + ' — dozwolony zakres ' + min + '–' + max + '.')
  }
  const units = (value - min) / step
  if (Math.abs(units - Math.round(units)) > 1e-8) throw new Error(label + ' — dozwolony krok ' + step + '.')
  return Number((min + Math.round(units) * step).toFixed(8))
}

function choice<T extends string>(value: unknown, options: readonly T[], label: string): T {
  const selected = options.find(option => option === value)
  if (selected === undefined) throw new Error('Nieznana wartość pola „' + label + '”.')
  return selected
}

export function validateExperiment(base: Adventure, input: unknown): ExperimentInput {
  const config = object(input)
  const adventure = choice(config.adventure, [base.id + '@' + base.version], 'Wyprawa')
  if (typeof config.name !== 'string' || config.name.length > 80) throw new Error('Nazwa może mieć najwyżej 80 znaków.')
  if (typeof config.compare !== 'boolean') throw new Error('Niepoprawna opcja porównania.')
  const trials = bounded(config.trials, 1, maxTrials, 1, 'Liczba symulacji na wariant')
  const seed = bounded(config.seed, 0, seedSpace - trials, 1, 'Początkowy seed')
  const strategy = choice(config.strategy, strategies, 'Strategia')
  const combatPolicy = choice(config.combatPolicy, ['auto', ...combatPolicies], 'Polityka walki')
  const expeditionPolicy = choice(config.expeditionPolicy, ['auto', ...expeditionPolicies], 'Polityka eksploracji')
  const available = parameters(base)
  const overrides: Overrides = {}
  for (const [key, value] of Object.entries(object(config.overrides))) {
    if (!Object.hasOwn(available, key)) throw new Error('Nieznany parametr eksperymentu.')
    const name = key as Parameter
    const { defaultValue, min, max, step, label } = available[name]
    if (defaultValue === undefined) throw new Error(label + ' — niedostępny w tej wyprawie.')
    const normalized = bounded(value, min, max, step, label)
    if (normalized !== defaultValue) overrides[name] = normalized
  }
  return { adventure, name: config.name.trim(), trials, seed, compare: config.compare, strategy, combatPolicy, expeditionPolicy, overrides }
}

export function effectivePolicies(input: ExperimentInput) {
  return {
    combatPolicy: input.combatPolicy === 'auto' ? input.strategy === 'random' ? undefined
      : defaultCombatPolicy(input.strategy) : input.combatPolicy,
    expeditionPolicy: input.expeditionPolicy === 'auto' ? defaultExpeditionPolicy(input.strategy) : input.expeditionPolicy,
  }
}

const enemyIds = (room: RoomContent) => room.enemies ?? (room.enemy ? [room.enemy] : [])
const scaled = (value: number, factor: number) => value === 0 ? 0 : Math.max(1, Math.round(value * factor))

function scaleEnemy(enemy: Enemy, hpFactor: number, attackFactor: number): Enemy {
  if (hpFactor === 1 && attackFactor === 1) return enemy
  const hp = scaled(enemy.hp, hpFactor)
  const scaleAttack = (intent: Intent) => scaleIntentAttack(intent, amount => scaled(amount, attackFactor))
  return { ...enemy, hp, intents: enemy.intents.map(scaleAttack),
    ...(enemy.phase && { phase: { atHp: hpFactor === 1 ? enemy.phase.atHp
      : Math.min(Math.max(1, hp - 1), scaled(enemy.phase.atHp, hpFactor)),
    intents: enemy.phase.intents.map(scaleAttack) } }),
  }
}

export function applyOverrides(base: Adventure, overrides: Overrides): Adventure {
  if (!Object.keys(overrides).length) return base
  const tuned = tuneAdventure(base, { ...neutral, gold: overrides.rewardGold ?? 1, price: overrides.merchantPrice ?? 1,
    healing: overrides.healing ?? 1 })
  const { expedition } = tuned
  const merchant = expedition?.merchant
  const rules = { ...tuned.rules, hp: overrides.health ?? tuned.rules.hp, gold: overrides.startingGold ?? tuned.rules.gold,
    energy: overrides.energy ?? tuned.rules.energy, draw: overrides.draw ?? tuned.rules.draw }
  if (rules.maxEnergy !== undefined) rules.maxEnergy = Math.max(rules.maxEnergy, rules.energy)
  if (overrides.openingDraw !== undefined) rules.openingDraw = overrides.openingDraw
  if (rules.deck && overrides.battleRemoveCost !== undefined) rules.deck = { ...rules.deck, removeAfterBattle: overrides.battleRemoveCost }

  const ordinaryHp = overrides.enemyHp ?? 1
  const ordinaryAttack = overrides.enemyAttack ?? 1
  const bossHp = overrides.bossHp ?? 1
  const bossAttack = overrides.bossAttack ?? 1
  const design = tuned.generation?.route
  const mapRooms = design ? [...design.spine.flat(), ...design.branches.flatMap(branch => branch.rooms.flat())]
    : tuned.generation ? Object.values(tuned.generation.templates).flatMap(rooms => rooms ?? [])
      : tuned.rooms.flatMap(room => [room, ...(room.variants ?? []).map(variant => ({ ...room, ...variant }))])
  const bossIds = new Set(mapRooms.filter(room => room.kind === 'boss').flatMap(enemyIds))
  const ordinaryIds = new Set([...mapRooms, ...(expedition?.story?.chapters.map(chapter => chapter.room) ?? [])]
    .filter(room => room.kind !== 'boss').flatMap(enemyIds))
  for (const enemy of tuned.enemies) for (const intent of [...enemy.intents, ...(enemy.phase?.intents ?? [])]) {
    for (const step of intentSteps(intent)) if (step.kind === 'summon') ordinaryIds.add(step.enemy)
  }
  if ((ordinaryHp !== bossHp || ordinaryAttack !== bossAttack)
      && [...bossIds].some(id => ordinaryIds.has(id))) {
    throw new Error('Ta wyprawa współdzieli definicję bossa i zwykłego wroga. Ustaw jednakowe mnożniki obu grup.')
  }
  const enemies = tuned.enemies.map(enemy => bossIds.has(enemy.id)
    ? scaleEnemy(enemy, bossHp, bossAttack) : scaleEnemy(enemy, ordinaryHp, ordinaryAttack))
  return { ...tuned, version: base.version, rules, enemies,
    ...(tuned.upgrades && { upgrades: { ...tuned.upgrades,
      enabled: overrides.upgradesEnabled === undefined ? tuned.upgrades.enabled : overrides.upgradesEnabled === 1,
      limit: overrides.upgradeLimit ?? tuned.upgrades.limit,
      everyWins: overrides.upgradeFrequency ?? tuned.upgrades.everyWins,
      price: Math.round(tuned.upgrades.price * (overrides.upgradePrice ?? 1)),
    } }),
    ...(expedition && merchant && { expedition: { ...expedition, merchant: { ...merchant,
      stock: merchant.stock.map(offer => ({ ...offer, price: offer.kind === 'heal' ? overrides.healCost ?? offer.price
        : offer.kind === 'remove' ? overrides.shopRemoveCost ?? offer.price : offer.price })),
    } } }),
  }
}

export const statusLabels: Record<ExperimentStatus, string> = {
  running: 'W toku', cancelling: 'Anulowanie', completed: 'Ukończony', cancelled: 'Anulowany',
  failed: 'Błąd wykonania', interrupted: 'Przerwany',
}
