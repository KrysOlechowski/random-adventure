import { randomInt, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { applyOverrides, effectivePolicies, maxTrials, parameters, seedSpace, validateExperiment } from './experiment.ts'

const keyFor = config => config.id + '@' + config.version
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const reportPath = id => 'experiments/' + id + '/summary.json'

export async function adventures(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  return Promise.all(entries.filter(entry => entry.isFile() && entry.name.endsWith('.json')).map(async entry =>
    JSON.parse(await readFile(new URL(entry.name, directory), 'utf8'))))
}

export const publicJob = ({ id, name, date, status, completed, total, elapsedMs, comparison, error }) => ({
  id, name, date, status, completed, total, elapsedMs, comparison, error, path: reportPath(id),
})

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function body(request) {
  let content = ''
  for await (const chunk of request) {
    content += chunk
    if (content.length > 16000) throw new RequestError(413, 'Formularz przekracza dozwolony rozmiar.')
  }
  try {
    return JSON.parse(content)
  } catch {
    throw new RequestError(400, 'Niepoprawny formularz JSON.')
  }
}

function local(request) {
  const host = request.headers.host
  return /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host ?? '')
    && (!request.headers.origin || request.headers.origin === 'http://' + host)
    && request.headers['sec-fetch-site'] !== 'cross-site'
}

export function experimentApi({ reports, workspace }) {
  // A bundled Vite config executes from Vite's temp directory.
  const workerFile = join(workspace, 'balance-lab/experiment-worker.mjs')
  const configDirectory = pathToFileURL(join(workspace, 'adventures') + '/')
  let active
  let recent

  async function persist(document) {
    const path = join(reports, reportPath(document.experiment.id))
    const temporary = path + '.tmp'
    await writeFile(temporary, JSON.stringify(document, null, 2) + '\n')
    await rename(temporary, path)
  }

  function progress() {
    return active ? publicJob({ ...active.document.experiment, elapsedMs: Math.round(performance.now() - active.started) }) : recent
  }

  async function finish(job, document) {
    if (job.finishing) return
    job.finishing = true
    try {
      await persist(document)
      recent = publicJob(document.experiment)
    } catch (error) {
      console.error('Balance Lab:', error)
      recent = publicJob({ ...document.experiment, status: 'failed', error: 'Nie udało się zapisać końcowego raportu.' })
    } finally {
      active = undefined
    }
  }

  function failure(job) {
    return finish(job, { ...job.document, experiment: { ...job.document.experiment, status: 'failed',
      elapsedMs: Math.round(performance.now() - job.started), error: 'Proces symulacji zakończył się bez kompletnego raportu.' } })
  }

  async function start(payload) {
    if (active) throw new RequestError(409, 'Inny eksperyment jest już w toku.')
    const configs = await adventures(configDirectory)
    const base = configs.find(config => keyFor(config) === payload?.adventure)
    if (!base) throw new RequestError(400, 'Nieznana wyprawa lub wersja.')
    let input, variant
    try {
      input = validateExperiment(base, payload)
      variant = applyOverrides(base, input.overrides)
    } catch (error) {
      throw new RequestError(400, error.message)
    }
    if (active) throw new RequestError(409, 'Inny eksperyment jest już w toku.')
    const id = randomUUID()
    const date = new Date().toISOString()
    const experiment = {
      id, date, name: input.name || 'Eksperyment ' + id.slice(0, 8), status: 'running', input,
      policies: effectivePolicies(input), changed: Object.entries(input.overrides).map(([key, value]) => ({
        key, label: parameters(base)[key].label, base: parameters(base)[key].defaultValue, value,
      })),
      effective: variant, ...(input.compare && { baseline: base }),
      completed: 0, total: input.trials * (input.compare ? 2 : 1), elapsedMs: 0,
    }
    const document = { schemaVersion: 1, adventure: { id: base.id, version: base.version, title: base.title },
      production: {}, experiment }
    const cancellation = new SharedArrayBuffer(4)
    const job = { document, cancellation, started: performance.now(), finishing: false }
    active = job
    try {
      await mkdir(join(reports, 'experiments', id), { recursive: true })
      await persist(document)
      job.worker = new Worker(workerFile, { workerData: { base, variant, metadata: experiment, cancellation } })
      job.worker.on('message', message => {
        if (message.type === 'progress') experiment.completed = message.completed
        if (message.type === 'finished') void finish(job, message.document)
      })
      job.worker.on('error', error => {
        console.error('Balance Lab:', error)
        void failure(job)
      })
      job.worker.on('exit', () => void failure(job))
      return progress()
    } catch (error) {
      console.error('Balance Lab:', error)
      await failure(job)
      throw new RequestError(500, 'Nie udało się uruchomić eksperymentu.')
    }
  }

  function configureServer(server) {
    server.httpServer?.once('close', () => { void active?.worker?.terminate() })
    server.middlewares.use('/api/experiments', async (request, response) => {
      const send = (status, data) => {
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        response.end(JSON.stringify(data))
      }
      try {
        if (!local(request)) throw new RequestError(403, 'Usługa jest dostępna lokalnie.')
        const url = new URL(request.url, 'http://localhost')
        if (request.method === 'GET') {
          if (url.pathname === '/options') {
            const configs = await adventures(configDirectory)
            return send(200, configs.map(config => ({ key: keyFor(config), id: config.id, version: config.version,
              name: config.title, parameters: parameters(config) })))
          }
          if (url.pathname === '/seed') {
            return send(200, { seed: randomInt(seedSpace - maxTrials + 1) })
          }
          if (url.pathname === '/') return send(200, progress() ?? null)
        }
        if (request.method === 'POST' && request.headers['content-type'] === 'application/json') {
          if (url.pathname === '/') return send(202, await start(await body(request)))
          if (url.pathname === '/cancel') {
            const payload = await body(request)
            if (!active || active.finishing || !idPattern.test(payload?.id ?? '') || payload.id !== active.document.experiment.id) {
              throw new RequestError(409, 'Eksperyment już się zakończył lub nie jest uruchomiony.')
            }
            active.document.experiment.status = 'cancelling'
            Atomics.store(new Int32Array(active.cancellation), 0, 1)
            return send(202, progress())
          }
        }
        return send(405, { problem: 'Nieobsługiwana operacja eksperymentu.' })
      } catch (error) {
        if (!(error instanceof RequestError)) console.error('Balance Lab:', error)
        return send(error.status ?? 500, { problem: error.status ? error.message : 'Błąd lokalnej usługi eksperymentów.' })
      }
    })
  }
  return { name: 'balance-lab-experiments', configureServer, currentId: () => active?.document.experiment.id }
}
