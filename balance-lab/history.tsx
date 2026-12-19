import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Download, GitCompareArrows } from 'lucide-react'
import { request } from './experiments'
import { statusLabels, strategyDescriptions, type ExperimentInput, type ExperimentJob } from './experiment'
import { aggregate, commonHistogram, compareConfigurations, distributionKeys, metrics, paired, seedOverlap,
  type ExperimentReport, type HistoryEntry } from './history-data'

const numeral = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short' })
const format = (n: number | undefined) => n === undefined ? '—' : numeral.format(n)
const signed = (n: number) => (n > 0 ? '+' : '') + format(n)
const percent = (n: number | undefined) => n === undefined ? '—' : format(n * 100) + '%'
const policy = (item: HistoryEntry) => [
  strategyDescriptions[item.input.strategy]?.name ?? item.input.strategy,
  item.policies?.combatPolicy ?? (item.input.strategy === 'random' ? 'losowa' : '—'),
  item.policies?.expeditionPolicy ?? '—',
].join(' / ')
const reportUrl = (id: string) => '/record?' + new URLSearchParams({ id })
const colors = ['#9bb8ea', '#9ac6b1', '#dfb185', '#c4a4d5', '#d2ca89']
const missing = '—'
const editBlocked = (entry: HistoryEntry) => ['running', 'cancelling'].includes(entry.status)
const escapeMd = (value: string) => value.replace(/\s+/g, ' ').replace(/[\\`*_{}\[\]<>|]/g, '\\$&')

function download(name: string, value: string, type: string) {
  const url = URL.createObjectURL(new Blob([value], { type }))
  const anchor = Object.assign(document.createElement('a'), { href: url, download: name })
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Metadata({ entry, onSaved }: { entry: HistoryEntry; onSaved: () => void }) {
  const [name, setName] = useState(entry.name)
  const [note, setNote] = useState(entry.note ?? '')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setSaved(false)
    setError('')
    try {
      await request('/metadata', { id: entry.id, name, note })
      setSaved(true)
      onSaved()
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setPending(false)
    }
  }
  return <form className="history-editor" onSubmit={submit}>
    <label>Nazwa<input required maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label>
    <label>Notatka<textarea maxLength={400} rows={2} value={note} onChange={event => setNote(event.target.value)} /></label>
    <button className="refresh" disabled={pending}>Zapisz nazwę i notatkę</button>
    {saved && <span role="status">Zapisano.</span>}{error && <span role="alert">{error}</span>}
  </form>
}

function Comparison({ reports }: { reports: ExperimentReport[] }) {
  const [baseId, setBase] = useState(reports[0].experiment.id)
  const [metric, setMetric] = useState(distributionKeys[0])
  const [copied, setCopied] = useState('')
  const base = reports.find(report => report.experiment.id === baseId) ?? reports[0]
  const ordered = [base, ...reports.filter(report => report !== base)]
  const config = ordered.slice(1).map(report => ({
    report, seeds: seedOverlap(base, report), match: paired(base, report), config: compareConfigurations(base, report),
  }))
  const hist = commonHistogram(ordered, metric)
  const histogramLabel = metrics.find(item => item[0] === metric)?.[1]
  const headings = ordered.map((report, index) => String.fromCharCode(65 + index) + ' · ' + report.experiment.name)
  const seedLabel = (seed: ReturnType<typeof seedOverlap>) => seed
    ? (seed.same ? 'Identyczny zestaw' : seed.shared ? 'Częściowe pokrycie' : 'Rozłączne zestawy') + ' · ' + seed.shared + ' wspólnych (' + seed.left + ' / ' + seed.right + ')'
    : 'Brak pełnego zapisu zestawów seedów'
  const table = metrics.map(([key, label, kind]) => {
    const values = ordered.map(report => aggregate(report, key))
    return { key, label, values: values.map(({ value, n }, index) => {
      const first = values[0].value
      const delta = index && value !== undefined && first !== undefined ? value - first : undefined
      return { value: kind === 'rate' ? percent(value) : format(value), n: format(n),
        delta: delta === undefined ? missing : kind === 'rate' ? signed(delta * 100) + ' pp' : signed(delta),
        relative: delta !== undefined && first && !kind ? signed(delta / Math.abs(first) * 100) + '%' : missing }
    }) }
  })
  const note = 'Porównanie opisowe. Różnice konfiguracji, polityk, wersji i prób ograniczają interpretację. Większa wygrywalność sama nie przesądza o balansie. — oznacza brak danych lub brak zastosowania.'
  const summary = [
    '# Porównanie eksperymentów Balance Lab', '',
    ...ordered.map((report, index) => {
      const exp = report.experiment
      return '- ' + escapeMd(headings[index]) + (index === 0 ? ' (punkt odniesienia)' : '') +
        ' · ' + escapeMd(report.adventure.title ?? report.adventure.id) + ' v' + report.adventure.version +
        ' · reguły ' + (exp.engineVersion ?? 'brak danych') + ' · ' + policy(exp) + ' · seed ' + exp.input.seed +
        ' · n planowane ' + exp.input.trials + ' · ' + statusLabels[exp.status] + ' · ' +
        (exp.changed?.map(change => escapeMd(change.label) + ' ' + change.base + ' → ' + change.value).join(', ') || 'parametry domyślne')
    }), '',
    ...config.map(({ seeds, match, config }, index) => '- ' + escapeMd(headings[index + 1]) + ' · ' + seedLabel(seeds) + ' · ' +
      (match.reason ?? ('wyniki sparowane ' + match.complete + '/' + match.shared + ', oba zwycięstwa ' + match.bothWin +
        ', obie porażki ' + match.bothDefeat + ', tylko baza ' + match.baseWin + ', tylko wariant ' + match.otherWin)) +
      (config.differences.length ? ' · różnice: ' + config.differences.map(([label, a, b]) => escapeMd(label + ' ' + a + ' → ' + b)).join(', ') : '')),
    '', ...table.filter(row => ['win', 'hpAtEnd', 'damage', 'goldSpent', 'anomalies'].includes(row.key)).map(row =>
      '- ' + row.label + ' · ' + row.values.map((cell, index) => String.fromCharCode(65 + index) + ' ' + cell.value +
        ' (n=' + cell.n + (index ? ', Δ ' + cell.delta : '') + ')').join(' | ')), '', note,
  ].join('\n')
  function csv() {
    const quote = (value: string) => '"' + (/^[=+@-]/.test(value) && !/^[+-][0-9]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"'
    const rows = [['Miara', ...headings.flatMap(name => [name, 'n', 'Różnica', 'Zmiana względna'])],
      ...table.map(row => [row.label, ...row.values.flatMap(cell => [cell.value, cell.n, cell.delta, cell.relative])])]
    download('porownanie.csv', '\ufeff' + rows.map(row => row.map(quote).join(';')).join('\r\n'), 'text/csv;charset=utf-8')
  }
  return <section className="comparison">
    <div className="panel">
      <div className="progress-heading"><h2>Porównanie eksperymentów</h2><label>Punkt odniesienia<select value={base.experiment.id} onChange={event => setBase(event.target.value)}>
        {reports.map(report => <option key={report.experiment.id} value={report.experiment.id}>{report.experiment.name}</option>)}
      </select></label></div>
      <p className="panel-note">Porównanie dotyczy serii eksperymentalnych. {note}</p>
      <div className="history-actions">
        <button className="refresh" onClick={csv}>Pobierz CSV</button>
        <button className="refresh" onClick={() => download('porownanie.md', summary, 'text/markdown;charset=utf-8')}>Pobierz Markdown</button>
        <button className="refresh" onClick={async () => {
          try { await navigator.clipboard.writeText(summary); setCopied('Skopiowano podsumowanie.') }
          catch { setCopied('Nie udało się skopiować podsumowania. Możesz pobrać Markdown.') }
        }}>Kopiuj podsumowanie</button>{copied && <span role="status">{copied}</span>}
      </div>
    </div>
    <section className="panel"><h2>Wyniki i różnice względem bazy</h2>
      <p className="panel-note">n oznacza liczbę wypraw, walk lub decyzji planera zależnie od miary. Względna zmiana wymaga niezerowej wartości bazowej.</p>
      <div className="table-scroll"><table><thead><tr><th>Miara</th>{headings.map(name => <th key={name}>{name}</th>)}</tr></thead>
        <tbody>{table.map(row => <tr key={row.key}><th scope="row">{row.label}</th>{row.values.map((cell, index) =>
          <td key={index}><strong>{cell.value}</strong><small>n = {cell.n}</small>{index > 0 && <small>Δ {cell.delta}{cell.relative !== missing && ' · ' + cell.relative}</small>}</td>)}</tr>)}</tbody>
      </table></div>
    </section>
    <section className="panel"><h2>Rozkłady wyników</h2>
      <label className="history-metric">Miara rozkładu<select value={metric} onChange={event => setMetric(event.target.value)}>
        {metrics.filter(([key]) => distributionKeys.includes(key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <p className="panel-note">Wspólne przedziały. Wysokość słupka pokazuje udział w danej próbie. Długość walk liczona jest dla pojedynczych walk.</p>
      <div className="history-actions">{headings.map((label, index) => <span key={label} style={{ color: colors[index] }}>
        {label} · {hist.series[index]?.length ? 'n = ' + hist.series[index]!.length : 'brak danych jednostkowych dla miary'}</span>)}</div>
      {hist.bins.length > 0 && <div className="comparison-chart" role="group" aria-label={histogramLabel}>
        {hist.bins.map(bin => <div key={bin.from} className="comparison-bin">
          <div className="comparison-bars">{bin.counts.map((count, i) => {
            const size = hist.series[i]?.length
            return size && count !== undefined ? <div key={i} style={{ height: Math.max(0, count / size * 100) + '%', background: colors[i] }}
              title={headings[i] + ' · ' + count + '/' + size + ' (' + percent(count / size) + ')'} /> : null
          })}</div><span>{bin.from === bin.to ? bin.from : bin.from + '–' + bin.to}</span>
        </div>)}
      </div>}
    </section>
    {config.map(({ report, match, seeds, config }, i) => <section key={report.experiment.id} className="panel">
      <h2>{headings[i + 1]} względem A</h2><p>{seedLabel(seeds)}</p>
      {config.differences.length > 0 && <div className="table-scroll"><table><thead><tr><th>Konfiguracja</th><th>Baza</th><th>Wariant</th></tr></thead>
        <tbody>{config.differences.map(([label, a, b]) => <tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div>}
      <p className="panel-note">{!config.hasEffective ? 'Brak pełnej konfiguracji co najmniej jednego raportu.' : config.effective.length
        ? 'Różniące się pola efektywnej konfiguracji: ' + config.effective.length : 'Zapisane efektywne konfiguracje są zgodne.'}</p>
      {config.effective.length > 0 && <details className="report-context">
        <summary>Pola efektywnej konfiguracji</summary>
        <div className="table-scroll"><table><thead><tr><th>Pole</th><th>Baza</th><th>Wariant</th></tr></thead>
          <tbody>{config.effective.map(([path, a, b]) => <tr key={path}><th scope="row">{path}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
        </table></div>
      </details>}
      <h3>Wyniki sparowane</h3>
      {match.reason ? <p>{match.reason}</p> : <>
        <p>Wspólne przypadki: {match.shared} · ukończone po obu stronach: {match.complete}. Oba zwycięstwa: {match.bothWin} · obie porażki: {match.bothDefeat} · wygrana tylko bazy: {match.baseWin} · tylko wariantu: {match.otherWin}.</p>
        <div className="table-scroll"><table><thead><tr><th>Różnica wariant − baza</th><th>Pary</th><th>Średnia</th><th>Mediana</th></tr></thead>
          <tbody>{match.deltas?.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.n}</td><td>{signed(row.mean)}</td><td>{signed(row.median)}</td></tr>)}</tbody></table></div>
      </>}
    </section>)}
  </section>
}

export function History({ refresh, onSaved, onOpen, onReuse, onRepeat }: {
  refresh: number; onSaved: () => void; onOpen: (path: string) => void; onReuse: (input: ExperimentInput) => void; onRepeat: (job: ExperimentJob) => void
}) {
  const [entries, setEntries] = useState<HistoryEntry[]>()
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [world, setWorld] = useState('')
  const [sort, setSort] = useState('newest')
  const [selected, setSelected] = useState<string[]>([])
  const comparisonPanel = useRef<HTMLDivElement>(null)
  const [compared, setCompared] = useState<ExperimentReport[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    request<(HistoryEntry | { problem: string })[]>('/history', undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setEntries(result.filter((row): row is HistoryEntry => !('problem' in row)))
      if (result.some(row => 'problem' in row)) setError('Niektóre raporty są nieczytelne.')
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [refresh])
  useEffect(() => {
    if (compared.length) comparisonPanel.current?.scrollIntoView({ block: 'start' })
  }, [compared])
  const worldOf = (entry: HistoryEntry) => (entry.adventure.title ?? entry.adventure.id) + ' · v' + entry.adventure.version
  const rows = entries?.filter(row => (!status || row.status === status) && (!world || worldOf(row) === world) &&
    [row.name, row.note, worldOf(row), policy(row), ...row.changed?.map(change => change.label) ?? []]
      .some(value => value?.toLocaleLowerCase('pl').includes(search.trim().toLocaleLowerCase('pl'))))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'pl') : sort === 'win' ? (b.winRate ?? -1) - (a.winRate ?? -1)
      : sort === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))

  async function action(run: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await run() } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  return <>
    {error && <p className="notice error" role="alert">{error}</p>}
    <section className="panel">
      <div className="history-filters">
        <label>Szukaj<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nazwa, notatka, wyprawa lub parametr" /></label>
        <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">Wszystkie</option>
          {Object.entries(statusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Wersja wyprawy<select value={world} onChange={event => setWorld(event.target.value)}><option value="">Wszystkie</option>
          {[...new Set(entries?.map(worldOf))].map(label => <option key={label}>{label}</option>)}</select></label>
        <label>Sortowanie<select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">Od najnowszych</option><option value="oldest">Od najstarszych</option>
          <option value="name">Nazwa</option><option value="win">Wygrywalność</option></select></label>
      </div>
      <div className="history-actions history-select">
        <button className="refresh primary" disabled={busy || selected.length < 2} onClick={() => action(async () => {
          setCompared(await Promise.all(selected.map(id => request<ExperimentReport>(reportUrl(id)))))
        })}><GitCompareArrows size={16} />Porównaj wybrane</button>
        <span>{selected.length} / 5 wybranych</span>
        {selected.length > 0 && <button className="refresh" onClick={() => { setSelected([]); setCompared([]) }}>Wyczyść wybór</button>}
      </div>
      {!rows?.length && <p>{!entries ? 'Ładowanie historii…' : 'Brak eksperymentów pasujących do filtrów.'}</p>}
      {rows?.map(row => <article className="history-entry" key={row.id}>
        <div className="history-entry-heading">
          <label><input type="checkbox" aria-label={'Wybierz ' + row.name} checked={selected.includes(row.id)}
            disabled={!selected.includes(row.id) && selected.length >= 5} onChange={event => {
              setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))
            }} /><strong>{row.name}</strong></label>
          <span>{date.format(new Date(row.date))}</span><span className="badge">{statusLabels[row.status]}</span><strong>{percent(row.winRate)}</strong>
        </div>
        <p>{worldOf(row)} · {row.completed} / {row.total} symulacji łącznie · seria eksperymentalna {format(row.completedVariant)} / {row.input.trials} · {policy(row)}</p>
        <p className="panel-note">{row.changed?.map(change => change.label + ' ' + change.base + ' → ' + change.value).join(' · ') || 'Parametry domyślne'}</p>
        {row.note && <p className="history-note">{row.note}</p>}
        <div className="history-actions">
          <button className="refresh" onClick={() => onOpen(row.path)}>Otwórz wyniki</button>
          <button className="refresh" onClick={() => onReuse({ ...row.input, name: ('Kopia · ' + row.name).slice(0, 80) })}>Użyj konfiguracji</button>
          <button className="refresh" disabled={busy || editBlocked(row)} onClick={() => action(async () => onRepeat(await request<ExperimentJob>('/repeat', { id: row.id })))}>Ponów na tych samych seedach</button>
          <a className="refresh" href={'/api/experiments' + reportUrl(row.id) + '&download'}><Download size={15} />Pobierz JSON</a>
        </div>
        {!editBlocked(row) && <details className="report-context"><summary>Edytuj nazwę i notatkę</summary><Metadata entry={row} onSaved={onSaved} /></details>}
      </article>)}
    </section>
    {compared.length >= 2 && <div ref={comparisonPanel}><Comparison key={compared.map(report => report.experiment.id).join('/')} reports={compared} /></div>}
  </>
}
