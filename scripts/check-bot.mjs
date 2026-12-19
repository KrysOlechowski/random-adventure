import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { act, observe } from '../src/engine/game.ts'
import { recordReplay, replayCommands } from '../src/engine/replay.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { combatPolicies, expeditionPolicies, strategies } from '../src/simulation/types.ts'
import { adventure, avoidableDefeat, botSeed, winningActions } from '../tests/fixtures/avoidable-defeat.ts'

try {
  const { values } = parseArgs({ options: {
    record: { type: 'string' }, replay: { type: 'string' }, step: { type: 'string' },
    'combat-policy': { type: 'string' }, 'expedition-policy': { type: 'string' }, explain: { type: 'boolean' },
  } })
  if (values.step !== undefined && (!values.replay || !/^\d+$/.test(values.step))) {
    throw new Error('Podaj numer kroku wraz z --replay.')
  }
  const input = values.replay && JSON.parse(await readFile(values.replay, 'utf8'))
  const source = input?.source?.kind === 'bot' ? input.source : undefined
  const combatPolicy = values['combat-policy'] ?? 'planner'
  const expeditionPolicy = values['expedition-policy'] ?? 'competent'
  if (!combatPolicies.includes(combatPolicy)) throw new Error(`Nieznana polityka walki: ${combatPolicy}`)
  if (!expeditionPolicies.includes(expeditionPolicy)) throw new Error(`Nieznana polityka poza walką: ${expeditionPolicy}`)
  const strategy = strategies.includes(source?.strategy) ? source.strategy : 'balanced'
  const seed = source?.seed ?? botSeed
  const config = input ? input.adventure?.configuration : adventure
  const cards = new Map(config?.cards.map(card => [card.id, card]))
  const starters = config?.starters.map(starter => ({ id: starter.id, cards: starter.cards.map(id => cards.get(id)) })) ?? []
  const context = game => {
    const view = observe(config, game)
    return { view, deck: view.deck.map(id => cards.get(id)), starters: view.phase === 'setup' ? starters : [] }
  }
  const plans = []
  let expedition
  let diagnosing = false
  const choose = makeBot(strategy, seed, { combatPolicy, expeditionPolicy, explain: values.explain,
    onPlan: values.explain ? plan => { if (diagnosing) plans.push(plan) } : undefined,
    onExpeditionDecision: decision => { if (diagnosing) expedition = decision },
  })
  const initial = input ? (await replayCommands(input, values.step === undefined ? undefined : Number(values.step),
    game => { choose(context(game)) })).game : avoidableDefeat()
  diagnosing = true
  const recording = values.record && recordReplay(config, initial, { kind: 'bot', seed, strategy, combatPolicy, expeditionPolicy })
  let result
  if (initial.combat) {
    const expected = !input && winningActions.reduce((game, action) => act(config, game, action), initial)
    const decisions = []
    let game = initial
    for (let step = 0; step < 100 && game.combat?.turn === initial.combat.turn; step++) {
      const action = choose(context(game))
      if (!action) throw new Error('Bot nie wybrał akcji.')
      const after = act(config, game, action)
      if (after === game) throw new Error('Bot wybrał niedozwoloną akcję.')
      const card = action.type === 'play' && game.combat.hand.find(card => card.key === action.key)
      decisions.push({ ...action, ...(card && { card: card.cardId }) })
      if (recording) recording.append(action, after)
      game = after
    }
    if (game.combat?.turn === initial.combat.turn) throw new Error('Limit 100 komend w analizowanej turze.')
    const visible = observe(config, initial).combat
    result = {
      ...(expected && { expected: { actions: winningActions, phase: expected.phase, hp: expected.hp } }),
      bot: { strategy, combatPolicy, decisions, phase: game.phase, hp: game.hp, wonFirstTurn: game.hp > 0 && !game.combat },
      ...(values.explain && { start: { hp: initial.hp, energy: visible.energy,
        hand: visible.hand.map(({ key, name, cost, effect }) => ({ key, name, cost, effect })),
        foes: visible.foes.map(({ key, name, hp, block, intent, canSummon }) => ({ key, name, hp, block, intent, canSummon })),
      }, plans }),
    }
  } else {
    if (!['setup', 'map', 'reward'].includes(initial.phase)) throw new Error('Wybierz krok przed zakończeniem wyprawy.')
    const decision = choose(context(initial))
    if (recording && decision) {
      const after = act(config, initial, decision)
      if (after === initial) throw new Error('Bot wybrał niedozwoloną akcję.')
      recording.append(decision, after)
    }
    result = { bot: { strategy, expeditionPolicy, decision }, start: { phase: initial.phase, room: initial.roomId,
      hp: initial.hp, maxHp: initial.maxHp, gold: initial.gold, deck: initial.deck },
    ...(values.explain && expedition && { expedition }) }
  }
  if (recording) await writeFile(values.record, JSON.stringify(await recording.finish(), null, 2) + '\n')
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
