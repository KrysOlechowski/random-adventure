import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { scenarios } from '../src/simulation/run.ts'
import { compactTrial, seedKey } from './history-data.ts'
import { readRun } from './report.ts'
import { maxReplayBytes } from './playback-data.ts'

function witnesses(report) {
  const examples = Array.isArray(report.examples) ? report.examples : []
  const branches = Object.entries(report.continuations ?? {}).flatMap(([group, entries]) =>
    Array.isArray(entries) ? entries.flatMap(row => (Array.isArray(row.replays) ? row.replays : []).flatMap(pair =>
      typeof pair === 'string' ? [{ file: pair, id: group, step: row.step, scenario: row.scenario }] : [])) : [])
  return [...examples, ...branches].filter(row => typeof row?.file === 'string' && /^[\w.-]+\.replay\.json$/.test(row.file))
}

const diagnosticKeys = ['worseGearQuote', 'paidHealingCoveredByFreeSource', 'moreExpensiveFullHealing',
  'worseGearEquipped', 'avoidableTrapCost']

async function qualityRuns(path, cases, safeFile) {
  const file = await safeFile(join(dirname(path), 'runs.jsonl'))
  if ((await stat(file)).size > 32 * 1024 * 1024) throw new Error('Dziennik przekracza 32 MiB.')
  const stream = createReadStream(file, { encoding: 'utf8' })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  const groups = new Map()
  try {
    for await (const line of lines) {
      if (!line.trim()) continue
      const row = JSON.parse(line)
      if (!['production', 'synthetic'].includes(row.section) || typeof row.group !== 'string') continue
      const run = readRun(row.result)
      const group = (row.section === 'synthetic' ? 'Syntetyczna · ' : 'Wyprawa · ') + row.group
      const point = compactTrial(run)
      const flags = diagnosticKeys.filter(key => row.counters?.[key] > 0)
      for (const [key, count] of Object.entries(row.combat ?? {})) {
        if (key.startsWith('proof_') && count > 0) flags.push(key.slice(6))
      }
      const witness = cases.find(item => item.id.startsWith(row.section + '-' + row.group + '-')
        && item.scenario && seedKey(item.scenario) === seedKey(point.seed))
      const results = groups.get(group) ?? []
      results.push({ seed: point.seed, strategy: run.scenario.strategy, result: { ...point, diagnostics: flags }, witness })
      groups.set(group, results)
    }
  } finally {
    lines.close()
    stream.destroy()
  }
  return [...groups].map(([group, rows]) => ({ group, rows }))
}

export async function playbackData(path, data, operation, witness, safeFile) {
  const cases = witnesses(data)
  if (operation === 'witness') {
    const reference = cases.find(row => row.file === witness)
    if (!reference) return { status: 404, payload: { problem: 'Raport nie wskazuje takiego zapisu.' } }
    try {
      const file = await safeFile(join(dirname(path), reference.file))
      if ((await stat(file)).size > maxReplayBytes) return { status: 413, payload: { problem: 'Zapis przekracza 5 MiB.' } }
      return { status: 200, payload: { tape: JSON.parse(await readFile(file, 'utf8')), reference } }
    } catch (error) {
      if (error.code === 'ENOENT') return { status: 404, payload: { problem: 'Brak pliku zapisu wskazanego przez raport.' } }
      throw error
    }
  }
  const experiment = data.experiment
  if (!experiment && data.production) {
    try {
      return { status: 200, payload: { cases, groups: await qualityRuns(path, cases, safeFile), engineVersion: data.engineVersion } }
    } catch (error) {
      return { status: 200, payload: { cases, groups: [],
        problem: error.code === 'ENOENT' ? 'Brak pliku runs.jsonl.' : 'Nie udało się odczytać wyników jednostkowych 3C.' } }
    }
  }
  const trials = experiment?.input?.trials
  const seed = experiment?.input?.seed
  const knownPlan = Number.isSafeInteger(trials) && trials > 0 && trials <= 512 && Number.isSafeInteger(seed) && seed >= 0
  const seeds = experiment?.status === 'completed' && knownPlan
    ? experiment.seedTriples ?? scenarios(seed, trials, [experiment.input.strategy]).map(({ map, combat, bot }) => ({ map, combat, bot }))
    : []
  const groups = [['Eksperymentalna', experiment?.effective], ['Bazowa', experiment?.baseline]].flatMap(([group, config]) => {
    const rows = data.experimentTrials?.[group]
    if (Array.isArray(rows) && rows.length) return [{ group, config, rows: rows.map(result => ({ seed: result.seed, result })) }]
    return config && seeds.length ? [{ group, config, rows: seeds.map(seed => ({ seed })) }] : []
  })
  return { status: 200, payload: { cases, groups, strategy: experiment?.input?.strategy, policies: experiment?.policies,
    engineVersion: experiment?.engineVersion } }
}
