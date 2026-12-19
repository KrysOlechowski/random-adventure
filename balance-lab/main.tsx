import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, Compass, FlaskConical, Layers, LayoutDashboard, RefreshCw, ShieldCheck, Swords, Wallet } from 'lucide-react'
import type { CatalogEntry, Report, RunResponse } from './report'
import { Dashboard, tabs, type Tab } from './panels'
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

const icons = [LayoutDashboard, Swords, Layers, Wallet, Compass, ShieldCheck]
const worldName = (id: string) => id === 'sluice-below' ? 'Gdy stanęły pompy' : id === '?' ? 'Nieustalona wyprawa' : id

function App() {
  const [refresh, setRefresh] = useState(0)
  const [worldChoice, setWorld] = useState('')
  const [pathChoice, setPath] = useState('')
  const [groupChoice, setGroup] = useState('')
  const [tab, setTab] = useState<Tab>('Przegląd')
  const catalog = useData<CatalogEntry[]>(signal => get(signal), String(refresh))
  const entries = catalog.value ?? []
  const worlds = [...new Set(entries.map(entry => entry.id ?? '?'))]
  const world = worlds.includes(worldChoice) ? worldChoice : worlds.find(id => id !== '?') ?? worlds[0]
  const options = entries.filter(entry => (entry.id ?? '?') === world)
  const path = options.some(entry => entry.path === pathChoice) ? pathChoice
    : options.find(entry => entry.path === 'quality-3c/main/summary.json')?.path
      ?? options.find(entry => entry.kind === 'quality')?.path ?? options[0]?.path
  const reportState = useData<Report>(signal => get(signal, { path: path! }), refresh + '/' + path, Boolean(path))
  const report = reportState.value
  const group = report?.kind === 'quality' ? report.groups.find(group => group.key === groupChoice) ?? report.groups[0] : undefined
  const runs = useData<RunResponse>(signal => get(signal, { path: path!, group: group!.key }),
    refresh + '/' + path + '/' + group?.key, Boolean(group))
  const busy = !catalog.value && !catalog.error || Boolean(path && !report && !reportState.error)

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><FlaskConical size={21} /></div><div><strong>Balance Lab</strong><span>Random Adventure</span></div></div>
      <nav aria-label="Sekcje analityczne">{tabs.map((name, index) => {
        const Icon = icons[index]
        return <button key={name} onClick={() => setTab(name)} aria-current={tab === name ? 'page' : undefined}><Icon size={17} />{name}</button>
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
          {entry.version !== undefined ? 'v' + entry.version + ' · ' : ''}{entry.path}
        </option>)}</select></label>
        <button className="refresh" onClick={() => setRefresh(refresh + 1)}><RefreshCw size={15} />Odśwież</button>
      </header>
      <main>
        <div className="page-heading"><div><h1>{tab}</h1>{report && <p>{worldName(report.id)} <span>·</span> v{report.version} <span>·</span> {report.kind === 'quality' ? 'Diagnostyka symulacji' : 'Raport balansu'}</p>}</div>
          {group && report?.kind === 'quality' && <label>Seria<select value={group.key} onChange={event => setGroup(event.target.value)}>
            <optgroup label="Rzeczywista wyprawa">{report.groups.filter(row => row.section === 'production').map(row => <option key={row.key} value={row.key}>{row.name}</option>)}</optgroup>
            <optgroup label="Scenariusze syntetyczne">{report.groups.filter(row => row.section === 'synthetic').map(row => <option key={row.key} value={row.key}>Syntetyczny · {row.name}</option>)}</optgroup>
          </select></label>}
        </div>
        {(catalog.error || reportState.error) && <div className="notice error" role="alert">{catalog.error ?? reportState.error}</div>}
        {busy && <div className="notice" role="status">Ładowanie raportów…</div>}
        {catalog.value && !entries.length && <div className="notice">Brak raportów. Umieść raport w katalogu <code>reports/</code> i kliknij „Odśwież”.</div>}
        {report && <Dashboard tab={tab} report={report} group={group} runs={runs.value?.analysis}
          detailStatus={runs.error ?? runs.value?.problem ?? (group && !runs.value ? 'Ładowanie wyników poszczególnych wypraw…' : undefined)}
          path={path!} />}
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
