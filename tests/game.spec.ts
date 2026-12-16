import { expect, test, type Page } from '@playwright/test'
import currentDefinition from '../adventures/iron-keep.json' with { type: 'json' }
import fungalDefinition from '../adventures/mycelial-hollow.json' with { type: 'json' }
import sluiceDefinition from '../adventures/sluice-below.json' with { type: 'json' }
import oldSluiceDefinition from '../adventures/legacy/sluice-below-v1.json' with { type: 'json' }
import legacyDefinition from '../adventures/legacy/iron-keep-v1.json' with { type: 'json' }
import previousDefinition from '../adventures/legacy/iron-keep-v2.json' with { type: 'json' }
import rewardsDefinition from '../adventures/legacy/iron-keep-v3.json' with { type: 'json' }
import expeditionDefinition from '../adventures/legacy/iron-keep-v4.json' with { type: 'json' }
import oldFungalDefinition from '../adventures/legacy/mycelial-hollow-v2.json' with { type: 'json' }
import oldKeepDefinition from '../adventures/legacy/iron-keep-v6.json' with { type: 'json' }
import { act, createGame, observe } from '../src/engine/game'
import type { Adventure, Room } from '../src/engine/types'
import { buildLayout } from '../src/generator/layout'
import { routesFrom } from '../src/generator/paths'
import { run } from '../src/simulation/run'
import type { Scenario, TraceEntry } from '../src/simulation/types'

const seeds = { map: 45, combat: 17 }
const adventure = currentDefinition as unknown as Adventure
const fungalAdventure = fungalDefinition as unknown as Adventure
const sluiceAdventure = sluiceDefinition as unknown as Adventure
const rooms = buildLayout(adventure, seeds.map)
const entrance = rooms.find(room => room.kind === 'entrance')!

function findRoute(room: Room, previous?: string): Room[] {
  if (room.kind === 'boss') return [room]
  for (const id of room.links.filter(id => id !== previous)) {
    const path = findRoute(rooms.find(candidate => candidate.id === id)!, room.id)
    if (path.length) return [room, ...path]
  }
  return []
}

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

async function fight(page: Page, tryCard?: string) {
  const stage = page.getByRole('region', { name: 'Plansza walki' })
  for (let turn = 0; turn < 14 && await stage.isVisible(); turn++) {
    if (tryCard) {
      const chosen = stage.locator(`button[data-card="${tryCard}"]:enabled`)
      if (await chosen.first().isVisible()) {
        await chosen.first().click()
        tryCard = undefined
      }
    }
    for (let play = 0; play < 3; play++) {
      const attacks = stage.locator('button[data-effect="attack"]:enabled')
      if (!await attacks.first().isVisible()) break
      const heavy = attacks.filter({ hasText: /Rozłupanie|Szerokie cięcie/ })
      await (await heavy.first().isVisible() ? heavy.first() : attacks.first()).click()
    }
    const finish = stage.getByRole('button', { name: 'Zakończ turę' })
    if (await finish.isVisible()) {
      const useful = stage.locator('button[data-effect="heal"]:enabled, button[data-effect="block"]:enabled').first()
      if (await useful.isVisible()) await useful.click()
      await finish.click()
    }
  }
  await expect(stage).toHaveCount(0)
  expect(tryCard, 'Zdobyta karta została zagrana w kolejnej walce').toBeUndefined()
}

test('wyprawa z etapu 4 zachowuje misje, handel i finał według zapisanych zasad', async ({ page }) => {
  await fixedSeeds(page)
  const adventure = expeditionDefinition as unknown as Adventure
  const initial = createGame(adventure, seeds)
  await page.addInitScript(save => {
    if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', save)
  }, JSON.stringify({ state: { game: initial }, version: 2 }))
  await page.goto('/')
  const route = findRoute(entrance)
  await expect(page.getByRole('heading', { name: adventure.title })).toBeVisible()
  await expect(page.getByText(`1 / ${rooms.length} odkrytych`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nieodkryta komnata' })).toHaveCount(entrance.links.length)
  await expect(page.locator(`[data-room="${route[1].id}"]`)).toBeDisabled()
  await expect(page.locator(`[data-room="${route[2].id}"]`)).toHaveCount(0)
  await page.getByRole('button', { name: 'Zwiad Atak i leczenie' }).click()
  await page.getByRole('button', { name: 'Talia', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Cięcie')
  await page.keyboard.press('Escape')
  const questsDialog = page.getByRole('dialog', { name: 'Misje' })
  const journal = questsDialog.getByRole('region', { name: 'Przyjęte misje' })
  await page.getByRole('button', { name: 'Misje', exact: true }).click()
  await expect(journal).toContainText('Nie przyjęto jeszcze żadnej misji.')
  await page.keyboard.press('Escape')

  let fights = 0
  let acquired: string | undefined
  for (const [index, room] of route.slice(1).entries()) {
    const tile = page.locator(`[data-room="${room.id}"]`)
    if (room.kind === 'boss') {
      const current = route[index]
      const npc = rooms.find(room => room.npc?.quest === 'seal')!
      const site = rooms.find(room => room.site === 'ash-seal')!
      await page.locator(`[data-room="${npc.id}"]`).click()
      await page.getByRole('button', { name: 'Porozmawiaj' }).click()
      await page.getByRole('button', { name: 'Przyjmij misję' }).click()
      await expect(page.getByText('0/1 · Pozostałe odkrycia: 4')).toBeVisible()
      await page.getByRole('button', { name: 'Misje', exact: true }).click()
      const seal = journal.getByText('Pieczęć popiołu', { exact: true }).locator('..')
      await expect(seal).toContainText('Odkrycie komnaty 0/1 · Pozostałe odkrycia: 4')
      await expect(seal).toContainText('Ślad na mapie')
      await page.keyboard.press('Escape')
      for (const step of routesFrom(rooms, npc.id).get(site.id)!.slice(1)) {
        await page.locator(`[data-room="${step.id}"]`).click()
      }
      await expect(page.getByText('Pieczęć popiołu', { exact: true }).locator('..')).toContainText('Ukończono')
      for (const step of routesFrom(rooms, site.id).get(current.id)!.slice(1)) {
        await page.locator(`[data-room="${step.id}"]`).click()
      }
    }
    await expect(tile).toBeInViewport()
    await tile.click()
    if (room.kind === 'boss') await page.getByRole('button', { name: 'Wejdź do finału' }).click()
    if (room.kind === 'npc') {
      await page.getByRole('button', { name: 'Porozmawiaj' }).click()
      await page.getByRole('button', { name: 'Przyjmij misję' }).click()
      await expect(page.getByText('0/2', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Misje', exact: true }).click()
      const permit = journal.getByText('Przepustka do twierdzy', { exact: true }).locator('..')
      await expect(permit).toContainText('Pokonaj dwie straże, aby otworzyć przejście do Naczelnika.')
      await expect(permit).toContainText('W toku · Wygrane walki 0/2')
      await expect(permit).toContainText('Nagroda 12 złota')
      await page.keyboard.press('Escape')
    }
    if (room.kind === 'trap') {
      await expect(page.locator(`[data-room="${route[index + 2].id}"]`)).toBeDisabled()
      await page.getByRole('button', { name: 'Rozwiąż pułapkę', exact: true }).click()
      await page.getByRole('button', { name: /Przejdź ostrożnie/ }).click()
      await expect(page.getByRole('button', { name: 'Handlarz', exact: true })).toHaveCount(0)
    }
    if (room.kind === 'chest') {
      await page.getByRole('button', { name: 'Otwórz skrzynię' }).click()
      await expect(page.getByRole('heading', { name: 'Znalezisko w skrzyni' })).toBeVisible()
      await expect(page.getByText('Pusty slot', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Załóż', exact: true }).click()
      const item = adventure.items!.find(item => item.id === room.loot!.item)!
      await expect(page.getByRole('complementary', { name: 'Bohater' })).toContainText(item.name)
      await page.locator(`[data-room="${route[index].id}"]`).click()
      await tile.click()
      await expect(page.getByText('Skrzynia opróżniona')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Otwórz skrzynię' })).toHaveCount(0)
    }
    if (room.kind === 'battle' || room.kind === 'boss') {
      const enemy = adventure.enemies.find(enemy => enemy.id === (room.enemy ?? room.enemies?.[0]))!
      await expect(page.getByRole('heading', { name: enemy.name })).toBeVisible()
      if (fights === 0) {
        await page.reload()
        await expect(page.getByRole('heading', { name: enemy.name })).toBeVisible()
        await expect(page.getByRole('progressbar', { name: 'Punkty życia' }).first()).toHaveAttribute('aria-valuemax', '46')
      }
      if (room.enemies?.length) {
        const second = page.getByRole('button', { name: /^Cel:/ }).nth(1)
        await second.click()
        await expect(second).toHaveAttribute('aria-pressed', 'true')
      }
      if (room.kind === 'boss') {
        const hp = enemy.hp - (adventure.expedition?.gate?.weakenedBy?.hp ?? 0)
        await expect(page.getByText(`${hp}/${hp} PŻ`)).toBeVisible()
      }
      await fight(page, fights === 1 ? acquired : undefined)
      if (room.kind === 'battle') {
        await expect(page.getByRole('heading', { name: 'Nagroda za walkę' })).toBeVisible()
        await expect(page.locator('button[data-card]')).toHaveCount(3)
        if (fights === 0) {
          await page.reload()
          const offers = page.locator('button[data-card]')
          const attack = offers.filter({ hasText: /obr\./ }).first()
          const chosen = await attack.isVisible() ? attack : offers.first()
          acquired = (await chosen.getAttribute('data-card'))!
          await chosen.click()
          await page.getByRole('button', { name: 'Dodaj do talii' }).click()
        } else if (fights === 1) {
          await page.locator('button[data-card]').first().click()
          await expect(page.getByRole('heading', { name: 'Wybierz kartę do wymiany' })).toBeVisible()
          await page.getByRole('button', { name: 'Wymień: Opatrunek' }).click()
        } else await page.getByRole('button', { name: 'Dalej bez karty' }).click()
        await expect(page.getByText('Pokonano strażnika')).toBeVisible()
        if (fights === 1) {
          await expect(page.getByText('Finał zamknięty')).toHaveCount(0)
          await page.getByRole('button', { name: 'Misje', exact: true }).click()
          const permit = journal.getByText('Przepustka do twierdzy', { exact: true }).locator('..')
          await expect(permit).toContainText('Ukończono')
          await expect(permit).toContainText('Zdobyto 12 złota')
          await page.keyboard.press('Escape')
          await page.getByRole('button', { name: 'Handlarz', exact: true }).click()
          const shop = page.getByRole('dialog', { name: 'Handlarz' })
          await shop.getByRole('button', { name: /^Leczenie/ }).click()
          await expect(shop.getByRole('button', { name: /^Leczenie/ })).toHaveCount(0)
          await shop.getByRole('button', { name: /^Tarcza z nitami/ }).click()
          await page.getByRole('button', { name: 'Kup i załóż' }).click()
          const equipped = page.getByRole('complementary', { name: 'Bohater' }).getByRole('button', { name: 'Tarcza z nitami' })
          await equipped.hover()
          await expect(page.getByRole('tooltip')).toContainText('+2 obrony')
        }
      }
      fights++
    }
    if (room.kind === 'rest') {
      await page.getByRole('button', { name: /Odpocznij/ }).click()
      await expect(page.getByText('Odpoczynek wykorzystany')).toBeVisible()
      await page.getByRole('button', { name: 'Pokaż odkrytą mapę' }).click()
      const board = (await page.getByLabel('Plansza komnat').boundingBox())!
      const discovered = await page.locator('[data-room]').all()
      expect(discovered.length).toBeGreaterThan(6)
      for (const tile of discovered) {
        const bounds = (await tile.boundingBox())!
        expect(bounds.x).toBeGreaterThan(board.x)
        expect(bounds.y).toBeGreaterThan(board.y)
        expect(bounds.x + bounds.width).toBeLessThan(board.x + board.width)
        expect(bounds.y + bounds.height).toBeLessThan(board.y + board.height)
      }
      await page.getByRole('button', { name: 'Wyśrodkuj na bohaterze' }).click()
    }
  }
  await expect(page.getByRole('heading', { name: 'Wyprawa ukończona' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Wyprawa ukończona' })).toBeVisible()
  await page.getByRole('button', { name: 'Nowa wyprawa' }).click()
  await expect(page.getByRole('heading', { name: 'Wybierz talię startową' })).toBeVisible()
})

async function replay(page: Page, adventure: Adventure, scenario: Scenario, reloadDuringCombat = false) {
  const trace: TraceEntry[] = []
  const result = run(adventure, scenario, entry => trace.push(entry))
  expect(result.outcome).toBe('win')
  let reloaded = false
  let game = createGame(adventure, { map: scenario.map, combat: scenario.combat })
  for (const { action } of trace) {
    const view = observe(adventure, game)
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
        await page.locator(`[data-foe="${action.key}"]`).getByRole('button', { name: /^Cel:/ }).click()
        break
      case 'focus':
        await page.getByRole('button', { name: /^Skupienie ·/ }).click()
        break
      case 'acceptQuest':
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
        await page.getByLabel('Karty na ręce').getByRole('button').nth(index).click()
        break
      }
      case 'endTurn':
        await page.getByRole('button', { name: 'Zakończ turę' }).click()
        break
      case 'skipReward':
        await page.getByRole('button', { name: /^(Dalej(?: bez karty)?|Zachowaj obecne|Anuluj zakup)$/ }).click()
        break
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
        await shop.getByText(offer.name, { exact: true }).click()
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
        await page.getByRole('dialog').getByText(option.label, { exact: true }).click()
        break
      }
      case 'event': {
        const option = view.expedition!.event.find(option => option.id === action.choice)!
        await page.getByRole('button', { name: 'Zbadaj wydarzenie' }).click()
        const event = page.getByRole('dialog')
        if (view.room.chapter === 'logbook') {
          await expect(event.getByRole('button', { name: /^Sprawdź szkic obejścia/ }))
            .toContainText('Działa w kolejnych 3 nieodwiedzonych komnatach')
        }
        await event.getByText(option.label, { exact: true }).click()
        break
      }
      case 'rest':
        await page.getByRole('button', { name: /Odpocznij/ }).click()
        break
      default:
        throw new Error(`Brak obsługi akcji w scenariuszu: ${JSON.stringify(action)}`)
    }
    game = act(adventure, game, action)
    if (game.combat && reloadDuringCombat && !reloaded) {
      await page.reload()
      await expect(page.getByRole('heading', { name: adventure.title })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Plansza walki' })).toBeVisible()
      reloaded = true
    }
    if (game.combat && game.rooms.some(room => room.id === game.roomId && room.kind === 'boss')) {
      const enemy = game.combat.foes.find(foe => foe.hp > 0)!.enemy
      await expect(page.getByRole('heading', { name: 'Walka finałowa' })).toBeVisible()
      await expect(page.getByRole('heading', { name: enemy.name }).first()).toBeVisible()
      await expect(page.locator(`img[src="${enemy.art}"]`).last()).toBeVisible()
    }
  }
  if (reloadDuringCombat) expect(reloaded).toBe(true)
  await expect(page.getByRole('heading', { name: 'Wyprawa ukończona' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Punkty życia' })).toHaveAttribute('aria-valuenow', `${result.hp}`)
}

test('odtwarza zwycięską symulację Żelaznej Twierdzy przez interfejs', async ({ page }) => {
  const scenario = { map: 100000066, combat: 2286155027, bot: 4259919503, strategy: 'balanced' } as const
  await fixedSeeds(page, scenario)
  await page.goto('/')
  await replay(page, adventure, scenario)
})

test('przełącza świat, wznawia Serce Grzybni i odtwarza zwycięstwo drugą przygodą', async ({ page }) => {
  const scenario = { map: 100000080, combat: 2286155009, bot: 795809320, strategy: 'balanced' } as const
  await fixedSeeds(page, scenario)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: adventure.title })).toBeVisible()
  await page.getByRole('button', { name: 'Menu gry' }).click()
  await page.getByRole('button', { name: `Nowa wyprawa ${fungalAdventure.title}` }).click()
  await page.getByRole('button', { name: 'Rozpocznij' }).click()
  await expect(page.getByRole('heading', { name: fungalAdventure.title })).toBeVisible()
  await expect(page.locator(`img[src="${fungalAdventure.theme.portrait}"]`)).toBeVisible()
  await expect(page.getByLabel('Plansza komnat')).toHaveCSS('background-image', /mycelial-hollow\/chart\.svg/)
  await replay(page, fungalAdventure, scenario, true)
  await page.getByRole('button', { name: 'Nowa wyprawa', exact: true }).click()
  await expect(page.getByRole('heading', { name: fungalAdventure.title })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Wybierz talię startową' })).toBeVisible()
  await page.getByRole('button', { name: 'Menu gry' }).click()
  await page.getByRole('button', { name: `Nowa wyprawa ${adventure.title}` }).click()
  await page.getByRole('button', { name: 'Rozpocznij' }).click()
  await expect(page.getByRole('heading', { name: adventure.title })).toBeVisible()
})

test('prowadzi od pierwszego rozdziału w zatopionej stacji do zakończenia wybranego obiegu', async ({ page }) => {
  const scenario = { map: 1280785754, combat: 2784433632, bot: 17, strategy: 'balanced' } as const
  await fixedSeeds(page, scenario)
  await page.goto('/')
  await page.getByRole('button', { name: 'Menu gry' }).click()
  await page.getByRole('button', { name: `Nowa wyprawa ${sluiceAdventure.title}` }).click()
  await page.getByRole('button', { name: 'Rozpocznij' }).click()
  await expect(page.getByRole('heading', { name: sluiceAdventure.title })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Wprowadzenie' })).toContainText('zatrzymaj Regulator Nurtu')
  await expect(page.getByLabel('Plansza komnat')).toHaveCSS('background-image', /sluice-below\/chart\.jpg/)
  const portrait = page.getByRole('img', { name: 'Portret bohatera' })
  await expect.poll(() => portrait.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await replay(page, sluiceAdventure, scenario, true)
  await expect(page.getByText(/kupcy rano rozstawili stoły/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Plansza wyprawy' })).toContainText('14/22 komnat')
})

test('na podanych seedach dodaje Pęknięty manometr bez wymiany i wznawia decyzję o usunięciu', async ({ page }) => {
  const legacy = oldSluiceDefinition as unknown as Adventure
  const scenario = { map: 906341308, combat: 1879268575, bot: 17, strategy: 'defense' } as const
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

test('w zapisanej walce z Szkółki strzępek Skupienie zachowuje się po odświeżeniu', async ({ page }) => {
  const legacy = oldFungalDefinition as unknown as Adventure
  const started = act(legacy, createGame(legacy, seeds), { type: 'start', starter: 'scythe' })
  const nursery = started.rooms.find(room => room.name === 'Szkółka strzępek')!
  const fighting = act(legacy, { ...started, roomId: nursery.links[0] }, { type: 'move', room: nursery.id })
  const warned = act(legacy, fighting, { type: 'endTurn' })
  await page.addInitScript(save => {
    if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', save)
  }, JSON.stringify({ state: { game: warned }, version: 2 }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: nursery.name })).toBeVisible()
  await expect(page.getByText('−2 do ataków · 1 t.')).toBeVisible()
  await expect(page.getByText(/Rośnie przy pierwszym wejściu do komnaty/)).toBeHidden()
  const threat = page.getByRole('button', { name: 'Zagrożenie', exact: true })
  await threat.hover()
  const thresholds = page.getByRole('tooltip').filter({ hasText: /Co 6 nowych komnat/ })
  await expect(thresholds).toBeInViewport({ ratio: 1 })
  await expect(thresholds).toContainText('Premia dla wrogów w zwykłych walkach wynosi')
  await expect(thresholds).toContainText('Co 11 nowych komnat')
  await page.keyboard.press('Escape')
  await expect(thresholds).toBeHidden()
  await threat.focus()
  await expect(thresholds).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(thresholds).toBeHidden()
  await page.getByRole('button', { name: /^Osłabienie/ }).hover()
  await expect(page.getByRole('tooltip').filter({ hasText: /Ataki celu zadają o 2 mniej obrażeń/ })).toBeInViewport({ ratio: 1 })

  const hand = page.getByLabel('Karty na ręce')
  await expect(hand.getByRole('button')).toHaveCount(3)
  await expect(hand.getByText(/^Teraz: −\d+ PŻ$/).first()).toBeVisible()
  await page.keyboard.press('m')
  const help = page.getByRole('dialog', { name: 'Ściągawka' })
  await expect(help).toContainText('Teraz: −5 PŻ')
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
    await fixedSeeds(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Zagrożenie', exact: true }).tap()
    const tip = page.getByRole('tooltip')
    await expect(tip).toBeInViewport({ ratio: 1 })
    await expect(tip).toContainText('Co 5 nowych komnat')
    await page.getByRole('heading', { name: 'Aktualna komnata' }).tap()
    await expect(tip).toHaveCount(0)
    await page.getByRole('button', { name: 'Menu gry', exact: true }).tap()
    await page.getByRole('button', { name: /Ściągawka/ }).tap()
    await expect(page.getByRole('dialog', { name: 'Ściągawka' })).toBeVisible()
  })
})

test('aktualizuje starszy zapis i usuwa tylko jedną wybraną kartę z podglądem', async ({ page }) => {
  const old = oldKeepDefinition as unknown as Adventure
  const started = act(old, createGame(old, seeds), { type: 'start', starter: 'iron' })
  const room = started.rooms.find(room => room.kind === 'battle')!
  const saved = { ...started, roomId: room.id, visited: [...started.visited, room.id], resolved: [...started.resolved, room.id],
    gold: 30, hp: 27, wins: 2, world: { ...started.world!, quests: { passage: { started: 1, status: 'complete' } },
      merchant: { roomId: room.id, bought: [] } } }
  await page.addInitScript(save => {
    if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', save)
  }, JSON.stringify({ state: { game: saved }, version: 2 }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: room.name })).toBeVisible()
  await expect(page.getByText('Finał zamknięty')).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Bohater' }).getByText('27/40')).toBeVisible()
  await page.getByRole('button', { name: 'Handlarz', exact: true }).click()
  const shop = page.getByRole('dialog', { name: 'Handlarz' })
  await shop.getByRole('button', { name: /^Usuń kartę/ }).click()
  await expect(shop.locator('button[data-card]')).toHaveCount(started.deck.length)
  await expect(shop.locator('button[data-card="bastion"]')).toContainText('4 kontry')
  await shop.locator('button[data-card="cleave"]').click()
  await shop.getByRole('button', { name: 'Usuń kartę za 9 złota' }).click()
  await expect(shop.getByText('21 złota')).toBeVisible()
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
  await page.getByRole('button', { name: /^Zwiad/ }).click()
  const [, npc, chest, battle] = findRoute(entrance)
  await page.locator(`[data-room="${npc.id}"]`).click()
  await page.getByRole('button', { name: 'Porozmawiaj' }).click()
  await page.getByRole('button', { name: 'Przyjmij misję' }).click()
  await page.locator(`[data-room="${chest.id}"]`).click()
  await expect(page.getByRole('heading', { name: chest.name })).toBeVisible()
  await page.getByRole('button', { name: 'Otwórz skrzynię' }).click()
  await page.getByRole('button', { name: 'Załóż', exact: true }).click()
  await page.locator(`[data-room="${battle.id}"]`).click()
  await expect(page.getByLabel('Karty na ręce').getByRole('button')).toHaveCount(5)
  await expect(page.getByRole('button', { name: /^Cel:/ })).toHaveCount(battle.enemies?.length ?? 1)
  for (const foe of await page.getByRole('button', { name: /^Cel:/ }).all()) {
    await expect(foe).toBeInViewport()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('wydarzenie przyznaje modyfikator na odkrycia i nie pojawia się ponownie', async ({ page }) => {
  const chosen = { map: 1, combat: 17 }
  await fixedSeeds(page, chosen)
  const layout = buildLayout(adventure, chosen.map)
  const event = layout.find(room => room.event?.some(choice => choice.modifier === 'iron-oath'))!
  const route = routesFrom(layout, 'entry').get(event.id)!
  await page.goto('/')
  await page.getByRole('button', { name: /^Ostrze/ }).click()
  for (const room of route.slice(1)) await page.locator(`[data-room="${room.id}"]`).click()
  await page.getByRole('button', { name: 'Zbadaj wydarzenie' }).click()
  await page.getByRole('button', { name: /^Złóż przysięgę/ }).click()
  await expect(page.getByText('Przysięga tarczy', { exact: true }).locator('..')).toContainText('Pozostałe nowe komnaty: 3')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Zbadaj wydarzenie' })).toHaveCount(0)
  const junction = route.at(-2)!
  await page.locator(`[data-room="${junction.id}"]`).click()
  await expect(page.getByText('Przysięga tarczy', { exact: true }).locator('..')).toContainText('Pozostałe nowe komnaty: 3')
  const chest = layout.find(room => room.kind === 'chest' && junction.links.includes(room.id))!
  await page.locator(`[data-room="${chest.id}"]`).click()
  await expect(page.getByText('Przysięga tarczy', { exact: true }).locator('..')).toContainText('Pozostałe nowe komnaty: 2')
})

for (const definition of [legacyDefinition, previousDefinition, rewardsDefinition, expeditionDefinition]) {
  test(`wznawia zapis walki z etapu ${definition.version} i wybiera bieżącą wersję przy nowej wyprawie`, async ({ page }) => {
    await fixedSeeds(page)
    const legacy = definition as unknown as Adventure
    const started = act(legacy, createGame(legacy, seeds), { type: 'start', starter: 'blade' })
    const room = started.rooms.find(room => room.kind === 'battle')!
    const fighting = act(legacy, { ...started, roomId: room.links[0] }, { type: 'move', room: room.id })
    const { reward: _reward, equipment: _equipment, combat, ...oldGame } = fighting
    const { foes, effects: _effects, gold: _gold, target: _target, counter: _counter, ...round } = combat!
    const foe = foes[0]
    const snapshot = { ...oldGame, combat: { ...round,
      enemy: foe.enemy, enemyHp: foe.hp, enemyBlock: foe.block, intent: foe.enemy.intents[0],
      intentIndex: foe.intentIndex, secondPhase: foe.secondPhase,
    } }
    await page.addInitScript(save => {
      if (!localStorage.getItem('random-adventure-save')) localStorage.setItem('random-adventure-save', save)
    }, JSON.stringify({ state: { game: definition.version < 3 ? snapshot : fighting }, version: definition.version < 3 ? 1 : 2 }))
    await page.goto('/')
    await expect(page.getByRole('heading', { name: foe.enemy.name })).toBeVisible()
    await fight(page)
    if (definition.version >= 3) await page.getByRole('button', { name: 'Dalej bez karty' }).click()
    await expect(page.getByRole('heading', { name: 'Nagroda za walkę' })).toHaveCount(0)
    if (definition.version < 4) await expect(page.getByRole('button', { name: 'Handlarz', exact: true })).toHaveCount(0)
    await expect(page.getByText(`2 / ${fighting.rooms.length} odkrytych`)).toBeVisible()
    await page.getByRole('button', { name: 'Menu gry' }).click()
    await page.getByRole('button', { name: `Nowa wyprawa ${adventure.title}` }).click()
    await page.getByRole('button', { name: 'Rozpocznij' }).click()
    await expect(page.getByText(`1 / ${rooms.length} odkrytych`)).toBeVisible()
    await expect(page.getByText('Finał zamknięty')).toBeVisible()
  })
}
