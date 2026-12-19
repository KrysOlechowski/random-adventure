import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const url = 'http://127.0.0.1:4174'
const reportPath = 'quality-3c/main/summary.json'
const historicPath = 'sluice-below/balance-report.json'

test('otwiera rzeczywisty raport balansu, sprawdza metryki i nawigację', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto(url)
  await page.getByRole('combobox', { name: 'Wyprawa', exact: true }).selectOption('sluice-below')
  const report = page.getByRole('combobox', { name: 'Raport', exact: true })
  await expect(report.locator('option[value="' + historicPath + '"]')).toHaveCount(1)
  await report.selectOption(historicPath)
  const source = JSON.parse(await readFile('reports/' + historicPath, 'utf8'))
  await expect(page.getByText('Kryteria balansu · ' + source.status)).toBeVisible()
  await expect(page.getByText(source.holdout.outcomes.win + ' / ' + source.holdout.simulations + ' ukończonych')).toBeVisible()
  for (const section of ['Walka', 'Karty i talie', 'Ekonomia', 'Eksploracja', 'Jakość botów', 'Przegląd']) {
    await page.getByRole('button', { name: section, exact: true }).click()
    await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Odśwież' }).click()
  await expect(report).toHaveValue(historicPath)
  await expect(page.getByText('Kryteria balansu · ' + source.status)).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('pokazuje brak raportów, ładowanie oraz błędy odczytu i formatu', async ({ page }) => {
  let phase = 'empty'
  await page.route('**/api/reports?*', async route => {
    if (phase === 'slow') await new Promise(resolve => setTimeout(resolve, 350))
    const path = new URL(route.request().url()).searchParams.get('path')
    if (!path) {
      return route.fulfill({ json: phase === 'empty' ? [] : [{ path: 'summary.json', problem: 'Raport jest uszkodzony.' }] })
    }
    return route.fulfill({ status: phase === 'slow' ? 422 : 500,
      json: { problem: phase === 'slow' ? 'Niezgodny format.' : 'Błąd odczytu pliku raportu.' } })
  })
  await page.goto(url)
  await expect(page.getByText('Brak raportów.', { exact: false })).toBeVisible()
  phase = 'slow'
  await page.getByRole('button', { name: 'Odśwież' }).click()
  await expect(page.getByRole('status')).toContainText('Ładowanie raportów')
  await expect(page.getByRole('alert')).toHaveText('Niezgodny format.')
  phase = 'error'
  await page.getByRole('button', { name: 'Odśwież' }).click()
  await expect(page.getByRole('alert')).toHaveText('Błąd odczytu pliku raportu.')
})

test('sprawdza serie 3C, rzeczywiste wykresy i trzy szerokości', async ({ page }, testInfo) => {
  test.skip(!process.env.BALANCE_LAB_VISUAL_CHECK, 'Weryfikacja korzysta z lokalnego raportu 3C.')
  const source = JSON.parse(await readFile('reports/' + reportPath, 'utf8'))
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(url)
  await page.getByRole('combobox', { name: 'Wyprawa', exact: true }).selectOption('sluice-below')
  await page.getByRole('combobox', { name: 'Raport', exact: true }).selectOption(reportPath)
  await expect(page.getByText(source.production.competent.counts.wins + ' / ' + source.production.competent.counts.completed + ' ukończonych').last()).toBeVisible()
  const chart = page.getByRole('list', { name: 'Końcowe zdrowie' })
  await expect(chart).toBeVisible()
  const bins = await chart.getByRole('listitem').evaluateAll(elements => elements.map(element =>
    Number(element.getAttribute('aria-label')?.match(/ — (\d+) wypraw/)?.[1])))
  expect(bins.reduce((sum, count) => sum + count, 0)).toBe(source.production.competent.counts.completed)
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(await page.locator('.bin-label').evaluateAll(elements => elements.every(element =>
      element.scrollWidth <= element.clientWidth))).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('balance-lab-' + width + '.png'), fullPage: true })
  }
  await page.getByRole('combobox', { name: 'Seria', exact: true }).selectOption('synthetic/branching')
  await expect(page.getByText('Scenariusz syntetyczny', { exact: true })).toBeVisible()
  await expect(chart).toBeVisible()
  await page.getByRole('button', { name: 'Jakość botów' }).click()
  await expect(page.getByRole('heading', { name: 'Diagnostyka walki' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Raport', exact: true }).selectOption('quality-3c/prepare-default/balance-report.json')
  await expect(page.getByText('Kryteria balansu · FAIL')).toBeVisible()
  await expect(page.getByText('Brak zgłoszonych anomalii')).toBeVisible()
  expect(errors).toEqual([])
})
