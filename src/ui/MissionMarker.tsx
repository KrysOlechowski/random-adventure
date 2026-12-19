import { Clock3, Flag, ScrollText } from 'lucide-react'
import type { MissionMarker } from '../engine/game'
import styles from './map.module.css'

export const missionKinds = { main: 'Misja główna', side: 'Misja poboczna' }
export const missionStates = { available: 'Do przyjęcia', active: 'W toku', complete: 'Ukończona', expired: 'Termin minął' }

export function MissionSymbol({ kind, timed = false }: { kind: MissionMarker['kind']; timed?: boolean }) {
  const Icon = kind === 'main' ? Flag : ScrollText
  return <span className={styles.missionSymbol} data-mission-kind={kind} aria-hidden="true">
    <span className={styles.missionShape}><Icon size={14} strokeWidth={2.5} /></span>
    {timed && <Clock3 size={13} className={styles.missionClock} />}
  </span>
}
