import { expect, test } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { recordReplay, replayCommands } from '../src/engine/replay'
import { run } from '../src/simulation/run'
import { adventure } from './fixtures/avoidable-defeat'

const endpoint = 'http://127.0.0.1:4174'
const scenario = { map: 845000, combat: 2377838745, bot: 2685914231, strategy: 'balanced',
  combatPolicy: 'planner', expeditionPolicy: 'competent' } as const

async function recordRun() {
  let recording!: ReturnType<typeof recordReplay>
  run(adventure, scenario, undefined, (config, initial) => {
    recording = recordReplay(config, initial, { kind: 'bot', seed: scenario.bot, strategy: scenario.strategy,
      combatPolicy: scenario.combatPolicy, expeditionPolicy: scenario.expeditionPolicy }, 'seeds')
    return recording.append
  })
  return recording.finish()
}

test('sprawdza oryginalny replay walki, klatki walki, suwak i odtwarzanie', async ({ page }, info) => {
  const tape = await recordRun()
  const expected = await replayCommands(tape)
  const total = tape.steps.length
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`) })
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(endpoint)
  await page.getByRole('button', { name: 'Rozgrywki', exact: true }).click()
  const input = page.getByLabel('Plik odtworzenia')
  await input.setInputFiles({ name: 'wyprawa.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tape)) })
  await expect(page.getByText('Oryginalny zapis bota')).toBeVisible()
  await expect(page.getByTestId('replay-step')).toHaveText(`Krok 0 / ${total}`)
  await page.getByRole('button', { name: 'Następna walka' }).click()
  await expect(page.getByRole('heading', { name: 'Karty na ręce' })).toBeVisible()
  await expect(page.locator('.replay-foes')).toContainText('Poziom')
  const position = Number(await page.getByRole('slider').inputValue())
  const middle = await replayCommands(tape, position)
  await expect(page.getByTestId('replay-hp')).toHaveText(middle.game.hp + ' / ' + middle.game.maxHp + ' PŻ')
  await expect.poll(() => page.locator('.replay-foe-top img').first().evaluate(img => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  await page.locator('.replay-board').screenshot({ path: info.outputPath('walka-1440.png') })
  await page.getByRole('slider').press('End')
  await expect(page.getByTestId('replay-step')).toHaveText(`Krok ${total} / ${total}`)
  await expect(page.getByTestId('replay-hp')).toHaveText(expected.game.hp + ' / ' + expected.game.maxHp + ' PŻ')
  await expect(page.getByText('Zwycięstwo · ' + expected.game.visited.length + ' / ' + expected.game.rooms.length + ' odkrytych miejsc')).toBeVisible()
  await page.getByRole('button', { name: 'Poprzedni krok' }).click()
  await expect(page.getByTestId('replay-step')).toHaveText(`Krok ${total - 1} / ${total}`)
  await page.getByRole('button', { name: 'Początek', exact: true }).click()
  await page.getByRole('combobox', { name: 'Prędkość', exact: true }).selectOption('2')
  await page.getByRole('button', { name: 'Odtwarzaj', exact: true }).click()
  await expect(page.getByTestId('replay-step')).not.toHaveText(`Krok 0 / ${total}`)
  await page.getByRole('button', { name: 'Pauza', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Odtwarzaj', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440)
  await page.locator('.replay-chart').screenshot({ path: info.outputPath('zdrowie-1440.png') })
  expect(errors).toEqual([])
})

test('importuje rzeczywisty eksport gracza i komunikuje zły JSON, wersję, rozbieżność oraz brak danych', async ({ page, context }) => {
  const game = await context.newPage()
  await game.goto('/')
  const menu = game.getByRole('button', { name: 'Menu gry' })
  await menu.click()
  await game.getByRole('button', { name: 'Rejestruj przebieg do odświeżenia' }).click()
  await game.keyboard.press('Escape')
  await game.getByRole('button', { name: /^Mechanik/ }).click()
  await menu.click()
  const [exported] = await Promise.all([game.waitForEvent('download'), game.getByRole('button', { name: 'Pobierz przebieg' }).click()])
  const stream = await exported.createReadStream()
  const parts: Buffer[] = []
  for await (const part of stream) parts.push(Buffer.from(part))
  const data = Buffer.concat(parts)
  await game.close()

  await page.goto(endpoint)
  await page.getByRole('button', { name: 'Rozgrywki', exact: true }).click()
  const input = page.getByLabel('Plik odtworzenia')
  async function upload(buffer: Buffer) {
    await input.setInputFiles({ name: 'gracz.json', mimeType: 'application/json', buffer })
  }
  await upload(data)
  await expect(page.getByText('Oryginalny zapis gracza')).toBeVisible()
  await page.getByRole('button', { name: 'Analizuj decyzję' }).click()
  await expect(page.getByText(/Propozycja bota jest punktem odniesienia do decyzji gracza/)).toBeVisible()
  await page.getByRole('button', { name: 'Następny krok' }).click()
  await expect(page.getByTestId('replay-step')).toHaveText('Krok 1 / 1')
  await upload(Buffer.from('{'))
  await expect(page.getByRole('alert')).toContainText('Niepoprawny JSON')
  const parsed = JSON.parse(data.toString('utf8'))
  await upload(Buffer.from(JSON.stringify({ ...parsed, rulesVersion: 999 })))
  await expect(page.getByRole('alert')).toContainText('Nieobsługiwana wersja reguł silnika')
  parsed.steps[0].checksum = 'inny'
  await upload(Buffer.from(JSON.stringify(parsed)))
  await expect(page.getByRole('alert')).toContainText('Krok 1: Rozbieżność stanu')
  await page.getByRole('combobox', { name: 'Wyprawa', exact: true }).selectOption('sluice-below')
  await page.getByRole('combobox', { name: 'Raport', exact: true }).selectOption('sluice-below/balance-report.json')
  await expect(page.getByText('Brak wyników jednostkowych i zapisów komend w tym raporcie.')).toBeVisible()
})

test('oznacza historyczny kontrprzykład 3C jako niezgodny', async ({ page }) => {
  test.skip(!process.env.BALANCE_LAB_VISUAL_CHECK, 'Test wymaga lokalnych plików diagnostycznych 3C.')
  await page.goto(endpoint)
  await page.getByRole('combobox', { name: 'Wyprawa', exact: true }).selectOption('sluice-below')
  await page.getByRole('combobox', { name: 'Raport', exact: true }).selectOption('quality-3c/main/summary.json')
  await page.getByRole('button', { name: 'Rozgrywki', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Wariant', exact: true }).locator('option', { hasText: 'Wyprawa · competent' })).toHaveCount(1)
  await page.getByRole('combobox', { name: 'Zapis diagnostyczny 3C', exact: true }).selectOption('production-greedy-combat-avoidable-death.replay.json')
  await page.getByRole('button', { name: 'Otwórz zapis', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Nieobsługiwana wersja reguł silnika')
  await expect(page.getByTestId('replay-step')).toHaveCount(0)
})
