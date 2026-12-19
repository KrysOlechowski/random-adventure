import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { run, scenarios } from '../src/simulation/run.ts'
import { headline } from '../src/simulation/statistics.ts'
import { checkTurn } from '../tests/fixtures/turn-oracle.ts'

const { values } = parseArgs({ options: {
  file: { type: 'string', default: 'adventures/sluice-below.json' },
  runs: { type: 'string', default: '64' }, seed: { type: 'string', default: '200000' },
} })
const runs = Number(values.runs)
const seed = Number(values.seed)
if (!/^\d+$/.test(values.runs) || runs < 1 || runs > 128 || !/^\d+$/.test(values.seed) || seed > 0xffffffff) {
  throw new Error('Liczba wypraw musi mieścić się w zakresie 1–128, a seed musi być liczbą 32-bitową bez znaku.')
}

const adventure = JSON.parse(await readFile(values.file, 'utf8'))
const base = scenarios(seed, runs, ['balanced']).map(scenario => ({ ...scenario, expeditionPolicy: 'legacy' }))
const profiles = ['greedy', 'planner']
const times = { greedy: [], planner: [] }
const measured = {}
for (let pass = 0; pass <= 6; pass++) {
  for (const combatPolicy of (pass % 2 ? profiles.toReversed() : profiles)) {
    const started = performance.now()
    const result = base.map(scenario => run(adventure, { ...scenario, combatPolicy }))
    const elapsed = performance.now() - started
    if (pass) times[combatPolicy].push(elapsed)
    measured[combatPolicy] = result
  }
}

function inspect(combatPolicy) {
  const counts = { turns: 0, assessed: 0, incomplete: 0, winsAvailable: 0, missedWins: 0, survivable: 0, avoidableDeaths: 0 }
  const examples = {}
  for (const scenario of base) run(adventure, { ...scenario, combatPolicy }, undefined, (config, initial) => {
    let turnStart
    let before = initial
    return (action, after) => {
      if (!before.combat && after.combat) turnStart = after
      else if (turnStart && after.combat?.turn !== turnStart.combat.turn) {
        counts.turns++
        const test = checkTurn(config, turnStart)
        if (!test.complete) counts.incomplete++
        else {
          counts.assessed++
          counts.winsAvailable += Number(test.wins)
          counts.survivable += Number(test.survives)
          const missed = test.wins && (!!after.combat || after.hp <= 0)
          const died = test.survives && after.hp <= 0
          counts.missedWins += Number(missed)
          counts.avoidableDeaths += Number(died)
          if (missed) examples.missedWin ??= { ...scenario, combatPolicy, room: turnStart.roomId, turn: turnStart.combat.turn }
          if (died) examples.avoidableDeath ??= { ...scenario, combatPolicy, room: turnStart.roomId, turn: turnStart.combat.turn }
        }
        turnStart = after.combat ? after : undefined
      }
      before = after
    }
  })
  return { ...counts, examples }
}

const separatelyWon = { greedy: 0, planner: 0, both: 0, neither: 0 }
for (const [index, greedy] of measured.greedy.entries()) {
  const planner = measured.planner[index]
  const oldWin = greedy.outcome === 'win'
  const newWin = planner.outcome === 'win'
  separatelyWon[oldWin && newWin ? 'both' : oldWin ? 'greedy' : newWin ? 'planner' : 'neither']++
}

console.log(JSON.stringify({
  adventure: { id: adventure.id, version: adventure.version }, runs, seed, separatelyWon,
  policies: Object.fromEntries(profiles.map(policy => {
    const samples = times[policy].toSorted((a, b) => a - b)
    return [policy, { ...headline(measured[policy]), ms: (samples[2] + samples[3]) / 2, diagnostics: inspect(policy) }]
  })),
}, null, 2))
