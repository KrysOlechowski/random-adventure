import { act, createGame } from './game.ts'
import type { Action, Adventure, Game, Seeds } from './types.ts'

const formatVersion = 1
// Bump when command resolution, generation or RNG changes incompatibly.
export const rulesVersion = 5

type ReplayStart = { kind: 'seeds'; seeds: Seeds } | { kind: 'snapshot'; game: Game }
type ReplaySource = { kind: 'player' | 'diagnostic' }
  | { kind: 'bot'; seed: number; strategy: string; combatPolicy?: string; expeditionPolicy?: string; deckSize?: number }

export interface Replay {
  formatVersion: number
  rulesVersion: number
  adventure: { id: string; version: number; configuration: Adventure; checksum: string }
  source: ReplaySource
  start: ReplayStart
  initialChecksum: string
  steps: { step: number; action: Action; checksum: string }[]
}

async function checksum(value: unknown) {
  const serialized = JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
      : item)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function recordReplay(adventure: Adventure, game: Game, source: ReplaySource, from: ReplayStart['kind'] = 'snapshot') {
  const start: ReplayStart = from === 'seeds' ? { kind: 'seeds', seeds: game.seeds } : { kind: 'snapshot', game }
  const configurationChecksum = checksum(adventure)
  const initialChecksum = checksum(game)
  const steps: Promise<Replay['steps'][number]>[] = []
  return {
    append(action: Action, after: Game) {
      const step = steps.length + 1
      const command = { ...action }
      steps.push(checksum(after).then(checksum => ({ step, action: command, checksum })))
    },
    async finish(): Promise<Replay> {
      const recordedSteps = Promise.all(steps)
      return {
        formatVersion, rulesVersion, source, start,
        adventure: { id: adventure.id, version: adventure.version, configuration: adventure, checksum: await configurationChecksum },
        initialChecksum: await initialChecksum, steps: await recordedSteps,
      }
    },
  }
}

export class ReplayError extends Error {
  constructor(step: number, detail: string) {
    super(`Krok ${step}: ${detail}`)
    this.step = step
  }

  readonly step: number
}

function isSeed(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff
}

export async function replayCommands(data: unknown, through?: number, onStep?: (before: Game, action: Action) => void) {
  const replay = data as Partial<Replay> | null
  if (replay?.formatVersion !== formatVersion) throw new ReplayError(0, 'Nieobsługiwana wersja formatu odtworzenia.')
  if (replay.rulesVersion !== rulesVersion && replay.rulesVersion !== 4 && replay.rulesVersion !== 3 && replay.rulesVersion !== 2) {
    throw new ReplayError(0, 'Nieobsługiwana wersja reguł silnika.')
  }
  const adventure = replay.adventure?.configuration
  if (!adventure || typeof adventure.id !== 'string' || !Number.isSafeInteger(adventure.version)
      || replay.adventure?.id !== adventure.id || replay.adventure.version !== adventure.version) {
    throw new ReplayError(0, 'Brak konfiguracji wyprawy lub niezgodny identyfikator bądź wersja.')
  }
  if (replay.rulesVersion === 2 && adventure.upgrades) throw new ReplayError(0, 'Ulepszenia wymagają nowszej wersji reguł silnika.')
  if (await checksum(adventure) !== replay.adventure.checksum) {
    throw new ReplayError(0, 'Konfiguracja wyprawy różni się od zapisanej.')
  }
  if (!Array.isArray(replay.steps)) throw new ReplayError(0, 'Brak listy komend.')
  const limit = through ?? replay.steps.length
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > replay.steps.length) {
    throw new ReplayError(0, `Numer kroku musi być z zakresu 0–${replay.steps.length}.`)
  }
  const start = replay.start
  const seeds = start?.kind === 'snapshot' ? start.game?.seeds : start?.kind === 'seeds' ? start.seeds : undefined
  if (!seeds || !isSeed(seeds.map) || !isSeed(seeds.combat)) throw new ReplayError(0, 'Brak poprawnych seedów.')
  let game: Game
  try {
    game = start?.kind === 'snapshot' ? start.game : createGame(adventure, seeds)
  } catch (error) {
    throw new ReplayError(0, `Nie udało się utworzyć stanu początkowego. ${(error as Error).message}`)
  }
  if (game.adventure !== adventure.id || game.version !== adventure.version || await checksum(game) !== replay.initialChecksum) {
    throw new ReplayError(0, 'Rozbieżność stanu początkowego.')
  }
  for (let index = 0; index < limit; index++) {
    const step = index + 1
    const entry = replay.steps[index]
    if (entry?.step !== step || !entry.action || typeof entry.action.type !== 'string') {
      throw new ReplayError(step, 'Brak komendy lub niezgodny numer kroku.')
    }
    let after: Game
    try {
      after = act(adventure, game, entry.action)
    } catch (error) {
      throw new ReplayError(step, `Nie udało się wykonać komendy ${entry.action.type}. ${(error as Error).message}`)
    }
    if (!after || after === game) throw new ReplayError(step, `Odrzucona komenda ${entry.action.type}.`)
    const actual = await checksum(after)
    if (actual !== entry.checksum) {
      throw new ReplayError(step, `Rozbieżność stanu po ${entry.action.type}. Oczekiwano ${entry.checksum}, otrzymano ${actual}.`)
    }
    onStep?.(game, entry.action)
    game = after
  }
  return { step: limit, total: replay.steps.length, game }
}
