import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, Beaker, Compass, FlaskConical, History as HistoryIcon, Layers, LayoutDashboard, PlaySquare, RefreshCw, ShieldCheck, Swords, Wallet } from 'lucide-react'
import type { CatalogEntry, Report, RunResponse } from './report'
import { Experiments } from './experiments'
import { Playback } from './playback'
import { History } from './history'
import { statusLabels, type ExperimentInput, type ExperimentJob } from './experiment'
import { Dashboard, tabs } from './panels'
import './styles.css'

async function get<T>(signal: AbortSignal, query: Record<string, string> = {}) {
  const response = await fetch('/api/reports?' + new URLSearchParams(query), { signal })
  const body = await response.json()
  if (!response.ok) throw new Error(body.problem ?? 'Błąd odczytu raportu.')
  return body as T
}

function useData<T>(load: (signal: AbortSignal) => Promise<T>, key: string, enabled = true): { value?: T; error?: string } {
  const [state, setState] = useState<{ key: string; value?: T; error?: string }>({ key: '' })
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    load(controller.signal).then(value => {
      if (!controller.signal.aborted) setState({ key, value })
    }, error => {
      if (!controller.signal.aborted) setState({ key, error: error.message })
    })
    return () => controller.abort()
  }, [key, enabled])
  return enabled && state.key === key ? state : {}
}

const icons = [LayoutDashboard, Swords, Layers, Wallet, Compass, ShieldCheck, Beaker, HistoryIcon, PlaySquare]
const navigation = [...tabs, 'Eksperymenty', 'Historia', 'Rozgrywki'] as const
const dateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short' })
const reportLabel = (entry: CatalogEntry) => {
  const title = entry.experiment ? 'Eksperyment' : entry.kind === 'quality' ? 'Diagnostyka 3C'
    : entry.kind === 'balance' ? 'Prepare' : 'Raport z błędem'
  const date = entry.date ? new Date(entry.date) : undefined
  return [title, entry.name ?? entry.path, entry.version !== undefined && 'v' + entry.version,
    entry.verdict ?? (entry.experiment && statusLabels[entry.experiment.status]),
    date && Number.isFinite(date.getTime()) && dateFormat.format(date)].filter(Boolean).join(' · ')
}
const worldName = (id: string) => id === 'sluice-below' ? 'Gdy stanęły pompy' : id === '?' ? 'Nieustalona wyprawa' : id

function App() {
  const [refresh, setRefresh] = useState(0)
  const [worldChoice, setWorld] = useState('')
  const [pathChoice, setPath] = useState('')
  const [groupChoice, setGroup] = useState('')
  const [tab, setTab] = useState<typeof navigation[number]>('Przegląd')
  const [visitedExperiments, setVisitedExperiments] = useState(false)
  const [visitedHistory, setVisitedHistory] = useState(false)
  const [draft, setDraft] = useState<ExperimentInput>()
  const [repeated, setRepeated] = useState<ExperimentJob>()
  const refreshCatalog = useCallback(() => setRefresh(previous => previous + 1), [])
  const catalog = useData<CatalogEntry[]>(signal => get(signal), String(refresh))
  const entries = catalog.value ?? []
  const worlds = [...new Set(entries.map(entry => entry.id ?? '?'))]
  const chosenEntry = entries.find(entry => entry.path === pathChoice)
  const world = worlds.includes(worldChoice) ? worldChoice : chosenEntry?.id ?? worlds.find(id => id !== '?') ?? worlds[0]
  const options = entries.filter(entry => (entry.id ?? '?') === world).sort((a, b) => {
    if (Boolean(a.experiment) !== Boolean(b.experiment)) return a.experiment ? -1 : 1
    return (b.date ?? '').localeCompare(a.date ?? '')
  })
  const path = options.some(entry => entry.path === pathChoice) ? pathChoice
    : options.find(entry => entry.path === 'quality-3c/main/summary.json')?.path
      ?? options.find(entry => entry.kind === 'quality')?.path ?? options[0]?.path
  const reportState = useData<Report>(signal => get(signal, { path: path! }), refresh + '/' + path, Boolean(path))
  const report = reportState.value
  const group = report?.kind === 'quality' ? report.groups.find(group => group.key === groupChoice) ?? report.groups.find(group => group.name === 'Eksperymentalna') ?? report.groups[0] : undefined
  const runs = useData<RunResponse>(signal => get(signal, { path: path!, group: group!.key }),
    refresh + '/' + path + '/' + group?.key, Boolean(group))
  const busy = !catalog.value && !catalog.error || Boolean(path && !report && !reportState.error)

  const experimenting = tab === 'Eksperymenty'
  const historical = tab === 'Historia'
  const playback = tab === 'Rozgrywki'
  function showExperiments() {
    setVisitedExperiments(true)
    setTab('Eksperymenty')
    window.scrollTo(0, 0)
  }

  function openExperiment(path: string) {
    const entry = entries.find(entry => entry.path === path)
    setWorld(entry?.id ?? '')
    setPath(path)
    setGroup('')
    setTab('Przegląd')
    refreshCatalog()
  }

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><FlaskConical size={21} /></div><div><strong>Balance Lab</strong><span>Random Adventure</span></div></div>
      <nav aria-label="Sekcje analityczne">{navigation.map((name, index) => {
        const Icon = icons[index]
        return <button key={name} onClick={() => { setTab(name); if (name === 'Eksperymenty') setVisitedExperiments(true); if (name === 'Historia') { setVisitedHistory(true); refreshCatalog() } }} aria-current={tab === name ? 'page' : undefined}><Icon size={17} />{name}</button>
      })}</nav>
      <div className="sidebar-footer"><Activity size={16} /> Analiza lokalna</div>
    </aside>
    <div className="workspace">
      <header className="toolbar">
        <label>Wyprawa<select value={world ?? ''} disabled={!worlds.length} onChange={event => {
          setWorld(event.target.value); setPath(''); setGroup('')
        }}>{!worlds.length && <option value="">—</option>}{worlds.map(id => <option key={id} value={id}>{worldName(id)}</option>)}</select></label>
        <label className="report-select">Raport<select value={path ?? ''} disabled={!options.length} onChange={event => {
          setPath(event.target.value); setGroup('')
        }}>{!options.length && <option value="">—</option>}{options.map(entry => <option key={entry.path} value={entry.path}>
          {reportLabel(entry)}
        </option>)}</select></label>
        <button className="refresh" onClick={refreshCatalog}><RefreshCw size={15} />Odśwież</button>
      </header>
      <main>
        <div className="page-heading"><div><h1>{tab}</h1>{!experimenting && !historical && !playback && report && <p>{worldName(report.id)} <span>·</span> v{report.version} <span>·</span> {report.kind === 'quality' ? report.data.experiment ? 'Eksperyment' : 'Diagnostyka symulacji' : 'Raport balansu'}</p>}</div>
          {!experimenting && !historical && !playback && group && report?.kind === 'quality' && <label>Seria<select value={group.key} onChange={event => setGroup(event.target.value)}>
            <optgroup label="Rzeczywista wyprawa">{report.groups.filter(row => row.section === 'production').map(row => <option key={row.key} value={row.key}>{row.name}</option>)}</optgroup>
            <optgroup label="Scenariusze syntetyczne">{report.groups.filter(row => row.section === 'synthetic').map(row => <option key={row.key} value={row.key}>Syntetyczny · {row.name}</option>)}</optgroup>
          </select></label>}
        </div>
        {visitedExperiments && <div hidden={!experimenting}><Experiments onOpen={openExperiment} onSaved={refreshCatalog} draft={draft} repeated={repeated} /></div>}
        {visitedHistory && <div hidden={!historical}><History refresh={refresh} onSaved={refreshCatalog} onOpen={openExperiment}
          onReuse={input => { setDraft(input); showExperiments() }}
          onRepeat={job => { setRepeated(job); showExperiments() }} /></div>}
        {playback && <Playback path={path} revision={refresh} />}
        {tab !== 'Eksperymenty' && tab !== 'Historia' && tab !== 'Rozgrywki' && <>
        {(catalog.error || reportState.error) && <div className="notice error" role="alert">{catalog.error ?? reportState.error}</div>}
        {busy && <div className="notice" role="status">Ładowanie raportów…</div>}
        {catalog.value && !entries.length && <div className="notice">Brak raportów. Umieść raport w katalogu <code>reports/</code> i kliknij „Odśwież”.</div>}
        {report && <Dashboard tab={tab} report={report} group={group} runs={runs.value?.analysis}
          detailStatus={runs.error ?? runs.value?.problem ?? (group && !runs.value ? 'Ładowanie wyników poszczególnych wypraw…' : undefined)}
          path={path!} />}
        </>}
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
