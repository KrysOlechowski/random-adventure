import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { run, scenarios } from '../src/simulation/run'
import { summarize } from '../src/simulation/statistics'
import type { Adventure } from '../src/engine/types'
import adventure from '../adventures/sluice-below.json' with { type: 'json' }

const url = 'http://127.0.0.1:4174'
const panel = '/api/experiments'

test.describe.configure({ mode: 'serial' })

test('uruchamia prawdziwe pary z formularza i ponownie otwiera raport', async ({ page, request }, info) => {
  const name = 'Kontrola złota ' + randomUUID().slice(0, 8)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(url)
  await page.getByRole('button', { name: 'Eksperymenty' }).click()
  await page.getByLabel('Nazwa eksperymentu').fill(name)
  await page.getByRole('button', { name: 'Losuj seedy' }).click()
  await expect(page.getByLabel('Początkowy seed')).not.toHaveValue('830500')
  await page.getByLabel('Początkowy seed').fill('830500')
  await page.getByLabel('Symulacje na wariant').fill('32')
  const gold = page.getByRole('spinbutton', { name: 'Mnożnik złota z nagród', exact: true })
  await gold.fill('2')
  await page.getByRole('button', { name: 'Przywróć: Mnożnik złota z nagród', exact: true }).click()
  await expect(gold).toHaveValue('1')
  await gold.fill('1.5')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440)
  await page.screenshot({ path: info.outputPath('eksperyment-1440.png'), fullPage: true })
  await page.getByRole('button', { name: 'Uruchom eksperyment' }).click()
  await expect(page.getByRole('status')).toContainText('Ukończony · 64 / 64', { timeout: 15000 })
  await expect(page.getByRole('heading', { name: 'Porównanie z konfiguracją bazową' })).toBeVisible()
  await expect(page.getByRole('rowheader', { name: 'Zdobyte złoto' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: info.outputPath('wyniki-1440.png'), fullPage: true })

  const job = await (await request.get(url + panel)).json()
  const file = JSON.parse(await readFile('reports/' + job.path, 'utf8'))
  expect(file.experiment.effective.enemies[0].gold).toBe(Math.round(adventure.enemies[0].gold * 1.5))
  expect(file.experiment.baseline.enemies[0].gold).toBe(adventure.enemies[0].gold)
  expect(file.experiment.changed).toMatchObject([{ key: 'rewardGold', base: 1, value: 1.5 }])
  const plan = scenarios(830500, 32, ['balanced'])
  expect(file.experiment.seedTriples).toEqual(plan.map(({ map, combat, bot }) => ({ map, combat, bot })))
  const existing = summarize(plan.map(scenario =>
    run(adventure as unknown as Adventure, { ...scenario, combatPolicy: 'planner', expeditionPolicy: 'competent' })))
  expect(file.experimentAnalysis['production/Bazowa'].stats).toEqual(existing)
  expect(job.comparison.find((row: { metric: string }) => row.metric === 'Zdobyte złoto').delta).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Otwórz raport' }).click()
  await expect(page.getByRole('combobox', { name: 'Raport' })).toHaveValue(job.path)
  await expect(page.getByRole('list', { name: 'Końcowe zdrowie' })).toBeVisible()
  await page.getByRole('button', { name: 'Karty i talie' }).click()
  await expect(page.getByRole('heading', { name: 'Najczęstsze zagrania' })).toBeVisible()
  expect(await page.getByRole('rowheader').allTextContents()).toContain(adventure.cards.find(card => card.id === 'lever')!.name)
  await page.reload()
  await page.getByRole('combobox', { name: 'Raport' }).selectOption(job.path)
  await expect(page.getByRole('heading', { name: 'Porównanie z konfiguracją bazową' })).toBeVisible()
  expect(errors).toEqual([])
})

test('odrzuca równoległy start i zapisuje anulowanie bez oceny ukończenia', async ({ page, request }) => {
  await page.goto(url)
  await page.getByRole('button', { name: 'Eksperymenty' }).click()
  await page.getByLabel('Nazwa eksperymentu').fill('Próba anulowania')
  await page.getByLabel('Symulacje na wariant').fill('512')
  await page.getByRole('button', { name: 'Uruchom eksperyment' }).click()
  await expect(page.getByRole('button', { name: 'Anuluj', exact: true })).toBeVisible()
  const duplicate = await request.post(url + panel, { data: {} })
  expect(duplicate.status()).toBe(409)
  await page.getByRole('button', { name: 'Anuluj', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Anulowany', { timeout: 10000 })
  const job = await (await request.get(url + panel)).json()
  expect(job.completed).toBeLessThan(job.total)
  await page.getByRole('button', { name: 'Otwórz raport' }).click()
  await expect(page.getByRole('status')).toContainText('Anulowany')
  await expect(page.getByRole('heading', { name: 'Porównanie z konfiguracją bazową' })).toHaveCount(0)
})

test('waliduje dane przy bezpośrednim wywołaniu API i odrzuca zewnętrzne pochodzenie', async ({ request }) => {
  const options = await request.get(url + panel + '/options')
  expect(options.ok()).toBe(true)
  expect((await options.json())[0].id).toBe(adventure.id)
  const origin = await request.post(url + panel, { data: {}, headers: { Origin: 'https://example.com' } })
  expect(origin.status()).toBe(403)
  const bad = await request.post(url + panel, { data: { adventure: 'sluice-below@2', name: '', compare: false,
    trials: 1, seed: 1, strategy: 'balanced', combatPolicy: 'auto', expeditionPolicy: 'auto', overrides: { energy: 10000 } } })
  expect(bad.status()).toBe(400)
  expect((await bad.json()).problem).toContain('Bazowa energia')
})
