import { expect, test, type Page, type TestInfo } from '@playwright/test'
import sluiceDefinition from '../adventures/sluice-below.json' with { type: 'json' }
import sluice5DDefinition from '../adventures/legacy/sluice-below-v6.json' with { type: 'json' }
import sluice5CDefinition from '../adventures/legacy/sluice-below-v5.json' with { type: 'json' }
import sluice5BDefinition from '../adventures/legacy/sluice-below-v4.json' with { type: 'json' }
import oldSluiceDefinition from '../adventures/legacy/sluice-below-v1.json' with { type: 'json' }
import blackPineDefinition from '../adventures/black-pine-bells.json' with { type: 'json' }
import { act, createGame, observe } from '../src/engine/game'
import { replayCommands } from '../src/engine/replay'
import type { Adventure, Game } from '../src/engine/types'
import { buildLayout } from '../src/generator/layout'
import { routesFrom } from '../src/generator/paths'
import { run } from '../src/simulation/run'
import type { Scenario, TraceEntry } from '../src/simulation/types'

const seeds = { map: 45, combat: 17 }
const sluiceAdventure = sluiceDefinition as unknown as Adventure
const sluice5D = sluice5DDefinition as unknown as Adventure
const sluice5C = sluice5CDefinition as unknown as Adventure
const sluice5B = sluice5BDefinition as unknown as Adventure
const blackPine = blackPineDefinition as unknown as Adventure

async function fixedSeeds(page: Page, chosen = seeds) {
  await page.addInitScript(seeds => {
    const original = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = array => {
      if (array instanceof Uint32Array && array.length === 2) {
        array.set([seeds.map, seeds.combat])
        return array
      }
      return original(array)
    }
  }, chosen)
}

async function replay(page: Page, adventure: Adventure, scenario: Scenario, info: TestInfo) {
  const trace: TraceEntry[] = []
  const result = run(adventure, scenario, entry => trace.push(entry), undefined, undefined, {
    expeditionChoice({ view }) {
      if (adventure !== sluice5B || view.reward?.kind !== 'upgrade') return
      const copy = view.reward.copies.find(copy => copy.card.id === 'return')
      const requested = copy?.upgrades.length ? 'reinforced' : 'filter'
      if (copy?.options.some(option => option.id === requested)) {
        return { type: 'upgradeCard', key: copy.key, upgrade: requested }
      }
    },
  })
  expect(result.outcome).toBe('win')
  let reloaded = false
  let firstUpgrade = true
  let firstSacrifice = true
  let highestUpgradePlayed = 0
  const seenFinalists = new Set<string>()
  let game = createGame(adventure, { map: scenario.map, combat: scenario.combat })
  for (const { action } of trace) {
    const view = observe(adventure, game)
    if (view.combat && view.objective?.status === 'active') {
      const goal = page.getByRole('region', { name: 'Cel poboczny' })
      await expect(goal).toContainText(view.objective.goal.name)
      await expect(goal).toContainText(`Pozostałe tury: ${view.objective.remaining}`)
      await expect(goal).toContainText(view.objective.goal.failure)
      if (view.room.kind === 'boss' && adventure.rules.finaleRewards === false) {
        await expect(goal).not.toContainText('złota')
      }
    }
    switch (action.type) {
      case 'start': {
        const starter = adventure.starters.find(starter => starter.id === action.starter)!
        await page.getByRole('button', { name: `${starter.name} ${starter.description}` }).click()
        break
      }
      case 'move': {
        const tile = page.locator(`[data-room="${action.room}"]`)
        await tile.click()
        if (view.finale?.id === action.room) {
          const briefing = page.getByRole('dialog', { name: 'Finał wyprawy' })
          await expect(briefing).toContainText(view.finale.enemies[0])
          await expect(briefing).toContainText('Po zwycięstwie wyprawa się zakończy.')
          await briefing.getByRole('button', { name: 'Wróć na mapę' }).click()
          await expect(page.getByRole('region', { name: 'Plansza walki' })).toHaveCount(0)
          await tile.click()
          await briefing.getByRole('button', { name: 'Wejdź do finału' }).click()
        }
        break
      }
      case 'target':
        await page.locator(`[data-foe="${action.key}"]`).getByRole('button', { name: /^Cel:/ }).click({ position: { x: 12, y: 12 } })
        break
      case 'focus':
        await page.getByRole('button', { name: /^Skupienie ·/ }).click()
        break
      case 'acceptQuest':
        if (adventure === blackPine && view.expedition?.npc?.quest?.id === 'signal') {
          const map = page.getByRole('region', { name: 'Plansza wyprawy' })
          await expect(map.getByRole('button', { name: 'Pusty grób', exact: true })
            .locator('[data-mission-kind=main] .lucide-flag')).toBeVisible()
          await expect(map.getByRole('button', { name: 'Dym nad polaną', exact: true })
            .locator('[data-mission-kind=side] .lucide-clock-3')).toBeVisible()
        }
        await page.getByRole('button', { name: 'Porozmawiaj' }).click()
        await page.getByRole('button', { name: 'Przyjmij misję' }).click()
        break
      case 'npcHeal':
        await page.getByRole('button', { name: 'Porozmawiaj' }).click()
        await page.getByRole('button', { name: /^Przyjmij pomoc/ }).click()
        break
      case 'openChest':
        await page.getByRole('button', { name: 'Otwórz skrzynię' }).click()
        break
      case 'equip':
        await page.getByRole('button', { name: view.expedition?.price === undefined ? 'Załóż' : 'Kup i załóż', exact: true }).click()
        break
      case 'play': {
        const index = view.combat!.hand.findIndex(card => card.key === action.key)
        const card = view.combat!.hand[index]
        const control = page.getByLabel('Karty na ręce').locator('button[data-card]').nth(index)
        for (const effect of card.control) if (effect.chance) {
          await expect(control).toContainText(`${effect.chance}%`)
        }
        if (card.upgrades.length) {
          highestUpgradePlayed = Math.max(highestUpgradePlayed, card.upgrades.length)
          await expect(control).toContainText('+' + card.upgrades.length)
          if (card.damage !== undefined) await expect(control).toContainText(`−${card.damage} PŻ wrogów`)
        }
        await control.click()
        break
      }
      case 'sacrifice': {
        const card = view.combat!.hand.find(card => card.key === action.key)!
        const control = page.getByRole('button', { name: `Poświęć: ${card.name}`, exact: true })
        const confirmation = page.getByRole('dialog', { name: 'Poświęcenie karty' })
        await control.click()
        await expect(confirmation).toContainText('zniknie z talii do końca wyprawy')
        if (firstSacrifice) {
          firstSacrifice = false
          await confirmation.getByRole('button', { name: 'Anuluj' }).click()
          await expect(control).toBeVisible()
          await control.click()
        }
        await confirmation.getByRole('button', { name: 'Zatwierdź poświęcenie' }).click()
        await page.reload()
        await page.getByRole('button', { name: 'Talia', exact: true }).click()
        const deck = page.getByRole('dialog', { name: 'Talia' })
        await expect(deck.locator(`[data-card="${card.id}"]`)).toHaveCount(game.deck.filter(id => id === card.id).length - 1)
        await page.keyboard.press('Escape')
        break
      }
      case 'endTurn':
        await page.getByRole('button', { name: 'Zakończ turę' }).click()
        break
      case 'skipReward':
        await page.getByRole('button', { name: /^(Dalej(?: bez karty)?|Zachowaj obecne|Anuluj zakup|Pomiń ulepszenie)$/ }).click()
        break
      case 'upgradeCard': {
        const offer = view.reward!.kind === 'upgrade' ? view.reward : undefined
        const copy = offer!.copies.find(copy => copy.key === action.key)!
        const upgrade = copy.options.find(choice => choice.id === action.upgrade)!
        const stage = page.getByRole('region', { name: 'Plansza wyprawy' })
        const select = stage.locator(`[data-copy="${copy.key}"]`).getByRole('button')
        await select.click()
        const checkReload = firstUpgrade
        if (checkReload) {
          firstUpgrade = false
          await expect(stage.getByRole('button', { name: 'Zatwierdź ulepszenie' })).toBeDisabled()
          await stage.getByRole('button', { name: 'Wybierz inną kartę' }).click()
          await page.reload()
          await select.click()
          for (const option of copy.options) await expect(stage.getByRole('button', { name: option.name, exact: true })).toBeVisible()
          await expect(stage).toContainText(`masz ${view.gold}`)
        }
        await stage.getByRole('button', { name: upgrade.name, exact: true }).click()
        await expect(stage.getByText('Po ulepszeniu', { exact: true })).toBeVisible()
        await expect(stage).toContainText(copy.card.name + ' +' + (copy.upgrades.length + 1))
        if (checkReload) await stage.screenshot({ path: info.outputPath('porownanie-ulepszenia.png') })
        await stage.getByRole('button', { name: 'Zatwierdź ulepszenie' }).click()
        if (checkReload) {
          await page.reload()
          await page.getByRole('button', { name: 'Talia', exact: true }).click()
          const deck = page.getByRole('dialog', { name: 'Talia' })
          await expect(deck).toContainText(copy.card.name + ' +' + (copy.upgrades.length + 1))
          await page.keyboard.press('Escape')
        }
        break
      }
      case 'takeCard':
        await page.locator(`button[data-card="${action.card}"]`).click()
        if (action.replace === undefined) {
          await page.getByRole('button', { name: view.expedition?.price === undefined ? 'Dodaj do talii' : 'Kup kartę' }).click()
        } else {
          await page.getByRole('heading', { name: 'Wybierz kartę do wymiany' }).locator('..').getByRole('button').nth(action.replace).click()
        }
        break
      case 'removeCard': {
        await page.getByRole('button', { name: /^Wybierz kartę do usunięcia za/ }).click()
        const removal = page.getByRole('region', { name: 'Opcjonalne usunięcie karty' })
        await removal.locator('button[data-card]').nth(action.index).click()
        await removal.getByRole('button', { name: /^Usuń kartę za/ }).click()
        break
      }
      case 'visitShop': {
        const offer = view.expedition!.merchant!.offers.find(offer => offer.id === action.offer)!
        await page.getByRole('button', { name: 'Handlarz', exact: true }).click()
        const shop = page.getByRole('dialog', { name: 'Handlarz' })
        await shop.getByRole('button', { name: new RegExp(`^${offer.name}`) }).click()
        if (offer.kind === 'heal') await page.keyboard.press('Escape')
        else if (offer.kind === 'remove') {
          await shop.locator('button[data-card]').nth(action.remove!).click()
          await shop.getByRole('button', { name: /^Usuń kartę za/ }).click()
          await page.keyboard.press('Escape')
        }
        break
      }
      case 'trap': {
        const option = view.expedition!.trap.find(option => option.id === action.choice)!
        await page.getByRole('button', { name: 'Rozwiąż pułapkę', exact: true }).click()
        const dialog = page.getByRole('dialog')
        await dialog.getByText(option.label, { exact: true }).click()
        if (view.room.preview) {
          await expect(dialog.getByRole('status')).not.toBeEmpty()
          await dialog.getByRole('button', { name: 'Wróć na mapę' }).click()
        }
        break
      }
      case 'event': {
        const option = view.expedition!.event.find(option => option.id === action.choice)!
        await page.getByRole('button', { name: 'Zbadaj wydarzenie' }).click()
        const event = page.getByRole('dialog')
        if (adventure === sluice5B && view.room.chapter === 'logbook') {
          await expect(event.getByRole('button', { name: /^Sprawdź szkic obejścia/ }))
            .toContainText('Działa w kolejnych 3 nieodwiedzonych komnatach')
        }
        if (option.energy) await expect(event.getByText(option.label, { exact: true }).locator('..')).toContainText('energii na turę')
        if (action.card === undefined) await event.getByText(option.label, { exact: true }).click()
        else await event.getByRole('button', { name: `${option.uses.find(copy => copy.key === action.card)!.name} · kopia ${action.card + 1}` }).click()
        if (view.room.preview) {
          await expect(event.getByRole('status')).not.toBeEmpty()
          await event.getByRole('button', { name: 'Wróć na mapę' }).click()
        }
        if (option.energy) {
          await page.reload()
          await expect(page.getByText('Energia na turę', { exact: true }).locator('..')).toContainText(
            String(view.battleRules.energy + option.energy))
        }
        break
      }
      case 'rest':
        await page.getByRole('button', { name: /Odpocznij/ }).click()
        break
      default:
        throw new Error(`Brak obsługi akcji w scenariuszu: ${JSON.stringify(action)}`)
    }
    game = act(adventure, game, action)
    if (game.phase === 'victory' && adventure.rules.finaleRewards === false) {
      expect(game.gold).toBe(view.gold)
      expect(game.reward).toBeNull()
      await expect(page.getByRole('region', { name: 'Plansza wyprawy' })).toContainText(`${view.gold} złota`)
    }
    if (view.objective?.status === 'active') {
      const objective = observe(adventure, game, false).objective
      if (objective && objective.status !== 'active') {
        const goal = page.getByRole('region', { name: 'Cel poboczny' })
        await expect(goal.getByRole('status')).toContainText(objective.status === 'success' ? 'Sukces' : 'Porażka')
      }
    }
    if (game.combat && !reloaded) {
      await page.reload()
      await expect(page.getByRole('heading', { name: adventure.title })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Plansza walki' })).toBeVisible()
      reloaded = true
    }
    if (game.combat && game.rooms.some(room => room.id === game.roomId && room.kind === 'boss')) {
      await expect(page.getByRole('heading', { name: 'Walka finałowa' })).toBeVisible()
      for (const { enemy, hp } of game.combat.foes) if (hp > 0 && !seenFinalists.has(enemy.id)) {
        await expect(page.getByRole('heading', { name: enemy.name }).first()).toBeVisible()
        await expect.poll(() => page.locator(`img[src="${enemy.art}"]`).last()
          .evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
        seenFinalists.add(enemy.id)
      }
    }
  }
  expect(reloaded).toBe(true)
  if (adventure === sluice5B) {
    expect(firstUpgrade).toBe(false)
    expect(highestUpgradePlayed).toBe(3)
  }
  if ([sluice5C, sluice5D].includes(adventure)) {
    expect(result.progression?.baseEnergy).toBe(4)
    expect(firstSacrifice).toBe(false)
    expect(firstUpgrade).toBe(false)
    expect(result.loot.card).toBeGreaterThan(0)
  }
  await expect(page.getByRole('heading', { name: 'Wyprawa ukończona' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Punkty życia' })).toHaveAttribute('aria-valuenow', `${result.hp}`)
  return { result, seenFinalists }
}

test('prowadzi od pierwszego rozdziału przez ulepszenie karty do zakończenia wybranego obiegu', async ({ page }, info) => {
  const scenario = { map: 1280785754, combat: 2784433632, bot: 17, strategy: 'balanced',
    combatPolicy: 'planner', expeditionPolicy: 'competent' } as const
  await saveInBrowser(page, createGame(sluice5B, scenario))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: sluiceAdventure.title })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Wprowadzenie' })).toContainText('zatrzymaj Regulator Nurtu')
  await expect(page.getByLabel('Plansza komnat')).toHaveCSS('background-image', /sluice-below\/chart\.jpg/)
  const portrait = page.getByRole('img', { name: 'Portret bohatera' })
  await expect.poll(() => portrait.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await replay(page, sluice5B, scenario, info)
  await expect(page.getByText(/Z piwnic ludzi wyprowadzano po drabinach/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Plansza wyprawy' })).toContainText('14/22 komnat')
})

test('rozgrywa 5C od dwóch energii do finału z nagrodami i poświęceniem', async ({ page }, info) => {
  const scenario = { map: 832003, combat: 2377819730, bot: 1577372085, strategy: 'balanced' } as const
  await saveInBrowser(page, createGame(sluice5C, scenario))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.getByText('Energia na turę', { exact: true }).locator('..')).toContainText('2')
  await replay(page, sluice5C, scenario, info)
})

test('rozgrywa 5D i pokazuje zamiary, szanse zakłóceń oraz wyniki celu', async ({ page }, info) => {
  const scenario = { map: 835002, combat: 2377820651, bot: 2116652875, strategy: 'balanced' } as const
  await saveInBrowser(page, createGame(sluice5D, scenario))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await replay(page, sluice5D, scenario, info)
})

test('rozgrywa 5E od mapy po epilog', async ({ page }, info) => {
  test.setTimeout(240_000)
  const scenario = { map: 845000, combat: 2377838745, bot: 2685914231, strategy: 'explore', combatPolicy: 'planner' } as const
  await fixedSeeds(page, scenario)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.getByText('Zalanie · 0')).toBeVisible()
  await replay(page, sluiceAdventure, scenario, info)
  await expect(page.getByText(/Regulator milknie/)).toBeVisible()
})

test('rozgrywa Dzwony Czarnego Boru od wyboru wyprawy po epilog', async ({ page }, info) => {
  test.setTimeout(150_000)
  const scenario = { map: 854002, combat: 2377847715, bot: 1875623279, strategy: 'balanced' } as const
  await fixedSeeds(page, scenario)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: sluiceAdventure.title })).toBeVisible()
  await page.getByRole('button', { name: 'Menu gry', exact: true }).click()
  const menu = page.getByRole('dialog')
  await expect(menu.getByRole('button', { name: `Nowa wyprawa ${sluiceAdventure.title}` })).toBeVisible()
  await menu.getByRole('button', { name: `Nowa wyprawa ${blackPine.title}` }).click()
  await menu.getByRole('button', { name: 'Rozpocznij', exact: true }).click()
  await expect(page.getByRole('heading', { name: blackPine.title })).toBeVisible()
  await expect(page.getByLabel('Plansza komnat')).toHaveCSS('background-image', /black-pine-bells\/pines\.jpg/)
  await expect(page.getByText('Energia na turę', { exact: true }).locator('..')).toContainText('2')
  const { result, seenFinalists } = await replay(page, blackPine, scenario, info)
  expect(result.progression?.baseEnergy).toBe(4)
  expect(result.quests.signal.status).toBe('complete')
  expect(result.quests.lamps.status).toBe('complete')
  expect(seenFinalists).toEqual(new Set(['abbot', 'choir', 'acolyte']))
  await expect(page.getByText(/Z dzwonów zostały nieme odłamki/)).toBeVisible()
  await expect(page.getByText(/W dolinie nikt już nie usłyszał swojego imienia/)).toBeVisible()
})

test('odróżnia znaczniki misji na mapie i pokazuje ich stan po najechaniu', async ({ page }, info) => {
  const started = act(sluiceAdventure, createGame(sluiceAdventure, seeds), { type: 'start', starter: 'mechanic' })
  const npc = started.rooms.find(room => room.npc?.quest === 'beacon')!
  await saveInBrowser(page, { ...started, roomId: npc.id, visited: [...started.visited, npc.id] })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')

  const map = page.getByRole('region', { name: 'Plansza wyprawy' })
  for (const label of ['Misja główna', 'Misja poboczna', 'Misja czasowa']) {
    await expect(map.getByText(label, { exact: true })).toBeVisible()
  }
  const main = map.getByRole('button', { name: 'Nocny meldunek', exact: true })
  const side = map.getByRole('button', { name: 'Lampa w oknie', exact: true })
  await expect(main.locator('[data-mission-kind=main]')).toBeVisible()
  await expect(side.locator('[data-mission-kind=side] .lucide-clock-3')).toBeVisible()
  await main.hover()
  await expect(page.getByRole('tooltip')).toHaveText('Nocny meldunek · Misja główna · W toku')
  await side.hover()
  await expect(page.getByRole('tooltip')).toHaveText('Lampa w oknie · Misja poboczna czasowa · Do przyjęcia')
  await page.screenshot({ path: info.outputPath('znaczniki-misji.png') })
  await page.getByRole('button', { name: 'Porozmawiaj' }).click()
  await page.getByRole('button', { name: 'Przyjmij misję' }).click()
  await page.keyboard.press('Escape')
  await side.first().hover()
  await expect(page.getByRole('tooltip')).toHaveText('Lampa w oknie · Misja poboczna czasowa · W toku')
})

test('pokazuje skutek poświęcenia akumulatora, a zwykłe zagranie dodaje energię', async ({ page }) => {
  const started = act(sluiceAdventure, createGame(sluiceAdventure, seeds), { type: 'start', starter: 'mechanic' })
  const logbook = started.rooms.find(room => room.chapter === 'logbook')!
  const supply = act(sluiceAdventure, { ...started, roomId: logbook.id }, { type: 'event', choice: 'supply' })
  const room = started.rooms.find(room => room.kind === 'battle' && !room.chapter)!
  const fight = act(sluiceAdventure, { ...supply, roomId: room.links[0] }, { type: 'move', room: room.id })
  const combat = fight.combat!
  const drawn = combat.draw.filter(card => card.cardId === 'surge')
  await saveInBrowser(page, { ...fight, combat: { ...combat,
    hand: [...combat.hand, ...drawn], draw: combat.draw.filter(card => card.cardId !== 'surge') } })
  await page.goto('/')

  const stage = page.getByRole('region', { name: 'Plansza walki' })
  const play = stage.locator('button[data-card=surge]')
  await expect(play).toContainText('+1 energii')
  await stage.getByRole('button', { name: 'Poświęć: Rozładuj akumulator' }).click()
  const dialog = page.getByRole('dialog', { name: 'Poświęcenie karty' })
  await expect(dialog).toContainText('Poświęcenie zastępuje zwykłe działanie karty (+1 energii)')
  await expect(dialog.getByRole('listitem')).toHaveText(['Usuń Truciznę, Osłabienie i Podatność', 'Odzyskaj do 9 PŻ', '12 obrony'])
  await dialog.getByRole('button', { name: 'Anuluj' }).click()
  await expect(stage.getByRole('button', { name: '2 energii', exact: true })).toBeVisible()
  await play.click()
  await expect(stage.getByRole('button', { name: '3 energii', exact: true })).toBeVisible()
  await expect(play).toHaveCount(0)
})

test('pokazuje poziom, niszczenie osłony i przewidywane obrażenia podczas rzeczywistej walki', async ({ page }, info) => {
  const started = act(sluice5B, createGame(sluice5B, seeds), { type: 'start', starter: 'mechanic' })
  const room = started.rooms.find(tile => tile.enemies?.includes('seal'))!
  const adjacent = room.links[0]
  await saveInBrowser(page, { ...started, roomId: adjacent,
    visited: [...new Set([...started.visited, adjacent])], resolved: [...new Set([...started.resolved, adjacent])] })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await page.locator(`[data-room="${room.id}"]`).click()
  const arena = page.getByRole('region', { name: 'Plansza walki' })
  await expect(arena).toContainText('Poziom 4')
  await expect(arena).toContainText('Obrona 12')
  await page.getByRole('button', { name: 'Zakończ turę' }).click()
  await expect(arena).toContainText('12 obrony')
  const joint = arena.locator('button[data-card="joint"]')
  await expect(joint).toContainText('−5 PŻ wrogów')
  await expect(joint).toContainText('−4 obrony wroga')
  await arena.screenshot({ path: info.outputPath('podglad-przebicia-1440.png') })
  await joint.click()
  await expect(arena).toContainText('25/30 PŻ')
  await expect(arena).toContainText('8 obrony')
  await page.reload()
  await expect(arena).toContainText('25/30 PŻ')
  await expect(arena).toContainText('8 obrony')
})

test('na podanych seedach dodaje Pęknięty manometr bez wymiany i wznawia decyzję o usunięciu', async ({ page }) => {
  const legacy = oldSluiceDefinition as unknown as Adventure
  const scenario = { map: 906341308, combat: 3149119469, bot: 2996416046, strategy: 'defense' } as const
  let saved = createGame(legacy, scenario)
  run(legacy, scenario, ({ action }) => {
    if (saved.reward?.kind === 'cards' && saved.reward.offers.includes('gauge') && saved.deck.length === 6) return
    saved = act(legacy, saved, action)
  })
  expect(saved).toMatchObject({ phase: 'reward', reward: { kind: 'cards', offers: expect.arrayContaining(['gauge']) } })
  expect(saved.deck).toHaveLength(6)
  expect(observe(legacy, saved).reward).toMatchObject({ offers: expect.arrayContaining([
    expect.objectContaining({ card: expect.objectContaining({ id: 'gauge' }), add: false }),
  ]) })
  await page.addInitScript(save => {
    if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', save)
  }, JSON.stringify({ state: { game: saved }, version: 2 }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const stage = page.getByRole('region', { name: 'Plansza wyprawy' })
  await expect(stage).toContainText('Kart w talii · 6 · bez limitu')
  await stage.getByRole('button', { name: /Pęknięty manometr/ }).click()
  await stage.getByRole('button', { name: 'Dodaj do talii' }).click()
  await page.reload()
  await expect(stage).toContainText('Kart w talii · 7 · bez limitu')
  await expect(stage.getByRole('status')).toContainText('Dodano do talii · Pęknięty manometr')
  const remove = stage.getByRole('button', { name: 'Wybierz kartę do usunięcia za 9 złota' })
  await remove.click()
  await stage.getByRole('button', { name: 'Anuluj usuwanie' }).click()
  await expect(stage).toContainText(`${saved.gold} złota w sakiewce`)
  await stage.getByRole('button', { name: 'Dalej', exact: true }).click()
  const deck = page.getByRole('dialog', { name: 'Talia' })
  await page.getByRole('button', { name: 'Talia', exact: true }).click()
  await expect(deck).toContainText('Kart w talii · 7 · bez limitu')
  await expect(deck.getByText('Pęknięty manometr')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('podpowiedzi i przygotowane Skupienie zachowują się podczas walki i po odświeżeniu', async ({ page }) => {
  const started = act(sluice5C, createGame(sluice5C, seeds), { type: 'start', starter: 'mechanic' })
  const room = started.rooms.find(room => room.enemies?.includes('seal'))!
  const fighting = act(sluice5C, { ...started, roomId: room.links[0], resolved: [...started.resolved, room.links[0]] },
    { type: 'move', room: room.id })
  const combat = fighting.combat!
  const support = sluice5C.enemies.find(enemy => enemy.id === 'clamp')!
  const warned = { ...fighting, combat: { ...combat, foes: [
    { ...combat.foes[0], intentIndex: 2 },
    { key: 1, enemy: support, hp: support.hp, block: 0, intentIndex: 1, secondPhase: false, summoned: false, effects: {} },
  ] } }
  await page.addInitScript(save => {
    if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', save)
  }, JSON.stringify({ state: { game: warned }, version: 2 }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: room.name })).toBeVisible()
  await expect(page.getByText('−2 do ataków · 1 t.')).toBeVisible()
  await expect(page.getByText(/Rośnie przy pierwszym wejściu do komnaty/)).toBeHidden()
  const threat = page.getByRole('button', { name: 'Zagrożenie', exact: true })
  await threat.hover()
  const thresholds = page.getByRole('tooltip').filter({ hasText: /Co 6 nowych komnat/ })
  await expect(thresholds).toBeInViewport({ ratio: 1 })
  await expect(thresholds).toContainText('Premia dla wrogów w zwykłych walkach wynosi')
  await expect(thresholds).toContainText('Co 12 nowych komnat')
  await page.keyboard.press('Escape')
  await expect(thresholds).toBeHidden()
  await threat.focus()
  await expect(thresholds).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(thresholds).toBeHidden()
  await page.getByRole('button', { name: /^Osłabienie/ }).hover()
  await expect(page.getByRole('tooltip').filter({ hasText: /Ataki celu zadają o 2 mniej obrażeń/ })).toBeInViewport({ ratio: 1 })

  const hand = page.getByLabel('Karty na ręce')
  await expect(hand.getByRole('button')).toHaveCount(5)
  await expect(hand.getByText(/^Teraz · −\d+ PŻ wrogów/).first()).toBeVisible()
  await page.keyboard.press('m')
  const help = page.getByRole('dialog', { name: 'Ściągawka' })
  await expect(help).toContainText('Teraz · −5 PŻ wrogów')
  await page.keyboard.press('m')
  await expect(help).toHaveCount(0)
  await page.getByRole('button', { name: 'Wybrany cel', exact: true }).hover()
  await expect(page.getByRole('tooltip').filter({ hasText: /Karty na pojedynczy cel trafią tego wroga/ })).toBeInViewport({ ratio: 1 })
  const otherFoe = page.getByRole('button', { name: /^Cel:/ }).nth(1)
  await otherFoe.click({ position: { x: 12, y: 12 } })
  await expect(otherFoe).toHaveAttribute('aria-pressed', 'true')

  const focus = page.getByRole('button', { name: /^Skupienie ·/ })
  await focus.hover()
  await expect(page.getByRole('tooltip').filter({ hasText: /Raz na walkę/ })).toBeInViewport({ ratio: 1 })
  await focus.click()
  await page.reload()
  await expect(focus).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Skupienie gotowe' })).toBeVisible()
  await page.getByRole('button', { name: 'Zakończ turę' }).click()
  await expect(page.getByText(/Skupienie powstrzymuje Osłabienie/)).toBeVisible()
  await expect(page.getByLabel('Aktywne efekty').getByText('Osłabienie')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test.describe('opisy na ekranie dotykowym', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('dotknięcie etykiety pokazuje progi zagrożenia', async ({ page }) => {
    await saveInBrowser(page, createGame(sluice5D, seeds))
    await page.goto('/')
    await page.getByRole('button', { name: 'Zagrożenie', exact: true }).tap()
    const tip = page.getByRole('tooltip')
    await expect(tip).toBeInViewport({ ratio: 1 })
    await expect(tip).toContainText('Co 6 nowych komnat')
    await page.getByRole('heading', { name: 'Aktualna komnata' }).tap()
    await expect(tip).toHaveCount(0)
    await page.getByRole('button', { name: 'Menu gry', exact: true }).tap()
    await page.getByRole('button', { name: /Ściągawka/ }).tap()
    await expect(page.getByRole('dialog', { name: 'Ściągawka' })).toBeVisible()
  })
})

test('u handlarza potwierdza jedno usunięcie z podglądem własnej talii', async ({ page }) => {
  const started = act(sluiceAdventure, createGame(sluiceAdventure, seeds), { type: 'start', starter: 'keeper' })
  const room = started.rooms.find(room => room.kind === 'battle')!
  const saved: Game = { ...started, roomId: room.id, visited: [...started.visited, room.id], resolved: [...started.resolved, room.id],
    gold: 30, hp: 27, wins: 2, world: { ...started.world!, merchant: { roomId: room.id, bought: [] } } }
  await saveInBrowser(page, saved)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: room.name })).toBeVisible()
  await page.getByRole('button', { name: 'Handlarz', exact: true }).click()
  const shop = page.getByRole('dialog', { name: 'Handlarz' })
  const equipment = await page.locator('aside[aria-label="Bohater"]').boundingBox()
  expect((await shop.boundingBox())!.x).toBeGreaterThan(equipment!.x + equipment!.width)
  await shop.getByRole('button', { name: /^Twoja talia/ }).click()
  await expect(shop.getByLabel('Twoja talia')).toContainText('Ścianka grodzi')
  await shop.getByRole('button', { name: /^Twoja talia/ }).click()
  await expect(shop.getByText('Założone · Pusty slot').first()).toBeVisible()
  await expect(shop.getByText('Zakotwicz hak', { exact: true }).first()).toBeVisible()
  await shop.getByRole('button', { name: /^Usuń kartę/ }).click()
  await expect(shop.locator('button[data-card]')).toHaveCount(started.deck.length)
  await expect(shop.locator('button[data-card="brass"]')).toContainText('4 kontry')
  await shop.locator('button[data-card="brass"]').click()
  await shop.getByRole('button', { name: 'Usuń kartę za 13 złota' }).click()
  await expect(shop.getByText('17 złota')).toBeVisible()
  await expect(shop.getByRole('button', { name: /^Usuń kartę/ })).toHaveCount(0)
})

test('przybliżanie, przeciąganie, przewijanie i przegląd odkrytej planszy', async ({ page }) => {
  await fixedSeeds(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Przybliż' }).click()
  await expect(page.getByText('115%', { exact: true })).toBeVisible()
  const current = page.locator('[data-room="entry"]')
  const before = (await current.boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(before.x + before.width / 2 + 55, before.y + before.height / 2 + 26, { steps: 6 })
  await page.mouse.up()
  expect((await current.boundingBox())!.x - before.x).toBeCloseTo(55, 0)
  const panned = (await current.boundingBox())!
  await page.mouse.wheel(35, 18)
  await expect.poll(async () => Math.round((await current.boundingBox())!.x - panned.x)).toBe(-35)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -30)
  await page.keyboard.up('Control')
  await expect(page.getByText('165%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Pokaż odkrytą mapę' }).click()
  await expect(page.getByRole('button', { name: 'Pokaż odkrytą mapę' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('100%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Wyśrodkuj na bohaterze' }).click()
  const centered = (await current.boundingBox())!
  const board = (await page.getByLabel('Plansza komnat').boundingBox())!
  expect(centered.x + centered.width / 2).toBeCloseTo(board.x + board.width / 2, 0)
})

test('początek nowej wyprawy na ekranie telefonu', async ({ page }) => {
  await fixedSeeds(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: /^Mechanik/ }).click()
  const rooms = buildLayout(sluiceAdventure, seeds.map)
  const paths = routesFrom(rooms, 'entry')
  const battle = rooms.find(room => room.kind === 'battle' && room.links.includes('entry'))!
  for (const room of paths.get(battle.id)!.slice(1)) await page.locator(`[data-room="${room.id}"]`).click()
  await expect(page.getByLabel('Karty na ręce').getByRole('button')).toHaveCount(5)
  await expect(page.getByRole('button', { name: /^Cel:/ })).toHaveCount(battle.enemies?.length ?? 1)
  for (const foe of await page.getByRole('button', { name: /^Cel:/ }).all()) {
    await expect(foe).toBeInViewport()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('wydarzenie przyznaje modyfikator na odkrycia i nie pojawia się ponownie', async ({ page }) => {
  const started = act(sluice5B, createGame(sluice5B, { map: 1, combat: 17 }), { type: 'start', starter: 'mechanic' })
  const event = started.rooms.find(room => room.event?.some(choice => choice.modifier === 'frame'))!
  const route = routesFrom(started.rooms, 'entry').get(event.id)!
  const visited = route.map(room => room.id)
  await saveInBrowser(page, { ...started, roomId: event.id, visited, resolved: visited.slice(0, -1) })
  await page.goto('/')
  await page.getByRole('button', { name: 'Zbadaj wydarzenie' }).click()
  await page.getByRole('button', { name: /^Sprawdź szkic obejścia/ }).click()
  await expect(page.getByText('Obejście zaworu', { exact: true }).locator('..')).toContainText('Pozostałe nowe komnaty: 3')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Zbadaj wydarzenie' })).toHaveCount(0)
  const junction = route.at(-2)!
  await page.locator(`[data-room="${junction.id}"]`).click()
  await expect(page.getByText('Obejście zaworu', { exact: true }).locator('..')).toContainText('Pozostałe nowe komnaty: 3')
  await page.locator(`[data-room="${event.id}"]`).click()
  const chest = started.rooms.find(room => room.kind === 'chest' && event.links.includes(room.id))!
  await page.locator(`[data-room="${chest.id}"]`).click()
  await expect(page.getByText('Obejście zaworu', { exact: true }).locator('..')).toContainText('Pozostałe nowe komnaty: 2')
})


async function saveInBrowser(page: Page, game: Partial<Game>, version = 2) {
  const raw = JSON.stringify({ state: { game }, version })
  await page.addInitScript(value => {
    if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', value)
  }, raw)
  return raw
}

for (const [adventure, version, schema] of [['iron-keep', 8, 2], ['mycelial-hollow', 5, 2], ['iron-keep', 1, 1]] as const) {
  test(`zachowuje oryginalny zapis wycofanej wyprawy ${adventure} v${version}`, async ({ page }) => {
    const raw = await saveInBrowser(page, { adventure, version, hp: 7 }, schema)
    await page.goto('/')
    await expect(page.getByRole('status')).toContainText('Zapis poprzedniej wyprawy pozostał w przeglądarce')
    await page.getByRole('button', { name: 'Menu gry' }).click()
    await expect(page.getByRole('button', { name: /^Nowa wyprawa/ })).toHaveCount(2)
    await page.getByRole('button', { name: /^Nowa wyprawa Gdy stanęły pompy/ }).click()
    await page.getByRole('button', { name: 'Rozpocznij' }).click()
    await page.getByRole('button', { name: /^Mechanik/ }).click()
    await page.reload()
    await expect(page.getByRole('heading', { name: sluiceAdventure.title })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Wybierz talię startową' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('random-adventure-save'))).toBe(raw)
  })
}

test('rejestruje komendę gracza i pobiera odtwarzalny przebieg', async ({ page }) => {
  await fixedSeeds(page)
  await page.goto('/')
  const menu = page.getByRole('button', { name: 'Menu gry' })
  await menu.click()
  await page.getByRole('button', { name: 'Rejestruj przebieg do odświeżenia' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Mechanik/ }).click()
  await menu.click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Pobierz przebieg' }).click()
  const file = await (await download).createReadStream()
  const decoder = new TextDecoder()
  let json = ''
  for await (const chunk of file) json += decoder.decode(chunk, { stream: true })
  const replay = JSON.parse(json + decoder.decode())
  expect(replay.source).toEqual({ kind: 'player' })
  expect(await replayCommands(replay)).toMatchObject({ step: 1, game: { phase: 'map', starterId: 'mechanic' } })
})
