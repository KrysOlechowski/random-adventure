import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { defaultAdventure, getAdventure } from './worlds'
import { act, createGame } from './engine/game'
import { recordReplay } from './engine/replay'
import { updateExpeditionSave, upgradeSave } from './engine/save'
import type { Action, Game, Seeds } from './engine/types'

interface Store {
  game: Game
  unavailableSave?: string
  recording?: ReturnType<typeof recordReplay>
  startRecording: () => void
  send: (action: Action) => void
  reset: (id?: string) => void
}

function randomSeeds(): Seeds {
  const [map, combat] = crypto.getRandomValues(new Uint32Array(2))
  return { map, combat }
}

export const useGame = create<Store>()(persist((set) => ({
  game: createGame(defaultAdventure, randomSeeds()),
  startRecording: () => set(state => ({
    recording: recordReplay(getAdventure(state.game.adventure, state.game.version)!, state.game, { kind: 'player' }),
  })),
  send: action => set(state => {
    const game = act(getAdventure(state.game.adventure, state.game.version)!, state.game, action)
    if (game === state.game) return state
    state.recording?.append(action, game)
    return { game }
  }),
  reset: id => set(state => ({
    game: createGame(getAdventure(id ?? state.game.adventure) ?? defaultAdventure, randomSeeds()),
    recording: undefined, unavailableSave: undefined,
  })),
}), {
  name: 'random-adventure-save-current',
  storage: createJSONStorage(() => ({
    // Older saves remain readable at their original key, which this version never writes.
    getItem: name => localStorage.getItem(name) ?? localStorage.getItem('random-adventure-save'),
    setItem: (name, value) => localStorage.setItem(name, value),
    removeItem: name => localStorage.removeItem(name),
  })),
  version: 2,
  migrate: upgradeSave,
  partialize: state => ({ game: state.game }),
  merge: (saved, state) => {
    const game = (saved as { game?: Game } | undefined)?.game
    if (!game) return state
    const latest = getAdventure(game.adventure)
    const previous = getAdventure(game.adventure, game.version)
    return latest && previous ? { ...state, game: updateExpeditionSave(game, getAdventure(game.adventure, 2) ?? latest) }
      : { ...state, unavailableSave: game.adventure }
  },
}))
