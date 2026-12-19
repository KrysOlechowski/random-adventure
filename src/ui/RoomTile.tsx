import { LockKeyhole } from 'lucide-react'
import type { GameView } from '../engine/game'
import { Hint } from './Hint'
import { MissionSymbol, missionKinds, missionStates } from './MissionMarker'
import { MysteryIcon, roomIcons } from './pieces'
import styles from './map.module.css'

type MapRoom = GameView['map'][number]
export type Side = 'north' | 'south' | 'west' | 'east'

export function RoomTile({ room, sides, move }: { room: MapRoom; sides: Side[]; move?: (keyboard: boolean) => void }) {
  const kind = room.kind ?? room.preview?.kind
  const Icon = room.finale ? roomIcons.boss : kind ? roomIcons[kind] : MysteryIcon
  return <>
    <button type="button" className={styles.room} data-room={room.id} data-kind={room.finale ? 'boss' : room.kind ?? 'unknown'}
      data-current={room.current} data-near={room.adjacent} data-resolved={room.resolved} data-replay-reachable={!move && room.reachable}
      aria-current={room.current ? 'location' : undefined} aria-disabled={!room.reachable || !move} title={room.locked ?? room.preview?.detail}
      tabIndex={room.reachable || room.current ? 0 : -1}
      aria-label={[room.finale ? 'Finał wyprawy' : room.name, room.locked, !move && room.reachable ? 'Dostępna w tym kroku' : null].filter(Boolean).join('. ')}
      onClick={event => { if (room.reachable) move?.(event.detail === 0) }}>
      <span className={styles.tileFloor} />
      <svg className={styles.tileStone} viewBox="0 0 100 74" aria-hidden="true">
        <path d="M2 14 14 2h72l12 12v46L86 72H14L2 60z" />
        <path d="M8 16 16 8h68l8 8v42l-8 8H16l-8-8z" />
        <path d="M10 24h10v-8m59 0v8h11M10 50h10v8m59 0v-8h11M22 13h56M22 61h56" />
        <path d="M21 31h58M21 43h58M29 19v12m42-12v12M42 31v12m18-12v12M33 43v11m33-11v11" className={styles.stoneJoints} />
      </svg>
      {sides.map(side => <span className={styles.doorway} data-side={side} key={side} aria-hidden="true" />)}
      <Icon size={28} strokeWidth={1.5} className={styles.tileIcon} />
      {room.locked && <span className={styles.lockMarker} aria-label={room.locked}><LockKeyhole size={11} /></span>}
      {room.current && <span className={styles.positionMarker}><i /></span>}
    </button>
    {room.missions.length > 0 && <div className={styles.missionMarkers}>
      {room.missions.map(mission => <Hint key={mission.id} label={mission.name}
        description={`${mission.name} · ${missionKinds[mission.kind]}${mission.timed ? ' czasowa' : ''} · ${missionStates[mission.status]}`}>
        <MissionSymbol kind={mission.kind} timed={mission.timed} />
      </Hint>)}
    </div>}
    {(kind || room.finale) && <span className={styles.tileLabel}>{room.finale ? 'Finał' : room.name}</span>}
  </>
}
