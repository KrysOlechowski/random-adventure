import { Archive, ArrowRight, BookOpen, Check, ChevronRight, Coins, Crosshair, Droplets, Flame, Heart, Layers3, Map as MapIcon, Menu, RotateCcw, Shield, ShoppingBag, Skull, Sword, Swords, TriangleAlert, Trophy, UserRound, Sparkles, X, Zap, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { observe, type GameView } from '../engine/game'
import { cardSteps } from '../engine/effects'
import type { Adventure, Slot } from '../engine/types'
import { useGame } from '../store'
import adventures, { getAdventure } from '../worlds'
import { Combat, ObjectivePanel } from './Combat'
import { DungeonMap } from './Map'
import { InteractionOptions, QuestList, Shop, StoryJournal, WorldEffects } from './Expedition'
import { Hint } from './Hint'
import { CardFace, Effects, Health, itemStats, roomIcons, roomLabels, slotInfo, stepText } from './pieces'
import { Rewards } from './Rewards'
import styles from './game.module.css'

type Modal = 'map' | 'deck' | 'quest' | 'menu' | 'encounter' | 'shop' | 'help' | 'finale' | 'sacrifice'
const starterIcons = [Sword, Crosshair, Shield]
const slots = Object.keys(slotInfo) as Slot[]

function Objective({ adventure, view }: { adventure: Adventure; view: GameView }) {
  return <div className={styles.objective}>
    <div className={styles.objectiveIcon}>{view.phase === 'victory' ? <Check size={18} /> : <Skull size={17} />}</div>
    <div><strong>{adventure.objective}</strong><span>{view.phase === 'victory' ? 'Ukończono' : 'Cel wyprawy'}</span></div>
  </div>
}

function Overlay({ title, children, close, shop = false }: { title: string; children: ReactNode; close: () => void; shop?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog className={`${styles.dialog} ${shop ? styles.shopDialog : ''}`} ref={ref} aria-labelledby="modal-title"
    onCancel={close} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className={styles.dialogInner}>
      <div className={styles.dialogHeading}><h2 id="modal-title">{title}</h2><button className={styles.iconButton} aria-label="Zamknij" onClick={close}><X size={20} /></button></div>
      {children}
    </div>
  </dialog>
}

export default function App() {
  const game = useGame(state => state.game)
  const send = useGame(state => state.send)
  const reset = useGame(state => state.reset)
  const unavailableSave = useGame(state => state.unavailableSave)
  const recording = useGame(state => state.recording)
  const startRecording = useGame(state => state.startRecording)
  const [recordingError, setRecordingError] = useState(false)
  const adventure = getAdventure(game.adventure, game.version)!
  const view = observe(adventure, game)
  const expedition = view.expedition
  const completedChapter = view.story?.completed.find(chapter => chapter.roomId === view.room.id)
  const threat = adventure.rules.threat
  const threatHelp = `Rośnie przy pierwszym wejściu do komnaty. Premia dla wrogów w zwykłych walkach wynosi +${view.threatBonus.hpPercent}% PŻ i +${view.threatBonus.attack} do obrażeń ataku.`
  const threatUnit = view.pressure ? 'pkt zagrożenia' : 'nowych komnat'
  const threatDetail = threat && `${threatHelp} Co ${threat.hpEvery} ${threatUnit} wrogowie zyskują +${threat.hpStepPercent}% PŻ (maks. +${threat.hpMaxPercent}%). Co ${threat.attackEvery} ${threatUnit} wrogowie zyskują +1 do obrażeń ataku (maks. +${threat.attackMax}). Boss ma własne statystyki.`
  const [modal, setModal] = useState<Modal | null>(null)
  const [sacrificeKey, setSacrificeKey] = useState<number | null>(null)
  const sacrifice = view.combat?.hand.find(card => card.canSacrifice && card.key === sacrificeKey)
  const [newAdventure, setNewAdventure] = useState<string | null>(null)
  useEffect(() => {
    function toggleHelp(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'm' || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey
        || (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select')))) return
      event.preventDefault()
      setModal(current => current === 'help' ? null : current ?? 'help')
    }
    window.addEventListener('keydown', toggleHelp)
    return () => window.removeEventListener('keydown', toggleHelp)
  }, [])
  const RoomIcon = roomIcons[view.room.kind]
  const modalMap = !!view.combat || !!view.reward
  const end = view.phase === 'victory' || view.phase === 'defeat'
  const color = { '--accent': adventure.theme.accent, '--accent-light': adventure.theme.accentLight,
    '--tile-floor': adventure.theme.floor, '--map-texture': `url("${adventure.theme.texture}")` } as CSSProperties

  function open(which: Modal) {
    setNewAdventure(null)
    setModal(which)
  }

  async function downloadRecording() {
    if (!recording) return
    setRecordingError(false)
    try {
      const replay = await recording.finish()
      const url = URL.createObjectURL(new Blob([JSON.stringify(replay, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `${adventure.id}-przebieg.json`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setRecordingError(true)
    }
  }

  function move(room: string) {
    if (room === view.finale?.id) open('finale')
    else send({ type: 'move', room })
  }

  return <div className={styles.app} style={color}>
    <header className={styles.masthead}>
      <div className={styles.brand}>
        <div className={styles.brandMark}><Swords size={24} strokeWidth={1.45} /></div>
        <div><span className={styles.eyebrow}>{adventure.subtitle}</span><h1>{adventure.title}</h1></div>
      </div>
      <div className={styles.counters}>
        <Counter Icon={Heart} accent="health" label="Zdrowie" value={`${view.hp} / ${view.maxHp}`} />
        <Counter Icon={Coins} label="Złoto" value={view.gold} />
        {adventure.rules.maxEnergy !== undefined && <Counter Icon={Zap} label="Energia na turę" value={view.battleRules.energy} />}
        <Counter Icon={MapIcon} label="Komnaty" value={`${view.explored} / ${view.total}`} />
        {threat && <Counter Icon={Flame} accent="threat" label={view.pressure?.name ?? 'Zagrożenie'} value={view.threat}
          hint={threatHelp} />}
      </div>
      <button className={styles.menuButton} onClick={() => open('menu')} aria-label="Menu gry"><Menu size={19} /><span>Menu</span></button>
    </header>

    <main className={styles.layout}>
      <aside className={`${styles.side} ${styles.heroSide}`} aria-label="Bohater">
        <h2 className={styles.panelTitle}><Shield size={15} /> Bohater</h2>
        <div className={styles.portrait}><img src={adventure.theme.portrait} alt="Portret bohatera" /></div>
        <div className={styles.heroDetails}>
          <h3>Wędrowiec</h3>
          <div className={styles.heroHp}><span><Heart size={13} /> Punkty życia</span><strong>{view.hp}/{view.maxHp}</strong></div>
          <Health hp={view.hp} max={view.maxHp} />
          <div className={styles.traits}><span><Sword size={14} /> Atak <b>+{view.stats.attack}</b></span><span><Shield size={14} /> Obrona <b>+{view.stats.defense}</b></span></div>
          {view.combat && <Effects effects={view.combat.effects} />}
        </div>
        <div className={styles.slotList}>
          <h3>Wyposażenie</h3>
          {slots.map(slot => {
            const { label, Icon } = slotInfo[slot]
            const item = view.equipment.find(item => item.slot === slot)
            return <div key={slot} className={styles.slot}><Icon size={15} /><span>{label}</span>
              {item ? <Hint className={styles.slotItem}
                description={[itemStats(item), item.defense && 'Premia do obrony zwiększa blok z kart obrony.'].filter(Boolean).join('. ')}>
                {item.name}
              </Hint> : <span className={styles.emptySlot} aria-label="Pusty slot">—</span>}
            </div>
          })}
        </div>
      </aside>

      <section className={styles.stage} aria-label={view.combat ? 'Plansza walki' : 'Plansza wyprawy'}>
        {view.combat ? <Combat combat={view.combat} objective={view.objective} finale={view.room.kind === 'boss'} stats={view.stats} log={view.log} play={key => send({ type: 'play', key })}
          sacrifice={key => { setSacrificeKey(key); open('sacrifice') }}
          target={key => send({ type: 'target', key })} endTurn={() => send({ type: 'endTurn' })} focus={() => send({ type: 'focus' })} />
          : view.reward ? <Rewards key={view.room.id} view={view} adventure={adventure} send={send} />
          : end ? <div className={styles.ending}>
            {view.phase === 'victory' ? <Trophy size={50} strokeWidth={1.2} /> : <Skull size={50} strokeWidth={1.2} />}
            <h2>{view.phase === 'victory' ? 'Wyprawa ukończona' : 'Wyprawa dobiegła końca'}</h2>
            <p>{view.phase === 'victory' ? adventure.objective.replace('Pokonaj', 'Pokonano') : view.room.name}</p>
            {view.phase === 'victory' && view.story && <p className={styles.epilogue}>{view.story.ending}</p>}
            <div className={styles.endingStats}><span><MapIcon size={16} /> {view.explored}/{view.total} komnat</span><span><Coins size={16} /> {view.gold} złota</span></div>
            <button className={styles.primary} onClick={() => reset()}><RotateCcw size={16} /> Nowa wyprawa</button>
          </div>
          : <DungeonMap view={view} move={move} />}
      </section>

      <aside className={`${styles.side} ${styles.roomSide}`} aria-label="Komnata i misja">
        <h2 className={styles.panelTitle}><Crosshair size={15} /> Aktualna komnata</h2>
        {!view.combat && view.objective && <ObjectivePanel objective={view.objective} />}
        <div className={styles.roomInfo}>
          <div className={styles.roomBadge}><RoomIcon size={20} strokeWidth={1.6} /><span>{roomLabels[view.room.kind]}</span></div>
          <h3>{view.room.name}</h3>
          <p>{completedChapter?.recap ?? view.room.description}</p>
          {view.room.heal && view.phase === 'map' && (view.room.resolved
            ? <div className={styles.roomNote}><Check size={14} /> Odpoczynek wykorzystany</div>
            : <button className={styles.primary} disabled={view.hp === view.maxHp} onClick={() => send({ type: 'rest' })}><Flame size={15} /> Odpocznij (+{view.room.heal} PŻ)</button>)}
          {view.room.kind === 'chest' && view.phase === 'map' && (view.room.resolved
            ? <div className={styles.roomNote}><Check size={14} /> Skrzynia opróżniona</div>
            : <button className={styles.primary} onClick={() => send({ type: 'openChest' })}><Archive size={15} /> Otwórz skrzynię</button>)}
          {view.phase === 'map' && expedition && <>
            {expedition.npc && (expedition.npc.quest || expedition.npc.heal)
              && <button className={styles.primary} onClick={() => open('encounter')}><UserRound size={15} /> Porozmawiaj</button>}
            {expedition.trap.length > 0 && <button className={styles.primary} onClick={() => open('encounter')}><TriangleAlert size={15} /> Rozwiąż pułapkę</button>}
            {expedition.event.length > 0 && <button className={styles.primary} onClick={() => open('encounter')}><Sparkles size={15} /> Zbadaj wydarzenie</button>}
            {expedition.merchant && <button className={styles.primary} onClick={() => open('shop')}><ShoppingBag size={15} /> Handlarz</button>}
          </>}
          {view.phase === 'map' && view.room.resolved && view.room.kind === 'battle' && <div className={styles.roomNote}><Check size={14} /> Pokonano strażnika</div>}
        </div>
        {view.phase === 'setup' && <section className={styles.starters}>
          {view.intro && <section className={styles.intro} aria-label="Wprowadzenie"><p>{view.intro}</p></section>}
          {unavailableSave && <p role="status">Zapis poprzedniej wyprawy pozostał w przeglądarce. Ta wersja gry otwiera nową wyprawę.</p>}
          <h3>Wybierz talię startową</h3>
          <p className={styles.panelHelp}>
            {adventure.rules.openingDraw
              ? `Na otwarcie do ${adventure.rules.openingDraw} kart, potem do ${adventure.rules.draw} na turę.`
              : `Dobierasz do ${adventure.rules.draw} kart na turę.`}
            {' '}Masz {adventure.rules.energy} energii.
          </p>
          {adventure.starters.map((starter, index) => {
            const Icon = starterIcons[index % starterIcons.length]
            const cards = starter.cards.map(id => adventure.cards.find(card => card.id === id)!.name).join(', ')
            return <button key={starter.id} className={styles.starter} title={cards} onClick={() => send({ type: 'start', starter: starter.id })}>
              <Icon size={19} strokeWidth={1.6} /><span><b>{starter.name}</b><small>{starter.description}</small></span><ChevronRight size={14} />
            </button>
          })}
        </section>}
        {threatDetail && !view.pressure && <section className={styles.quest}>
          <h3><Hint className={styles.threatLabel} description={threatDetail}>
            Zagrożenie <span aria-hidden="true">· {view.threat}</span>
          </Hint></h3>
        </section>}
        {view.pressure && <section className={styles.quest}>
          <h3>{threatDetail ? <Hint className={styles.threatLabel} description={threatDetail}>
            {view.pressure.name} <span aria-hidden="true">· {view.pressure.value}</span>
          </Hint> : `${view.pressure.name} · ${view.pressure.value}`}</h3>
          <p>+{view.pressure.discovery} przy odkryciu komnaty. {view.pressure.reason}</p>
          {view.pressure.current && <p>{view.pressure.current.detail}</p>}
          {view.pressure.next && <p>Próg {view.pressure.next.at} · {view.pressure.next.detail}</p>}
        </section>}
        {expedition?.fieldCard && <div className={styles.roomLog}>{expedition.fieldCard} odpoczywa przez następną walkę.</div>}
        {view.phase === 'map' && view.map.some(tile => tile.adjacent && !tile.kind && tile.preview && !tile.finale) &&
          <section className={styles.quest}><h3>Sąsiednie przejścia</h3>
            {view.map.filter(tile => tile.adjacent && !tile.kind && tile.preview && !tile.finale).map(tile =>
              <p key={tile.id}><strong>{tile.name}</strong> · {tile.shortcut && 'Skrót przez drabinę · '}{tile.locked ?? tile.preview!.detail}</p>)}
          </section>}
        {expedition && <WorldEffects expedition={expedition} />}
        <section className={styles.quest}><h3>Misje</h3><Objective adventure={adventure} view={view} />
          {expedition && <QuestList expedition={expedition} />}
        </section>
        {view.phase === 'map' && view.log.length > 0 && <div className={styles.roomLog} aria-live="polite">{view.log.at(-1)}</div>}
      </aside>
    </main>

    <footer className={styles.dock}>
      <nav aria-label="Widoki gry">
        <button aria-current={modal === 'map' || (!modalMap && modal === null) ? 'page' : undefined} onClick={() => modalMap ? open('map') : setModal(null)}><MapIcon size={17} /> Mapa</button>
        <button aria-current={modal === 'deck' ? 'page' : undefined} onClick={() => open('deck')}><Layers3 size={17} /> Talia</button>
        <button aria-current={modal === 'quest' ? 'page' : undefined} onClick={() => open('quest')}><BookOpen size={17} /> Misje</button>
        <button aria-current={modal === 'menu' ? 'page' : undefined} onClick={() => open('menu')}><Menu size={17} /> Menu</button>
      </nav>
      <span className={styles.saveStatus}><i /> Zapis lokalny</span>
    </footer>

    {modal === 'map' && <Overlay title="Plan wyprawy" close={() => setModal(null)}>
      <div className={styles.mapPreview}><DungeonMap view={view} move={() => undefined} /></div>
    </Overlay>}
    {modal === 'deck' && <Overlay title="Talia" close={() => setModal(null)}>
      {view.deck.length ? <><p>Kart w talii · {view.deck.length} · {view.deckLimit === undefined ? 'bez limitu' : `limit ${view.deckLimit} kart`}</p>
        <div className={styles.deckGrid}>{view.copies.map(({ key, card, upgrades }) =>
          <CardFace key={key} card={card} stats={view.stats} upgradeLevel={upgrades.length} />)}</div></>
        : <p>Wybierz talię startową przy wejściu do lochu.</p>}
    </Overlay>}
    {modal === 'quest' && <Overlay title="Misje" close={() => setModal(null)}>
      <Objective adventure={adventure} view={view} />
      {view.story ? <StoryJournal story={view.story} /> : view.intro && <p>{view.intro}</p>}
      {expedition && <QuestList expedition={expedition} detailed />}
    </Overlay>}
    {modal === 'sacrifice' && sacrifice?.sacrifice && <Overlay title="Poświęcenie karty" close={() => setModal(null)}>
      <p><strong>{sacrifice.name}</strong> zniknie z talii do końca wyprawy wraz z ulepszeniami.</p>
      <p>Poświęcenie zastępuje zwykłe działanie karty ({cardSteps(sacrifice).map(step => stepText(step, view.stats)).join(' · ')}).</p>
      <p><strong>Efekt poświęcenia</strong></p>
      <ul>{sacrifice.sacrifice.map((step, index) => <li key={index}>{step.kind === 'cleanse'
        ? 'Usuń Truciznę, Osłabienie i Podatność'
        : step.kind === 'heal' ? `Odzyskaj do ${step.amount} PŻ` : stepText(step, view.stats)}</li>)}</ul>
      {sacrifice.sacrifice.some(step => step.target === 'target') &&
        <p>Cel: {view.combat?.foes.find(foe => foe.key === view.combat?.target)?.name}</p>}
      <p>Koszt: 0 energii. Jedno poświęcenie na walkę.</p>
      <div className={styles.finaleActions}>
        <button className={styles.secondary} onClick={() => setModal(null)}>Anuluj</button>
        <button className={styles.primary} onClick={() => {
          send({ type: 'sacrifice', key: sacrifice.key })
          setModal(null)
        }}>Zatwierdź poświęcenie</button>
      </div>
    </Overlay>}
    {modal === 'finale' && view.finale && <Overlay title="Finał wyprawy" close={() => setModal(null)}>
      <div className={styles.finaleBriefing}>
        <Skull size={24} aria-hidden="true" />
        <div><h3>{view.finale.enemies.join(' i ')}</h3><span>{view.finale.name}</span></div>
      </div>
      <p>{view.finale.description}</p>
      <p>Po zwycięstwie wyprawa się zakończy.</p>
      <div className={styles.finaleActions}>
        <button className={styles.secondary} onClick={() => setModal(null)}>Wróć na mapę</button>
        <button className={styles.primary} onClick={() => {
          send({ type: 'move', room: view.finale!.id })
          setModal(null)
        }}>Wejdź do finału <ArrowRight size={16} /></button>
      </div>
    </Overlay>}
    {modal === 'encounter' && expedition && <Overlay title={expedition.npc?.name ?? view.room.name} close={() => setModal(null)}>
      <InteractionOptions expedition={expedition} room={view.room} fullHealth={view.hp === view.maxHp} send={send} result={view.log.at(-1)} close={() => setModal(null)} />
    </Overlay>}
    {modal === 'shop' && <Overlay shop title="Handlarz" close={() => setModal(null)}>
      <Shop adventure={adventure} view={view} send={send} close={() => setModal(null)} />
    </Overlay>}
    {modal === 'help' && <Overlay title="Ściągawka" close={() => setModal(null)}>
      <dl className={styles.quickHelp}>
        <dt><Sword size={16} /> Obrażenia (obr.)</dt>
        <dd>„Atak 2 × 3” to dwa osobne trafienia po 3 obrażenia. Obrona i efekty działają na każde trafienie.</dd>
        <dt><Heart size={16} /> Punkty życia (PŻ)</dt>
        <dd>„Teraz · −5 PŻ wrogów” pokazuje łączną utratę zdrowia po uwzględnieniu obrony i aktywnych efektów.</dd>
        <dt><Crosshair size={16} /> Wybrany cel</dt>
        <dd>Tu trafi karta na pojedynczy cel. Kliknij innego wroga, żeby go wybrać.</dd>
        <dt><Zap size={16} /> Energia</dt>
        <dd>Liczba w rogu karty to koszt zagrania. Energia odnawia się co turę.</dd>
        <dt><Shield size={16} /> Obrona</dt>
        <dd>Pochłania obrażenia od ataków. Przebicie ją omija, a niszczenie odejmuje obronę przed kolejnym efektem karty.</dd>
        <dt><Swords size={16} /> Zamiar wroga</dt>
        <dd>Oznaczenie nad imieniem zapowiada, co wróg zrobi po zakończeniu twojej tury.</dd>
        <dt><Droplets size={16} /> Trucizna</dt>
        <dd>„Trucizna 2 · 2 t.” odbiera 2 PŻ na początku każdej z dwóch tur celu i omija obronę.</dd>
        <dt><Heart size={16} /> Regeneracja i oczyszczenie</dt>
        <dd>Regeneracja leczy na początku tury po Truciźnie. Oczyszczenie usuwa Truciznę, Osłabienie i Podatność.</dd>
        <dt><Flame size={16} /> Zagrożenie</dt>
        <dd>Rośnie przy pierwszym wejściu do komnaty i wzmacnia nowych wrogów w zwykłych walkach.</dd>
      </dl>
    </Overlay>}
    {modal === 'menu' && <Overlay title="Menu gry" close={() => setModal(null)}>
      <button className={styles.starter} aria-keyshortcuts="M" onClick={() => open('help')}>
        <BookOpen size={17} /><span><b>Ściągawka</b></span><kbd>M</kbd>
      </button>
      <dl className={styles.seeds}><dt>Seed mapy</dt><dd>{game.seeds.map}</dd><dt>Seed walki</dt><dd>{game.seeds.combat}</dd></dl>
      {globalThis.crypto?.subtle && (recording
        ? <button className={styles.secondary} onClick={downloadRecording}>Pobierz przebieg</button>
        : <button className={styles.secondary} onClick={startRecording}>Rejestruj przebieg do odświeżenia</button>)}
      {recordingError && <p role="status">Zapis przebiegu nie powiódł się.</p>}
      {adventures.map(world => <button key={world.id} className={styles.starter} onClick={() => setNewAdventure(world.id)}>
        <RotateCcw size={17} /><span><b>Nowa wyprawa</b><small>{world.title}</small></span><ChevronRight size={14} />
      </button>)}
      {newAdventure && <div className={styles.confirm}><p>Rozpoczęcie wyprawy zastąpi obecny zapis.</p>
        <button className={styles.primary} onClick={() => { reset(newAdventure); setModal(null) }}>Rozpocznij <ArrowRight size={15} /></button>
      </div>}
    </Overlay>}
  </div>
}

function Counter({ Icon, label, value, accent, hint }: { Icon: LucideIcon; label: string; value: string | number; accent?: string; hint?: string }) {
  return <div className={styles.counter} data-accent={accent} title={hint}>
    <Icon size={18} strokeWidth={1.7} /><span><small>{label}</small><strong>{value}</strong></span>
  </div>
}
