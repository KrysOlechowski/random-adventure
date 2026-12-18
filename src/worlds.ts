import pumps from '../adventures/sluice-below.json'
import type { Adventure } from './engine/types'

const modules = import.meta.glob<Adventure>('../adventures/*.json', { eager: true, import: 'default' })
const archives = import.meta.glob<Adventure>('../adventures/legacy/*.json', { eager: true, import: 'default' })
const adventures = Object.values(modules)
const versions = [...adventures, ...Object.values(archives)]
export const defaultAdventure = pumps as unknown as Adventure

export function getAdventure(id: string, version?: number) {
  return versions.find(world => world.id === id && (version === undefined || world.version === version))
}

export default adventures
