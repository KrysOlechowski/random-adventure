import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultAdventure, getAdventure } from './worlds'
import { act, createGame } from './engine/game'
import { updateExpeditionSave, upgradeSave } from './engine/save'
import type { Action, Game, Seeds } from './engine/types'


interface Store {
  game: Game
  send: (action: Action) => void
  reset: (id?: string) => void
}

function randomSeeds(): Seeds {
  const [map, combat] = crypto.getRandomValues(new Uint32Array(2))
  return { map, combat }
}

export const useGame = create<Store>()(persist((set) => ({
  game: createGame(defaultAdventure, randomSeeds()),
  send: action => set(state => {
    const game = act(getAdventure(state.game.adventure, state.game.version)!, state.game, action)
    return game === state.game ? state : { game }
  }),
  reset: id => set(state => ({ game: createGame(getAdventure(id ?? state.game.adventure) ?? defaultAdventure, randomSeeds()) })),
}), {
  name: 'random-adventure-save',
  version: 2,
  migrate: upgradeSave,
  partialize: state => ({ game: state.game }),
  merge: (saved, state) => {
    const game = (saved as { game?: Game } | undefined)?.game
    const latest = game && getAdventure(game.adventure)
    const previous = game && getAdventure(game.adventure, game.version)
    return game && latest && previous ? { ...state, game: updateExpeditionSave(game, latest, previous) } : state
  },
}))
