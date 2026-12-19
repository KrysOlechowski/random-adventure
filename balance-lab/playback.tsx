import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ChevronLeft, ChevronRight, FastForward, FileUp, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { DungeonMap } from '../src/ui/Map'
import { EnemyIntent, ObjectivePanel, attackPreview } from '../src/ui/Combat'
import { CardFace, Effects, Health, itemStats } from '../src/ui/pieces'
import type { Replay } from '../src/engine/replay'
import { seedKey } from './history-data'
import { strategyDescriptions } from './experiment'
import { diagnosticLabels, maxReplayBytes, type frame, type inspectDecision, type OpenPlayback,
  type PlaybackIndex, type ReplayCase, type RunSource, type TimelineRow } from './playback-data'

type Frame = ReturnType<typeof frame>
type Inspection = NonNullable<ReturnType<typeof inspectDecision>>
type Loaded = {
  title: string; source: Replay['source']; start: Replay['start']['kind']; frame: Frame; timeline: TimelineRow[];
  adventure: { title: string; version: number }; seeds: { map: number; combat: number }; witness?: ReplayCase;
  comparison?: { hasExpected: boolean; differences: string[]; engineKnown: boolean };
}
type WorkerResponse = Loaded & { kind: 'loaded' }
  | { kind: 'frame'; frame: Frame }
  | { kind: 'inspection'; step: number; inspection?: Inspection }
  | { kind: 'error'; stage: string; problem: string }

const outcomes: Record<string, string> = { win: 'Zwycięstwo', defeat: 'Porażka', invalid: 'Odrzucona komenda',
  limit: 'Limit kroków', cycle: 'Cykl', stalled: 'Brak komendy' }
const factorNames: Record<string, string> = { gold: 'koszt złota', healing: 'leczenie', health: 'zdrowie', offense: 'ofensywa',
  defense: 'obrona', flexibility: 'elastyczność', opportunity: 'koszt alternatywny', followUp: 'dalszy zakup',
  progress: 'postęp', distance: 'odległość', finale: 'finał', threshold: 'próg', aid: 'dostępna pomoc', risk: 'ryzyko' }
const score = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 })
const display = (value: number | undefined) => value === undefined ? '—' : score.format(value)

async function reportData<T>(path: string, operation: string, signal?: AbortSignal, file?: string): Promise<T> {
  const params = new URLSearchParams({ path, playback: operation, ...(file && { file }) })
  const response = await fetch('/api/reports?' + params, { signal })
  const value = await response.json()
  if (!response.ok) throw new Error(value.problem ?? 'Nie udało się odczytać danych odtwarzania.')
  return value
}

function HealthChart({ timeline, current, onSeek }: { timeline: TimelineRow[]; current: number; onSeek: (step: number) => void }) {
  const width = 900
  const height = 115
  const limit = Math.max(1, timeline.length - 1)
  const maxHealth = Math.max(1, ...timeline.map(row => row.maxHp))
  const x = (step: number) => 12 + step / limit * (width - 24)
  const y = (health: number) => height - 12 - (health / maxHealth * (height - 24))
  function seek(event: MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const position = (event.clientX - rect.left) / rect.width * width
    onSeek(Math.max(0, Math.min(timeline.length - 1, Math.round((position - 12) / (width - 24) * limit))))
  }
  return <section className="panel replay-chart">
    <h2>Zdrowie w przebiegu</h2><p className="panel-note">Kliknij wykres, aby przejść do kroku. Niebieski · początek walki, zielony · leczenie, złoty · finał.</p>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img"
      aria-label="Wykres zdrowia według kroków. Do przewijania klawiaturą służy suwak pozycji." onClick={seek}>
      {[0, 0.5, 1].map(fraction => <line key={fraction} x1={12} x2={width - 12} y1={y(maxHealth * fraction)} y2={y(maxHealth * fraction)} stroke="#333f50" />)}
      <polyline points={timeline.map(row => x(row.step) + ',' + y(row.hp)).join(' ')} fill="none" stroke="#a9c5e9" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {timeline.filter(row => row.mark).map(row => <circle key={row.step} cx={x(row.step)} cy={y(row.hp)} r="3.5"
        fill={row.mark === 'heal' ? '#92d5b9' : row.mark === 'boss' ? '#f6c78b' : '#82aff5'}>
        <title>{row.step} · {row.room} · {row.hp} PŻ</title></circle>)}
      <line x1={x(current)} x2={x(current)} y1="6" y2={height - 6} stroke="#f4f6fb" strokeDasharray="4 3" />
    </svg>
    <div className="progress-heading panel-note"><span>Krok 0</span><span>{timeline[current].hp} / {timeline[current].maxHp} PŻ w kroku {current}</span><span>Krok {timeline.length - 1}</span></div>
  </section>
}

function State({ current }: { current: Frame }) {
  const { view } = current
  const fight = view.combat
  const questStatus: Record<string, string> = { complete: 'ukończona', expired: 'wygasła', active: 'aktywna' }
  return <div className="replay-board">
    <section className="panel">
      <div className="progress-heading"><div><h2>{view.room.name}</h2><p className="panel-note">{current.phase} · {view.explored} / {view.total} odkrytych miejsc</p></div>
        <span className="badge">{view.gold} złota</span></div>
      <div className="replay-vitals"><strong data-testid="replay-hp">{view.hp} / {view.maxHp} PŻ</strong>
        <span>Zagrożenie {view.threat} · premia PŻ wrogów {view.threatBonus.hpPercent}% · premia ataku +{view.threatBonus.attack}</span></div>
      <Health hp={view.hp} max={view.maxHp} />
      {view.objective && <ObjectivePanel objective={view.objective} />}
      {fight && <>
        <div className="replay-vitals"><b>{fight.energy} energii · {fight.block} obrony · tura {fight.turn}</b>
          <span>{fight.drawCount} do dobrania · {fight.discardCount} odrzuconych{fight.counter ? ' · ' + fight.counter + ' kontry' : ''}</span></div>
        <Effects effects={fight.effects} />
        {fight.focus.state && <p className="panel-note">{fight.focus.state === 'prepared' ? 'Skupienie gotowe' : 'Skupienie wykorzystane'}</p>}
        <div className="replay-foes">{fight.foes.map(foe => <article key={foe.key} className={'replay-foe' + (foe.key === fight.target ? ' target' : '')}>
          <div className="replay-foe-top">{/^\/assets\/[\w./-]+$/.test(foe.art) && !foe.art.includes('..') && <img src={foe.art} alt="" />}
            <div><h3>{foe.name}</h3><span>Poziom {foe.level} · {foe.hp} / {foe.maxHp} PŻ · {foe.block} obrony</span></div></div>
          <div className="replay-intent"><EnemyIntent foe={foe} />{foe.key === fight.target && <span className="badge">Cel</span>}</div>
          <Effects effects={foe.effects} />
        </article>)}</div>
        <h3>Karty na ręce</h3>
        <div className="replay-hand">{fight.hand.map(card => <div key={card.key}>
          <CardFace card={card} stats={view.stats} used={card.used} upgradeLevel={card.upgrades.length} preview={attackPreview(card)} />
          {(card.cost > fight.energy || card.uses !== undefined && card.used >= card.uses) && <small>Niedostępna</small>}
        </div>)}</div>
      </>}
      {!fight && view.reward?.kind === 'upgrade' && <div>
        <h3>Ulepszenie karty</h3>
        <p>{view.reward.price ? `${view.reward.price} złota` : 'Bezpłatne'}</p>
        <ul>{view.reward.copies.map(copy => <li key={copy.key}>
          {copy.card.name}{copy.upgrades.length > 0 && ` +${copy.upgrades.length}`} · {copy.options.map(option => option.name).join(', ')}
        </li>)}</ul>
      </div>}
      {!fight && view.reward && view.reward.kind !== 'upgrade' && <div>
        <h3>{view.expedition?.price === undefined ? 'Nagroda' : 'Oferta za ' + view.expedition.price + ' złota'}</h3>
        {view.reward.kind === 'item' ? <p>{view.reward.item.name} · {itemStats(view.reward.item)}</p> :
          <div className="replay-hand">{view.reward.offers.map(({ card }) => <CardFace key={card.id} card={card} />)}
            {view.reward.taken && <span>Wybrano {view.reward.taken.name}</span>}</div>}
      </div>}
      {!fight && view.expedition?.merchant?.offers.length ? <div>
        <h3>Oferty handlarza</h3><ul>{view.expedition.merchant.offers.map(offer => <li key={offer.id}>
          {offer.name} · {offer.price} złota · {offer.allowed ? 'dostępna' : 'niedostępna'}</li>)}</ul>
      </div> : null}
      {!fight && view.expedition?.event.length ? <div><h3>Wydarzenie</h3><ul>{view.expedition.event.map(choice =>
        <li key={choice.id}>{choice.label}{choice.detail && ' · ' + choice.detail}</li>)}</ul></div> : null}
      {view.story?.ending && <p>{view.story.ending}</p>}
    </section>
    <div>
      <section className="panel replay-map"><DungeonMap view={view} /></section>
      <section className="panel replay-inventory"><h2>Talia i wyprawa</h2>
        <p><b>Talia ({current.deck.length})</b> · {current.deck.join(', ') || 'brak kart'}</p>
        <p><b>Wyposażenie</b> · {view.equipment.map(item => item.name + ' ' + itemStats(item)).join(', ') || 'brak'}</p>
        <p><b>Misje</b> · {view.expedition?.quests.map(quest => quest.name + ' (' + questStatus[quest.status] + ')').join(', ') || 'brak przyjętych misji'}</p>
        {view.story?.next && <p><b>Cel rozdziału</b> · {view.story.next.objective}</p>}
      </section>
    </div>
  </div>
}

function Decision({ data, player }: { data: Inspection; player: boolean }) {
  const outcomes: Record<string, string> = { win: 'wygrana', survive: 'przeżycie', uncertain: 'niepewny', defeat: 'porażka' }
  return <div className="replay-diagnosis">
    <p className="panel-note">Analiza obliczona ponownie na odtworzonym stanie. {data.fresh && 'Wynik może zależeć od wcześniejszej pamięci bota, której migawka nie przechowuje.'}
      {player && ' Propozycja bota jest punktem odniesienia do decyzji gracza.'}</p>
    <p><b>Zapisana decyzja:</b> {data.original} · <b>Propozycja ({strategyDescriptions[data.profile].name}):</b> {data.suggested ?? 'brak'}</p>
    <p>Rzeczywisty rezultat: {data.result.join(' · ') || 'brak zmiany w głównych licznikach'}</p>
    {data.dominated && <p>Wąski test dominacji wskazał: {diagnosticLabels[data.dominated] ?? data.dominated}.</p>}
    {data.plan && <>
      <p>{data.plan.reason} · {data.plan.states} stanów{data.plan.limited ? ' · osiągnięto limit' : ''}.</p>
      <div className="table-scroll"><table><thead><tr><th>Sekwencja</th><th>Prognoza</th><th>PŻ</th><th>Ocena</th></tr></thead>
        <tbody>{data.plan.alternatives.map((option, i) => <tr key={i}>
          <th scope="row">{option.actions.join(' → ')}{i === 0 && ' · wybrana'}</th><td>{outcomes[option.outcome]}{option.unknownDraws ? ' · zakryte dobrania: ' + option.unknownDraws : ''}</td>
          <td>{option.hp}{option.remaining.length > 0 && <small className="replay-forecast">
            {option.remaining.map(foe => foe.name + ' ' + foe.hp + ' PŻ' + (foe.block ? ', ' + foe.block + ' obrony' : '')).join(' · ')}
          </small>}</td><td>{display(option.score)}</td>
        </tr>)}</tbody></table></div>
      <p className="panel-note">Prognoza używa aktualnych zamiarów i jawnych kart. Zakryte dobranie, przywołanie i zmiana fazy ograniczają jej dokładność.</p>
    </>}
    {data.expedition?.length ? <div className="table-scroll"><table><thead><tr><th>Alternatywa</th><th>Składniki oceny</th><th>Ocena</th></tr></thead>
      <tbody>{data.expedition.map((option, i) => <tr key={i}>
        <th scope="row">{option.label}{option.selected && ' · wybrana'}</th>
        <td>{Object.entries(option.factors).map(([name, value]) => (factorNames[name] ?? name) + ' ' + display(value)).join(' · ')}</td>
        <td>{display(option.score)}</td>
      </tr>)}</tbody></table></div> : null}
    {!data.plan && !data.expedition?.length && <p className="panel-note">Wybrana polityka lub ten typ decyzji nie udostępnia ocen i uzasadnienia.</p>}
    {data.audit && <div>
      <h3>Niezależny audyt fragmentu walki</h3>
      <p>{data.audit.states} stanów · {data.audit.certified ? 'Wykryto jednoznaczny kontrprzykład' : 'Brak potwierdzonego kontrprzykładu'}{data.audit.actual && ' · rzeczywiste PŻ po fragmencie: ' + data.audit.actual.hp}</p>
      {data.audit.proofs.map(proof => <p key={proof.key}>{diagnosticLabels[proof.key]} · {proof.actions.join(' → ')} · {proof.hp} PŻ{proof.won && ' · wygrana'}</p>)}
      {(data.audit.cut.length > 0 || data.audit.stopped || data.audit.limited) && <p className="panel-note">
        Granice audytu: {[...new Set([...data.audit.cut, ...(data.audit.stopped ? [data.audit.stopped] : [])])]
          .map(cut => diagnosticLabels[cut] ?? cut).join(', ')}{data.audit.limited && ' · limit stanów'}.</p>}
    </div>}
    {!data.same && data.suggested && <p className="panel-note">Propozycja różni się od wykonanej komendy. Sama różnica nie przesądza o błędzie.</p>}
  </div>
}

export function Playback({ path, revision }: { path?: string; revision: number }) {
  const [index, setIndex] = useState<PlaybackIndex>()
  const [indexError, setIndexError] = useState('')
  const [groupChoice, setGroup] = useState('')
  const [caseChoice, setCase] = useState('')
  const [filter, setFilter] = useState('')
  const [seedQuery, setSeed] = useState('')
  const [strategyQuery, setStrategy] = useState('')
  const [sort, setSort] = useState('seed')
  const [limit, setLimit] = useState(20)
  const [current, setCurrent] = useState<Frame>()
  const [loaded, setLoaded] = useState<Loaded>()
  const [inspection, setInspection] = useState<{ step: number; data?: Inspection }>()
  const [inspecting, setInspecting] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [position, setPosition] = useState(0)
  const [onlyNotable, setOnlyNotable] = useState(true)
  const worker = useRef<Worker | null>(null)
  const selectedStep = useRef(0)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const resultRef = useRef<HTMLElement>(null)
  const witnessRequest = useRef<AbortController | null>(null)
  const latestFile = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    setIndex(undefined)
    setIndexError('')
    if (path) reportData<PlaybackIndex>(path, 'index', controller.signal).then(value => {
      if (!controller.signal.aborted) setIndex(value)
    }).catch(error => { if (!controller.signal.aborted) setIndexError(error.message) })
    return () => controller.abort()
  }, [path, revision])

  useEffect(() => () => {
    worker.current?.terminate()
    witnessRequest.current?.abort()
    clearTimeout(timeout.current)
    latestFile.current++
  }, [])

  useEffect(() => {
    if (loaded) resultRef.current?.scrollIntoView({ block: 'start' })
  }, [loaded])

  function open(input: OpenPlayback) {
    worker.current?.terminate()
    clearTimeout(timeout.current)
    setBusy(true)
    setLoaded(undefined)
    setCurrent(undefined)
    setInspection(undefined)
    setInspecting(false)
    setProblem('')
    setPlaying(false)
    setPosition(0)
    selectedStep.current = 0
    const process = new Worker(new URL('./playback-worker.ts', import.meta.url), { type: 'module' })
    worker.current = process
    function fail(message: string) {
      clearTimeout(timeout.current)
      setBusy(false)
      setInspecting(false)
      setProblem(message)
    }
    process.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (worker.current !== process) return
      if (data.kind === 'error') {
        fail(data.problem)
      } else if (data.kind === 'loaded') {
        clearTimeout(timeout.current)
        setLoaded(data)
        setCurrent(data.frame)
        setBusy(false)
      } else if (data.kind === 'frame' && data.frame.step === selectedStep.current) {
        setCurrent(data.frame)
      } else if (data.kind === 'inspection' && data.step === selectedStep.current) {
        setInspection({ step: data.step, data: data.inspection })
        setInspecting(false)
      }
    }
    process.onerror = () => fail('Nie udało się uruchomić odtwarzania.')
    timeout.current = setTimeout(() => {
      process.terminate()
      fail('Przekroczono czas przygotowania odtwarzania.')
    }, 20000)
    process.postMessage(input)
  }

  async function importFile(file?: File) {
    if (!file) return
    const revision = ++latestFile.current
    witnessRequest.current?.abort()
    if (file.size > maxReplayBytes) { setProblem('Plik przekracza limit 5 MiB.'); return }
    try {
      const data = JSON.parse(await file.text())
      if (latestFile.current === revision) open({ kind: 'original', data, title: file.name })
    } catch {
      if (latestFile.current === revision) setProblem('Niepoprawny JSON. Wybierz pełny zapis komend wyeksportowany z gry lub CLI.')
    }
  }

  async function openWitness(item: ReplayCase) {
    if (!path) return
    latestFile.current++
    witnessRequest.current?.abort()
    const controller = new AbortController()
    witnessRequest.current = controller
    setBusy(true)
    setProblem('')
    try {
      const data = await reportData<{ tape: unknown; reference: ReplayCase }>(path, 'witness', controller.signal, item.file)
      if (!controller.signal.aborted) open({ kind: 'original', title: item.id, data: data.tape, witness: data.reference })
    } catch (error) {
      if (!controller.signal.aborted) { setBusy(false); setProblem((error as Error).message) }
    }
  }

  const total = loaded ? loaded.timeline.length - 1 : 0
  function seek(step: number) {
    const next = Math.max(0, Math.min(total, step))
    setPosition(next)
    selectedStep.current = next
    setInspecting(false)
    worker.current?.postMessage({ kind: 'frame', step: next })
  }

  useEffect(() => {
    if (!playing) return
    if (position >= total) { setPlaying(false); return }
    const timer = setTimeout(() => seek(position + 1), 550 / speed)
    return () => clearTimeout(timer)
  }, [playing, position, total, speed])

  const group = index?.groups.find(source => source.group === groupChoice) ?? index?.groups[0]
  const witness = index?.cases.find(item => item.file === caseChoice) ?? index?.cases[0]
  const strategy = index?.strategy ? strategyDescriptions[index.strategy]?.name ?? index.strategy : undefined
  const shortest = (item: RunSource['rows'][number]) => item.result?.fightTurns.length ? Math.min(...item.result.fightTurns) : Infinity
  const matches = (seed: string, value?: string) => (!seedQuery || seed.includes(seedQuery.trim())) &&
    (!strategyQuery || value?.toLocaleLowerCase('pl').includes(strategyQuery.toLocaleLowerCase('pl').trim()))
  const rows = group?.rows.filter(item => {
    const result = item.result
    const profile = item.strategy ?? index?.strategy
    if (!matches(seedKey(item.seed), profile && strategyDescriptions[profile]?.name + ' ' + profile)) return false
    if (filter === 'anomaly') return result && result.outcome !== 'win' && result.outcome !== 'defeat'
    if (filter === 'diagnostic') return Boolean(result?.diagnostics?.length)
    return !filter || result?.outcome === filter
  }).sort((a, b) => sort === 'hp' ? (a.result?.values.hpAtEnd ?? Infinity) - (b.result?.values.hpAtEnd ?? Infinity)
    : sort === 'turns' ? (a.result?.values.endedTurns ?? Infinity) - (b.result?.values.endedTurns ?? Infinity)
      : sort === 'deck' ? (a.result?.values.cards ?? Infinity) - (b.result?.values.cards ?? Infinity)
        : sort === 'fight' ? shortest(a) - shortest(b) : a.seed.map - b.seed.map)
  const cases = index?.cases.filter(item => matches(
    [item.scenario?.map, item.scenario?.combat, item.scenario?.bot].join('/'), item.scenario?.strategy)
    && (!filter || filter === 'diagnostic' && (item.inspection?.certifiedError || item.inspection?.dominated))) ?? []
  const activeCase = cases.find(item => item.file === witness?.file) ?? cases[0]
  const nextFight = loaded?.timeline.find(row => row.step > position && (row.mark === 'fight' || row.mark === 'boss'))
  const nextEvent = loaded?.timeline.find(row => row.step > position && row.notable)
  const errorPlacement = problem && <p className="notice error" role="alert">{problem}</p>

  return <>
    <section className="panel replay-import">
      <div><h2>Otwórz zapis komend</h2><p className="panel-note">Plik JSON wyeksportowany z gry lub CLI · do 5 MiB · odczyt lokalny.</p></div>
      <label className="replay-upload"><FileUp size={17} /> Wybierz plik
        <input aria-label="Plik odtworzenia" type="file" accept=".json,application/json" onChange={event => {
          void importFile(event.target.files?.[0])
          event.target.value = ''
        }} />
      </label>
    </section>
    {!loaded && errorPlacement}
    {busy && <p className="notice" role="status">Przygotowywanie i weryfikacja przebiegu…</p>}
    {loaded && current && <section ref={resultRef} className="replay-result">
      <section className="panel replay-controls">
        <div className="progress-heading"><div><h2>{loaded.title}</h2>
          <p className="panel-note">{loaded.adventure.title} · v{loaded.adventure.version} · seed mapy {loaded.seeds.map} · seed walki {loaded.seeds.combat}
            {loaded.source.kind === 'bot' && ' · seed bota ' + loaded.source.seed}</p></div>
          <span className="badge">{loaded.comparison ? 'Rekonstrukcja bota' : loaded.source.kind === 'player' ? 'Oryginalny zapis gracza'
            : loaded.source.kind === 'bot' ? 'Oryginalny zapis bota' : 'Oryginalny zapis diagnostyczny'}</span>
        </div>
        {loaded.comparison && <p className="notice">{loaded.comparison.differences.length ? 'Rozbieżność z raportem: ' + loaded.comparison.differences.join(', ') + '.'
          : loaded.comparison.hasExpected ? 'Wynik i zapisane metryki zgadzają się z raportem. Raport nie zawiera historycznej sekwencji komend.'
            : 'Raport nie zawiera wyniku tej wyprawy. Rekonstrukcja pozostaje niezweryfikowana względem raportu.'}
          {!loaded.comparison.engineKnown && ' Wersja reguł historycznego wyniku jest nieznana.'}</p>}
        {loaded.witness && <p className="panel-note">Przykład z diagnostyki 3C{loaded.witness.step !== undefined && ' · krok wyprawy ' + loaded.witness.step}
          {loaded.witness.inspection?.certifiedError ? ' · potwierdzony kontrprzykład' : ''}
          {typeof loaded.witness.inspection?.dominated === 'string' && ' · ' + (diagnosticLabels[loaded.witness.inspection.dominated] ?? loaded.witness.inspection.dominated)}.</p>}
        <p className="panel-note">Zweryfikowano stan początkowy i sumy kontrolne stanów po wszystkich komendach.
          {loaded.start === 'snapshot' && ' Zapis zaczyna się od migawki, więc może obejmować fragment wyprawy.'}</p>
        <div className="replay-buttons">
          <button className="refresh" aria-label="Początek" disabled={!position} onClick={() => { setPlaying(false); seek(0) }}><SkipBack size={16} /></button>
          <button className="refresh" aria-label="Poprzedni krok" disabled={!position} onClick={() => { setPlaying(false); seek(position - 1) }}><ChevronLeft size={17} /></button>
          <button className="refresh primary" disabled={!total} onClick={() => {
            if (!playing && position >= total) seek(0)
            setPlaying(!playing)
          }}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Pauza' : 'Odtwarzaj'}</button>
          <button className="refresh" aria-label="Następny krok" disabled={position >= total} onClick={() => { setPlaying(false); seek(position + 1) }}><ChevronRight size={17} /></button>
          <button className="refresh" aria-label="Koniec" disabled={position >= total} onClick={() => { setPlaying(false); seek(total) }}><SkipForward size={16} /></button>
          <button className="refresh" disabled={!nextFight} onClick={() => { setPlaying(false); seek(nextFight!.step) }}><FastForward size={15} />Następna walka</button>
          <button className="refresh" disabled={!nextEvent} onClick={() => { setPlaying(false); seek(nextEvent!.step) }}>Następne wydarzenie</button>
          <label>Prędkość<select value={speed} onChange={event => setSpeed(Number(event.target.value))}>
            <option value="0.5">0,5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option>
          </select></label>
        </div>
        <label className="replay-slider">Pozycja odtwarzania
          <input type="range" min={0} max={total} value={position} disabled={!total}
            onChange={event => { setPlaying(false); seek(Number(event.target.value)) }} /></label>
        <strong data-testid="replay-step">Krok {current.step} / {total}</strong>
      </section>
      {errorPlacement}
      <State current={current} />
      <section className="panel">
        <div className="progress-heading"><div><h2>Decyzja i rezultat</h2>
          <p>Wykonano: {loaded.timeline[current.step].label}.</p>
          <p className="panel-note">{loaded.timeline[current.step].changes.join(' · ') || (current.step ? 'Bez zmiany w głównych licznikach.' : 'Stan przed pierwszą komendą.')}</p>
          {current.next && <p>Następna zapisana decyzja: <b>{current.next}</b></p>}</div>
          <button className="refresh" disabled={!current.next || inspecting || current.step !== position} onClick={() => {
            setPlaying(false)
            setInspecting(true)
            setProblem('')
            worker.current?.postMessage({ kind: 'inspect', step: current.step })
          }}>{inspecting ? 'Analizowanie…' : 'Analizuj decyzję'}</button></div>
        {inspection?.step === current.step && inspection.data && <Decision data={inspection.data} player={loaded.source.kind === 'player'} />}
      </section>
      <HealthChart timeline={loaded.timeline} current={position} onSeek={step => { setPlaying(false); seek(step) }} />
      <section className="panel"><div className="progress-heading"><h2>Oś czasu</h2>
        <label className="replay-toggle"><input type="checkbox" checked={onlyNotable} onChange={event => setOnlyNotable(event.target.checked)} /> Tylko ważniejsze wydarzenia</label></div>
        <ol className="replay-timeline">{loaded.timeline.filter(row => !onlyNotable || row.notable || row.step === position || row.step === total).map(row =>
          <li key={row.step}><button className="refresh" aria-current={row.step === position ? 'step' : undefined}
            onClick={() => { setPlaying(false); seek(row.step) }}><span>{row.step}</span><b>{row.label}</b><span>{row.hp} PŻ · {row.changes.join(' · ')}</span></button></li>)}</ol>
      </section>
    </section>}
    <section className="panel">
      <h2>Rozgrywki wybranego raportu</h2>
      <p className="panel-note">{path ? 'Wybór raportu jest w górnym pasku.' : 'Wybierz raport w górnym pasku lub otwórz plik.'}</p>
      {indexError && <p className="notice error" role="alert">{indexError}</p>}
      {index?.problem && <p className="panel-note">{index.problem}</p>}
      {path && !index && !indexError && <p>Ładowanie wyników jednostkowych…</p>}
      {index && !index.groups.length && !index.cases.length && <p>Brak wyników jednostkowych i zapisów komend w tym raporcie.</p>}
      {index && (index.groups.length > 0 || index.cases.length > 0) && <>
        <div className="history-filters replay-filters">
          <label>Seed<input type="search" value={seedQuery} placeholder="Mapa / walka / bot" onChange={event => { setSeed(event.target.value); setLimit(20) }} /></label>
          <label>Strategia<input type="search" value={strategyQuery} onChange={event => { setStrategy(event.target.value); setLimit(20) }} /></label>
          <label>Wynik<select value={filter} onChange={event => { setFilter(event.target.value); setLimit(20) }}>
            <option value="">Wszystkie</option><option value="win">Zwycięstwa</option><option value="defeat">Porażki</option>
            <option value="anomaly">Anomalie techniczne</option><option value="diagnostic">Przypadki diagnostyczne</option></select></label>
          {group && <label>Sortowanie rozgrywek<select value={sort} onChange={event => { setSort(event.target.value); setLimit(20) }}>
            <option value="seed">Seed mapy</option><option value="hp">Najniższe końcowe PŻ</option>
            <option value="turns">Najmniej zakończonych tur</option><option value="fight">Najkrótsza walka</option>
            <option value="deck">Najmniejsza talia</option></select></label>}
          {group && <label>Wariant<select value={group.group} onChange={event => { setGroup(event.target.value); setLimit(20) }}>
            {index.groups.map(source => <option key={source.group}>{source.group}</option>)}</select></label>}
        </div>
        {group && <><p className="panel-note">Strategia: {strategy ?? 'brak danych'} · {rows?.length ?? 0} / {group.rows.length} wyników. — oznacza brak danych.</p>
          {rows?.length ? <div className="table-scroll"><table>
            <thead><tr>{['Seedy mapy / walki / bota', 'Wynik', 'PŻ', 'Tury', 'Talia', 'Najkrótsza walka', 'Strategia', 'Diagnostyka', 'Odtwarzanie'].map(label =>
              <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{rows.slice(0, limit).map(item => <tr key={seedKey(item.seed)}><th scope="row">{seedKey(item.seed)}</th>
              <td>{outcomes[item.result?.outcome ?? ''] ?? '—'}</td><td>{display(item.result?.values.hpAtEnd)}</td>
              <td>{display(item.result?.values.endedTurns)}</td><td>{display(item.result?.values.cards)}</td>
              <td>{Number.isFinite(shortest(item)) ? shortest(item) : '—'}</td>
              <td>{item.strategy ? strategyDescriptions[item.strategy]?.name ?? item.strategy : strategy ?? '—'}</td>
              <td>{item.result?.diagnostics?.map(key => diagnosticLabels[key] ?? key).join(', ') || (item.result?.diagnostics ? 'Brak wskazań' : '—')}</td>
              <td>{item.witness ? <button className="refresh" disabled={busy} onClick={() => void openWitness(item.witness!)}>Otwórz fragment</button>
                : group.config && index.strategy ? <button className="refresh" disabled={busy} onClick={() => open({
                kind: 'reconstruction', title: group.group + ' · seed ' + item.seed.map,
                input: { config: group.config!, expected: item.result, engineVersion: index.engineVersion,
                  scenario: { ...item.seed, strategy: index.strategy!, ...index.policies } },
              })}>Zrekonstruuj</button> : 'Brak zapisu'}</td>
            </tr>)}</tbody>
          </table></div> : <p>Brak rozgrywek pasujących do filtrów.</p>}
          {rows && limit < rows.length && <button className="refresh" onClick={() => setLimit(limit + 20)}>Pokaż więcej</button>}
        </>}
        {index.cases.length > 0 && <div className="replay-witness">
          {activeCase ? <><label>Zapis diagnostyczny 3C<select value={activeCase.file} onChange={event => setCase(event.target.value)}>
            {cases.map(item => <option key={item.file} value={item.file}>{item.id}{item.scenario?.map !== undefined ? ' · seed ' + item.scenario.map : ''}</option>)}
          </select></label><button className="refresh" disabled={busy} onClick={() => void openWitness(activeCase)}>Otwórz zapis</button></>
            : <p>Brak zapisów diagnostycznych pasujących do filtrów.</p>}
        </div>}
      </>}
    </section>
  </>
}
