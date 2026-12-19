import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Dices, Play, RotateCcw, Square } from 'lucide-react'
import { combatPolicies, expeditionPolicies, strategies, type Strategy } from '../src/simulation/types'
import { maxTrials, seedSpace, statusLabels, strategyDescriptions,
  type Comparison, type ExperimentAdventure, type ExperimentInput, type ExperimentJob, type Parameter } from './experiment'

export async function request<T>(path = '', payload?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/experiments' + path, { signal,
    ...(payload !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.problem ?? 'Nie udało się połączyć z usługą eksperymentów.')
  return data
}

const isActive = (job: ExperimentJob | null) => job?.status === 'running' || job?.status === 'cancelling'
const decimals = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 })
const seconds = (value: number) => decimals.format(value / 1000) + ' s'
const policyDescriptions = {
  combat: { auto: 'Profil strategii wybiera planer, reguły zachłanne lub losowanie.',
    greedy: 'Wybiera kolejną akcję według bieżącej oceny. Nie przeszukuje całej tury.',
    planner: 'Sprawdza legalne sekwencje akcji w aktualnej turze na podstawie widocznych informacji.' },
  expedition: { auto: 'Polityka jest dobierana przez profil strategii.',
    legacy: 'Heurystyki profilu wyznaczają trasę oraz wybory nagród i zakupów.',
    competent: 'Ocenia ryzyko trasy, synergie talii i opłacalność ofert.' },
}

export function ExperimentComparison({ rows }: { rows: Comparison[] }) {
  const value = (amount: number | undefined, rate?: boolean, delta = false) => amount === undefined ? '—'
    : (delta && amount > 0 ? '+' : '') + decimals.format(rate ? amount * 100 : amount) + (rate ? delta ? ' pp' : '%' : '')
  return <section className="panel">
    <h2>Porównanie z konfiguracją bazową</h2>
    <p className="panel-note">Te same trójki seedów. Średnie i wygrywalność obejmują pary ukończone po obu stronach, a PŻ przed bossem pary, w których oba boty dotarły do finału. Anomalie obejmują wszystkie uruchomienia.</p>
    <div className="table-scroll"><table>
      <thead><tr>{['Miara', 'Bazowa', 'Eksperymentalna', 'Różnica', 'n baz. / eksp.'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.metric}>
        <th scope="row">{row.metric}</th><td>{value(row.base, row.rate)}</td><td>{value(row.variant, row.rate)}</td>
        <td>{value(row.delta, row.rate, true)}</td><td>{row.baseN} / {row.variantN}</td>
      </tr>)}</tbody>
    </table></div>
  </section>
}

export function Experiments({ onOpen, onSaved, draft, repeated }: {
  onOpen: (path: string) => void; onSaved: () => void; draft?: ExperimentInput; repeated?: ExperimentJob
}) {
  const progressPanel = useRef<HTMLElement>(null)
  const scrollToProgress = useRef(false)
  const [available, setAvailable] = useState<ExperimentAdventure[]>()
  const [choice, setChoice] = useState('')
  const [name, setName] = useState('')
  const [trials, setTrials] = useState('32')
  const [seed, setSeed] = useState('830500')
  const [strategy, setStrategy] = useState<Strategy>('balanced')
  const [combat, setCombat] = useState<ExperimentInput['combatPolicy']>('auto')
  const [expedition, setExpedition] = useState<ExperimentInput['expeditionPolicy']>('auto')
  const [compare, setCompare] = useState(true)
  const [values, setValues] = useState<Partial<Record<Parameter, string>>>({})
  const [job, setJob] = useState<ExperimentJob | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const adventure = available?.find(config => config.key === choice) ?? available?.[0]
  const busy = pending || isActive(job)
  const starting = job?.id
  const working = isActive(job)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([request<ExperimentAdventure[]>('/options', undefined, controller.signal),
      request<ExperimentJob | null>('', undefined, controller.signal)]).then(([options, current]) => {
      if (controller.signal.aborted) return
      setAvailable(options)
      setJob(current)
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!working) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const current = await request<ExperimentJob | null>('', undefined, controller.signal)
        if (controller.signal.aborted) return
        setJob(current)
        if (!isActive(current)) {
          onSaved()
          return
        }
      } catch (error) {
        if (controller.signal.aborted) return
        setError((error as Error).message)
      }
      timer = setTimeout(poll, 250)
    }
    timer = setTimeout(poll, 150)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [working, starting, onSaved])

  useEffect(() => {
    if (starting && scrollToProgress.current) {
      scrollToProgress.current = false
      progressPanel.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [starting])

  useEffect(() => {
    if (!draft) return
    setChoice(draft.adventure)
    setName(draft.name)
    setTrials(String(draft.trials))
    setSeed(String(draft.seed))
    setStrategy(draft.strategy)
    setCombat(draft.combatPolicy)
    setExpedition(draft.expeditionPolicy)
    setCompare(draft.compare)
    setValues(Object.fromEntries(Object.entries(draft.overrides).map(([key, value]) => [key, String(value)])))
    setError('')
  }, [draft])

  useEffect(() => {
    if (repeated) {
      scrollToProgress.current = true
      setJob(repeated)
    }
  }, [repeated])

  const unavailableDraft = Boolean(choice && available && !available.some(config => config.key === choice))

  function resetParameter(key: Parameter) {
    setValues(previous => {
      const updated = { ...previous }
      delete updated[key]
      return updated
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !adventure || unavailableDraft) return
    setPending(true)
    setError('')
    try {
      const overrides = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)]))
      const current = await request<ExperimentJob>('', { adventure: adventure.key, name, trials: Number(trials), seed: Number(seed),
        strategy, combatPolicy: combat, expeditionPolicy: expedition, compare, overrides })
      scrollToProgress.current = true
      setJob(current)
    } catch (error) {
      setError((error as Error).message)
      const current = await request<ExperimentJob | null>().catch(() => null)
      if (current) setJob(current)
    } finally {
      setPending(false)
    }
  }

  async function cancel() {
    if (!job || job.status !== 'running' || pending) return
    setPending(true)
    setError('')
    try {
      const current = await request<ExperimentJob>('/cancel', { id: job.id })
      setJob(previous => isActive(previous) ? current : previous)
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setPending(false)
    }
  }

  async function randomSeed() {
    try {
      setError('')
      setSeed(String((await request<{ seed: number }>('/seed')).seed))
    } catch (error) {
      setError((error as Error).message)
    }
  }

  const count = Number(trials)
  const maxSeed = seedSpace - (Number.isInteger(count) && count > 0 ? count : 1)
  const parameterList = adventure ? Object.entries(adventure.parameters) as [Parameter, ExperimentAdventure['parameters'][Parameter]][] : []
  const sections = [...new Set(parameterList.map(([, spec]) => spec.section))]

  return <>
    {error && <p className="notice error" role="alert">{error}</p>}
    {job && <section className="panel experiment-progress" ref={progressPanel}>
      <div className="progress-heading"><div><h2>{job.name}</h2><p className="panel-note" role="status">{statusLabels[job.status]} · {job.completed} / {job.total} wykonanych symulacji · {seconds(job.elapsedMs)}</p></div>
        {job.status === 'running' && <button className="refresh" type="button" onClick={cancel} disabled={pending}><Square size={14} />Anuluj</button>}
        {!working && <button className="refresh" type="button" onClick={() => onOpen(job.path)}>Otwórz raport</button>}
      </div>
      <progress aria-label="Postęp eksperymentu" value={job.completed} max={job.total} />
      {job.error && <p className="notice error" role="alert">{job.error}</p>}
    </section>}
    {job?.comparison && <ExperimentComparison rows={job.comparison} />}
    {!adventure ? <div className="notice">{available || error ? 'Brak dostępnych konfiguracji wypraw.' : 'Ładowanie konfiguracji wypraw…'}</div> :
      <form onSubmit={submit}>
        {unavailableDraft && <p className="notice">Wybrana wersja wyprawy nie jest aktywna. Wybierz dostępną wersję albo użyj opcji ponowienia z historii.</p>}
        <fieldset disabled={busy} className="panel form-panel">
          <legend>Konfiguracja próby</legend>
          <div className="experiment-form">
            <label>Wyprawa eksperymentu<select value={unavailableDraft ? choice : adventure.key} onChange={event => {
              setChoice(event.target.value)
              setValues({})
            }}>{unavailableDraft && <option value={choice} disabled>{choice} · niedostępna</option>}{available?.map(config => <option key={config.key} value={config.key}>{config.name} · v{config.version}</option>)}</select></label>
            <label>Nazwa eksperymentu<input value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="Opcjonalna" /></label>
            <label>Symulacje na wariant<input type="number" required min={1} max={maxTrials} value={trials} onChange={event => setTrials(event.target.value)} /></label>
            <div className="seed-field"><label>Początkowy seed<input type="number" required min={0} max={maxSeed} value={seed} onChange={event => setSeed(event.target.value)} /></label>
              <button type="button" className="refresh" onClick={randomSeed} title="Wylosuj początek nowego zakresu seedów"><Dices size={16} />Losuj seedy</button></div>
            <label>Strategia bota<select value={strategy} onChange={event => setStrategy(event.target.value as Strategy)}>
              {strategies.map(id => <option value={id} key={id}>{strategyDescriptions[id].name}</option>)}
            </select><small>{strategyDescriptions[strategy].detail}</small></label>
            <label>Polityka walki<select value={combat} onChange={event => setCombat(event.target.value as typeof combat)}>
              <option value="auto">Według strategii</option>
              {combatPolicies.map(id => <option value={id} key={id}>{id === 'planner' ? 'Planer' : 'Zachłanna'}</option>)}
            </select><small>{policyDescriptions.combat[combat]}</small></label>
            <label>Polityka eksploracji<select value={expedition} onChange={event => setExpedition(event.target.value as typeof expedition)}>
              <option value="auto">Według strategii</option>
              {expeditionPolicies.map(id => <option value={id} key={id}>{id === 'competent' ? 'Kompetentna' : 'Klasyczna'}</option>)}
            </select><small>{policyDescriptions.expedition[expedition]}</small></label>
            <label className="check"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />
              Porównaj z konfiguracją bazową <small>Ten sam zestaw seedów, strategia i polityki w obu wariantach.</small></label>
          </div>
        </fieldset>
        <div className="parameter-heading">
          <h2>Parametry rozgrywki</h2>
          <button type="button" className="refresh" disabled={busy || !Object.keys(values).length} onClick={() => setValues({})}><RotateCcw size={15} />Przywróć wszystkie domyślne</button>
        </div>
        <div className="parameter-grid">
          {sections.map(section => <fieldset disabled={busy} className="panel form-panel" key={section}>
            <legend>{section}</legend>
            {parameterList.filter(([, spec]) => spec.section === section).map(([key, spec]) => {
              const value = values[key] ?? spec.defaultValue?.toString() ?? ''
              const rangeValue = value !== '' && Number(value) >= spec.min && Number(value) <= spec.max ? Number(value) : spec.defaultValue
              return <div key={key} className="parameter">
                <label htmlFor={'parameter-' + key}>{spec.label}</label>
                {spec.defaultValue === undefined ? <small>Niedostępny w konfiguracji wyprawy.</small> : <>
                  <div className="parameter-controls">
                    {key === 'upgradesEnabled' ? <input id={'parameter-' + key} type="checkbox" checked={value === '1'}
                      onChange={event => setValues({ ...values, [key]: event.target.checked ? '1' : '0' })} /> : <>
                      <input type="range" min={spec.min} max={spec.max} step={spec.step} value={rangeValue}
                        aria-label={spec.label + ' — suwak'} onChange={event => setValues({ ...values, [key]: event.target.value })} />
                      <input id={'parameter-' + key} type="number" required min={spec.min} max={spec.max} step={spec.step}
                        value={value} onChange={event => setValues({ ...values, [key]: event.target.value })} />
                    </>}
                    <button className="icon-button" type="button" disabled={values[key] === undefined} onClick={() => resetParameter(key)}
                      title={'Przywróć: ' + spec.label} aria-label={'Przywróć: ' + spec.label}><RotateCcw size={14} /></button>
                  </div>
                  <small>Domyślnie {decimals.format(spec.defaultValue)} · zakres {decimals.format(spec.min)}–{decimals.format(spec.max)}. {spec.help}</small>
                </>}
              </div>
            })}
          </fieldset>)}
        </div>
        <div className="experiment-actions">
          <span>{Number.isInteger(count) && count > 0 ? count * (compare ? 2 : 1) : '—'} symulacji łącznie</span>
          <button type="submit" className="refresh primary" disabled={busy || unavailableDraft}><Play size={16} />Uruchom eksperyment</button>
        </div>
      </form>}
  </>
}
