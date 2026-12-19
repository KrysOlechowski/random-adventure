import { Clock3, Compass, Crosshair, Hand, Maximize, Minus, Plus, ScrollText } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { GameView } from '../engine/game'
import { RoomTile, type Side } from './RoomTile'
import { MissionSymbol, missionKinds } from './MissionMarker'
import styles from './map.module.css'

type MapRoom = GameView['map'][number]
const spacing = { x: 158, y: 112 }
type Camera = { room: string; mode: 'local' | 'overview'; x: number; y: number; zoom: number }

function localCamera(room: string): Camera {
  return { room, mode: 'local', x: 0, y: 0, zoom: 1 }
}

function sideOf(from: MapRoom, to: MapRoom): Side {
  if (to.x < from.x) return 'west'
  if (to.x > from.x) return 'east'
  return to.y < from.y ? 'north' : 'south'
}

export function DungeonMap({ view, move }: { view: GameView; move?: (room: string) => void }) {
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; offsetX: number; offsetY: number } | null>(null)
  const dragged = useRef(false)
  const current = view.map.find(room => room.current)!
  const [storedCamera, setCamera] = useState(() => localCamera(current.id))
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const camera = storedCamera.room === current.id ? storedCamera : localCamera(current.id)
  const overview = camera.mode === 'overview' || !move
  const scope = overview ? view.map : view.map.filter(room => room.current || room.adjacent)

  const center = {
    x: overview ? (Math.min(...scope.map(room => room.x)) + Math.max(...scope.map(room => room.x))) / 2 : current.x,
    y: overview ? (Math.min(...scope.map(room => room.y)) + Math.max(...scope.map(room => room.y))) / 2 : current.y,
  }
  const position = (room: MapRoom) => ({
    x: (room.x - center.x) * spacing.x,
    y: (room.y - center.y) * spacing.y,
  })
  const width = 108 + 2 * Math.max(...scope.map(room => Math.abs(position(room).x)))
  const height = 114 + 2 * Math.max(...scope.map(room => Math.abs(position(room).y)))
  const fit = viewport.width && viewport.height ? Math.min(1, (viewport.width - 32) / width, (viewport.height - 28) / height) : 1
  const minScale = Math.min(0.55, fit)
  const scale = fit * camera.zoom
  const byId = new Map(view.map.map(room => [room.id, room]))
  const edges = view.map.flatMap(room => room.links.filter(link => link > room.id).map(link => ({
    from: room, to: byId.get(link)!,
  })))

  useEffect(() => {
    const element = surface.current!
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setViewport({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = surface.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1
      const bounds = element.getBoundingClientRect()
      const x = event.clientX - (bounds.left + bounds.width / 2)
      const y = event.clientY - (bounds.top + bounds.height / 2)
      setCamera(stored => {
        const previous = stored.room === current.id ? stored : localCamera(current.id)
        if (!event.ctrlKey && !event.metaKey) {
          return { ...previous, x: previous.x - event.deltaX * unit, y: previous.y - event.deltaY * unit }
        }
        const oldScale = fit * previous.zoom
        const newScale = Math.max(minScale, Math.min(1.7, oldScale * Math.exp(-event.deltaY * unit * 0.012)))
        const factor = newScale / oldScale
        return { ...previous, zoom: newScale / fit, x: x - (x - previous.x) * factor, y: y - (y - previous.y) * factor }
      })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [current.id, fit, minScale])

  function adjustZoom(factor: number) {
    const next = Math.max(minScale, Math.min(1.7, scale * factor))
    setCamera({ ...camera, zoom: next / fit, x: camera.x * next / scale, y: camera.y * next / scale })
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
    dragged.current = false
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offsetX: camera.x, offsetY: camera.y }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    const dx = event.clientX - drag.current.x
    const dy = event.clientY - drag.current.y
    if (!dragged.current && Math.hypot(dx, dy) < 6) return
    if (!dragged.current) event.currentTarget.setPointerCapture(event.pointerId)
    dragged.current = true
    setCamera({ ...camera, x: drag.current.offsetX + dx, y: drag.current.offsetY + dy })
  }

  function follow(room: string, keyboard: boolean) {
    if (!keyboard && dragged.current) return
    setCamera(localCamera(room))
    move?.(room)
  }

  return <div className={styles.map}>
    <header className={styles.mapHeader}>
      <div><Compass size={17} /><h2>Mapa podziemi</h2></div>
      <span>{view.explored} / {view.total} odkrytych</span>
    </header>
    <div className={styles.surface} ref={surface} aria-label="Plansza komnat" onPointerDown={down} onPointerMove={pointerMove}
      onLostPointerCapture={() => { drag.current = null }}
      onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
      <div className={styles.frame} aria-hidden="true" />
      <div className={styles.compass} aria-hidden="true">
        <svg viewBox="0 0 76 87" width="70" height="80">
          <circle cx="38" cy="48" r="22" fill="none" stroke="currentColor" strokeDasharray="1 3" />
          <circle cx="38" cy="48" r="26" fill="none" stroke="currentColor" opacity=".45" />
          <path d="M38 16 43 43 70 48 43 53 38 80 33 53 6 48 33 43z" fill="none" stroke="currentColor" />
          <path d="m38 16 5 27-5 5-5 5 5 27V48L6 48l27-5z" fill="currentColor" opacity=".7"/>
          <path d="m23 33 15 10 15-10-10 15 10 15-15-10-15 10 10-15z" fill="none" stroke="currentColor" opacity=".45"/>
          <text x="38" y="12" textAnchor="middle" fill="currentColor" fontSize="10" fontFamily="serif">N</text>
        </svg>
      </div>
      <div className={styles.origin} style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${scale})` }}>
        <svg className={styles.passages} aria-hidden="true">
          {edges.map(({ from, to }) => {
            const a = position(from)
            const b = position(to)
            return <g key={`${from.id}:${to.id}`} className={from.current || to.current ? styles.nearEdge : undefined}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
            </g>
          })}
        </svg>
        {view.map.map(room => {
          const { x, y } = position(room)
          return <div key={room.id} className={styles.tile} style={{ left: x, top: y }}>
            <RoomTile room={room} sides={room.links.map(link => sideOf(room, byId.get(link)!))} move={move && (keyboard => follow(room.id, keyboard))} />
          </div>
        })}
      </div>
    </div>
    <div className={styles.mapFooter}>
      <div className={styles.legend}>
        <span><i /> Twoja pozycja</span><span><i /> Nieodkryta komnata</span>
        {!move && <span className={styles.replayReachable}><i /> Dostępna</span>}
        <span><MissionSymbol kind="main" /> {missionKinds.main}</span>
        <span><MissionSymbol kind="side" /> {missionKinds.side}</span>
        <span><Clock3 size={13} aria-hidden="true" /> Misja czasowa</span>
      </div>
      <div className={styles.zoom}>
        <button aria-label="Pomniejsz" disabled={scale <= minScale} onClick={() => adjustZoom(1 / 1.15)}><Minus size={16} /></button>
        <span aria-live="polite">{Math.round(scale * 100)}%</span>
        <button aria-label="Przybliż" disabled={scale >= 1.7} onClick={() => adjustZoom(1.15)}><Plus size={16} /></button>
        {move && <><button aria-label="Pokaż odkrytą mapę" title="Pokaż odkrytą mapę" aria-pressed={overview} onClick={() => setCamera({ ...localCamera(current.id), mode: 'overview' })}><Maximize size={15} /></button>
        <button aria-label="Wyśrodkuj na bohaterze" title="Wyśrodkuj na bohaterze" onClick={() => setCamera(localCamera(current.id))}><Crosshair size={16} /></button></>}
      </div>
    </div>
    {!move ? <div className={styles.mapHint}>Zapisana pozycja bohatera · mapa tylko do odczytu</div> : view.phase === 'map' && view.story
      ? <div className={`${styles.mapHint} ${styles.chapterHint}`} aria-live="polite">
        <ScrollText size={17} />
        <div><strong>{view.story.next ? `${view.story.completed.length + 1}/${view.story.total} · ${view.story.next.title}` : 'Finał wyprawy'}</strong>
          <span>{view.story.next?.objective ?? view.story.briefing}</span></div>
      </div>
      : <span className={styles.mapHint}><Hand size={13} /> {view.phase === 'setup' ? 'Wybierz talię, by wyruszyć' : view.phase === 'combat' ? 'Ruch dostępny po walce' : view.phase === 'reward' ? 'Rozstrzygnij nagrodę, by ruszyć' : 'Kliknij sąsiedni kafelek, aby przejść'}</span>}
  </div>
}
