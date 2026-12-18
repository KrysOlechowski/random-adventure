import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { act, observe } from '../src/engine/game.ts'
import { recordReplay, replayCommands } from '../src/engine/replay.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { combatPolicies } from '../src/simulation/types.ts'
import { adventure, avoidableDefeat, botSeed, winningActions } from '../tests/fixtures/avoidable-defeat.ts'

try {
  const { values } = parseArgs({ options: {
    record: { type: 'string' }, replay: { type: 'string' }, step: { type: 'string' },
    'combat-policy': { type: 'string', default: 'planner' }, explain: { type: 'boolean' },
  } })
  const combatPolicy = values['combat-policy']
  if (!combatPolicies.includes(combatPolicy)) throw new Error(`Nieznana polityka walki: ${combatPolicy}`)
  if (values.step !== undefined && (!values.replay || !/^\d+$/.test(values.step))) {
    throw new Error('Podaj numer kroku wraz z --replay.')
  }
  const input = values.replay && JSON.parse(await readFile(values.replay, 'utf8'))
  const initial = input ? (await replayCommands(input, values.step === undefined ? undefined : Number(values.step))).game
    : avoidableDefeat()
  if (!initial.combat) throw new Error('Wybierz krok w trakcie walki.')
  const config = input ? input.adventure.configuration : adventure
  const expected = !input && winningActions.reduce((game, action) => act(config, game, action), initial)
  const strategy = 'balanced'
  const plans = []
  const choose = makeBot(strategy, botSeed, { combatPolicy, explain: values.explain,
    onPlan: values.explain ? plan => plans.push(plan) : undefined })
  const recording = values.record && recordReplay(config, initial, { kind: 'bot', seed: botSeed, strategy, combatPolicy })
  const deck = initial.deck.map(id => config.cards.find(card => card.id === id))
  const decisions = []
  let game = initial
  for (let step = 0; step < 100 && game.combat?.turn === initial.combat.turn; step++) {
    const view = observe(config, game)
    const action = choose({ view, deck, starters: [] })
    if (!action) throw new Error('Bot nie wybrał akcji.')
    const after = act(config, game, action)
    if (after === game) throw new Error('Bot wybrał niedozwoloną akcję.')
    const card = action.type === 'play' && game.combat.hand.find(card => card.key === action.key)
    decisions.push({ ...action, ...(card && { card: card.cardId }) })
    if (recording) recording.append(action, after)
    game = after
  }
  if (game.combat?.turn === initial.combat.turn) throw new Error('Limit 100 komend w analizowanej turze.')
  if (recording) await writeFile(values.record, JSON.stringify(await recording.finish(), null, 2) + '\n')
  const visible = observe(config, initial).combat
  console.log(JSON.stringify({
    ...(expected && { expected: { actions: winningActions, phase: expected.phase, hp: expected.hp } }),
    bot: { strategy, combatPolicy, decisions, phase: game.phase, hp: game.hp,
      wonFirstTurn: game.hp > 0 && !game.combat },
    ...(values.explain && { start: { hp: initial.hp, energy: visible.energy,
      hand: visible.hand.map(({ key, name, cost, effect }) => ({ key, name, cost, effect })),
      foes: visible.foes.map(({ key, name, hp, block, intent, canSummon }) => ({ key, name, hp, block, intent, canSummon })),
    }, plans }),
  }, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
