import { createReadStream } from 'node:fs'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { adventures, experimentApi, publicJob } from './experiment-api.mjs'
import { playbackData } from './playback-api.mjs'
import { analyzeRuns, fields, readReport, readRun, ReportFormatError } from './report.ts'

const root = fileURLToPath(new URL('.', import.meta.url))
const workspace = resolve(root, '..')
const reports = resolve(process.env.BALANCE_LAB_REPORTS || join(workspace, 'reports'))
const experiments = experimentApi({ reports, workspace })
const filenames = new Set(['summary.json', 'balance-report.json'])

async function reportPaths(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true })
  const paths = await Promise.all(entries.map(entry => {
    const path = prefix + entry.name
    if (entry.isDirectory()) return reportPaths(join(directory, entry.name), path + '/')
    return entry.isFile() && filenames.has(entry.name) ? [path] : []
  }))
  return paths.flat()
}

async function safeFile(path) {
  const resolved = await realpath(join(reports, path))
  const within = relative(await realpath(reports), resolved)
  if (within === '..' || within.startsWith('..' + sep) || resolve(reports, within) === reports) {
    throw new Error('Plik znajduje się poza katalogiem raportów.')
  }
  return resolved
}

function parse(text) {
  try {
    return JSON.parse(text)
  } catch {
    throw new ReportFormatError('Plik zawiera niepoprawny JSON.')
  }
}

async function load(path) {
  const file = await safeFile(path)
  const value = parse(await readFile(file, 'utf8'))
  const experiment = fields(value?.experiment)
  if (['running', 'cancelling'].includes(experiment.status) && experiments.currentId() !== experiment.id) {
    experiment.status = 'interrupted'
  }
  const report = readReport(value, basename(path))
  return { ...report, file }
}

async function getCardNames(report) {
  const directory = pathToFileURL(join(workspace, 'adventures') + '/')
  const candidates = [...await adventures(directory), ...await adventures(new URL('legacy/', directory)).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return []
  })]
  const effective = fields(fields(report.data.experiment).effective)
  const config = effective.cards ? effective : candidates.find(value => value.id === report.id && value.version === report.version)
  return Object.fromEntries((config?.cards ?? []).map(card => [card.id, card.name]))
}

async function catalogEntry(path) {
  const report = await load(path)
  const { kind, id, version, data, file } = report
  const experiment = fields(data.experiment)
  const date = experiment.date ?? data.date ?? (await stat(file)).mtime.toISOString()
  return { path, kind, id, version, date, name: experiment.name ?? basename(dirname(path)),
    verdict: kind === 'balance' && fields(data.holdout).simulations !== undefined ? data.status : undefined,
    ...(experiment.id && { experiment: publicJob(experiment) }) }
}

const explain = error => error instanceof ReportFormatError
  ? 'Niezgodny format. ' + error.message
  : 'Błąd odczytu pliku raportu.'

async function readRuns(path, group) {
  const log = await safeFile(join(dirname(path), 'runs.jsonl'))
  const stream = createReadStream(log, { encoding: 'utf8' })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  const runs = []
  const visited = []
  try {
    for await (const line of lines) {
      if (!line.trim()) continue
      const row = parse(line)
      if (row?.section !== group.section || row.group !== group.name) continue
      const run = readRun(row.result)
      runs.push(run)
      if (visited.length < 8 && Array.isArray(row.rooms) && row.rooms.every(room => typeof room === 'string')) {
        visited.push({ map: run.scenario.map, rooms: row.rooms })
      }
    }
    return analyzeRuns(group, runs, visited)
  } finally {
    lines.close()
    stream.destroy()
  }
}

function reportApi() {
  return {
    name: 'balance-lab-reports',
    configureServer(server) {
      server.middlewares.use('/api/reports', async (request, response) => {
        const send = (status, body) => {
          response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
          response.end(JSON.stringify(body))
        }
        try {
          if (request.method !== 'GET') return send(405, { problem: 'Obsługiwany jest odczyt raportów.' })
          const query = new URL(request.url, 'http://localhost').searchParams
          const path = query.get('path')
          if (path === null) {
            const paths = await reportPaths(reports).catch(error => {
              if (error.code === 'ENOENT') return []
              throw error
            })
            const entries = await Promise.all(paths.sort().map(async path => {
              try {
                return await catalogEntry(path)
              } catch (error) {
                return { path, problem: explain(error) }
              }
            }))
            return send(200, entries)
          }
          if (!filenames.has(basename(path)) || path.split('/').some(part => !part || part === '..' || part === '.')
              || path.includes('\\')) return send(400, { problem: 'Nieprawidłowa ścieżka do raportu.' })
          const { file, ...report } = await load(path)
          const operation = query.get('playback')
          if (operation === 'index' || operation === 'witness') {
            const result = await playbackData(path, report.data, operation, query.get('file'), safeFile)
            return send(result.status, result.payload)
          }
          const { experimentAnalysis, experimentTrials, experiment, ...data } = report.data
          const key = query.get('group')
          if (!key) {
            report.cardNames = await getCardNames(report)
            if (report.kind !== 'balance') {
              const { effective, baseline, seedTriples, ...metadata } = fields(experiment)
              return send(200, { ...report, data: { ...data, ...(experiment && { experiment: metadata }) } })
            }
            try {
              const details = parse(await readFile(await safeFile(join(dirname(path), 'balance-details.json')), 'utf8'))
              const holdout = fields(fields(details).holdout)
              const expected = fields(report.data.holdout)
              if (holdout.simulations !== expected.simulations || holdout.winRate !== expected.winRate
                  || JSON.stringify(holdout.outcomes) !== JSON.stringify(expected.outcomes)) {
                throw new ReportFormatError('balance-details.json nie odpowiada próbie holdout.')
              }
              return send(200, { ...report, details: holdout })
            } catch (error) {
              return send(200, { ...report, detailStatus: error.code === 'ENOENT'
                ? 'Brak pliku balance-details.json.' : explain(error) })
            }
          }
          const group = report.kind === 'quality' && report.groups.find(group => group.key === key)
          if (!group) return send(404, { problem: 'Seria nie występuje w raporcie.' })
          try {
            const saved = fields(experimentAnalysis)[group.key]
            if (saved) return send(200, { analysis: saved })
            return send(200, { analysis: await readRuns(path, group) })
          } catch (error) {
            return send(200, { problem: error.code === 'ENOENT' ? 'Brak pliku runs.jsonl.' : explain(error) })
          }
        } catch (error) {
          return send(error instanceof ReportFormatError ? 422 : 500, { problem: explain(error) })
        }
      })
    },
  }
}

export default defineConfig({
  root,
  publicDir: join(workspace, 'public'),
  cacheDir: join(workspace, 'node_modules/.vite-balance-lab'),
  plugins: [react(), reportApi(), experiments],
  server: { host: '127.0.0.1', port: 4174, strictPort: true, fs: { allow: [workspace] } },
})
