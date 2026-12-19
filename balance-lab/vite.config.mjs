import { createReadStream } from 'node:fs'
import { readdir, readFile, realpath } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { analyzeRuns, fields, readReport, readRun, ReportFormatError } from './report.ts'

const root = fileURLToPath(new URL('.', import.meta.url))
const workspace = resolve(root, '..')
const reports = resolve(process.env.BALANCE_LAB_REPORTS || join(workspace, 'reports'))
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
  const value = parse(await readFile(await safeFile(path), 'utf8'))
  return readReport(value, basename(path))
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
                const { kind, id, version } = await load(path)
                return { path, kind, id, version }
              } catch (error) {
                return { path, problem: explain(error) }
              }
            }))
            return send(200, entries)
          }
          if (!filenames.has(basename(path)) || path.split('/').some(part => !part || part === '..' || part === '.')
              || path.includes('\\')) return send(400, { problem: 'Nieprawidłowa ścieżka do raportu.' })
          const report = await load(path)
          const key = query.get('group')
          if (!key) {
            if (report.kind !== 'balance') return send(200, report)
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
  publicDir: false,
  cacheDir: join(workspace, 'node_modules/.vite-balance-lab'),
  plugins: [react(), reportApi()],
  server: { host: '127.0.0.1', port: 4174, strictPort: true, fs: { allow: [workspace] } },
})
