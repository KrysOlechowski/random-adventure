import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { act, observe } from '../src/engine/game.ts'
import { recordReplay } from '../src/engine/replay.ts'
import { makeBot } from '../src/simulation/bot.ts'
import { adventure, avoidableDefeat, botSeed, winningActions } from '../tests/fixtures/avoidable-defeat.ts'

const { values } = parseArgs({ options: { record: { type: 'string' } } })
const initial = avoidableDefeat()
const expected = winningActions.reduce((game, action) => act(adventure, game, action), initial)
const strategy = 'balanced'
const choose = makeBot(strategy, botSeed)
const recording = values.record && recordReplay(adventure, initial, { kind: 'bot', seed: botSeed, strategy })
const deck = initial.deck.map(id => adventure.cards.find(card => card.id === id))
const decisions = []
let game = initial
for (let step = 0; step < 20 && game.combat?.turn === 1; step++) {
  const action = choose({ view: observe(adventure, game), deck, starters: [] })
  if (!action) throw new Error('Bot nie wybrał akcji.')
  const after = act(adventure, game, action)
  if (after === game) throw new Error('Bot wybrał niedozwoloną akcję.')
  const card = action.type === 'play' && game.combat.hand.find(card => card.key === action.key)
  decisions.push({ ...action, ...(card && { card: card.cardId }) })
  if (recording) recording.append(action, after)
  game = after
}
if (recording) await writeFile(values.record, JSON.stringify(await recording.finish(), null, 2) + '\n')
console.log(JSON.stringify({
  expected: { actions: winningActions, phase: expected.phase, hp: expected.hp },
  bot: { strategy, decisions, phase: game.phase, hp: game.hp, wonFirstTurn: game.phase === 'reward' },
}, null, 2))
