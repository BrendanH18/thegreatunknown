import { expect, test, type Page } from '@playwright/test'
import type { JournalFixture } from '../../tools/journal/fixture'
declare global {
  interface Window {
    journalFixture: JournalFixture
  }
}
const url = 'http://127.0.0.1:5173/tools/journal/'
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const stats = (page: Page) => page.evaluate(() => window.journalFixture.stats())
const actions = (page: Page) => page.evaluate(() => window.journalFixture.actions)
async function open(page: Page, query = '') {
  // Disable the HTTP cache for the two worker pools. Linux WebKit rejects
  // revalidated imports under COEP on Vite dev. Keep all responses intact.
  if (test.info().project.name === 'webkit')
    await page.route('**/*.ts*', (route) => route.continue())
  await page.goto(url + query)
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
  await expect(button(page, 'Return to flight')).toBeFocused({ timeout: 15000 })
}
async function capture(page: Page, name: string) {
  const result = await page.locator('.flight-journal').evaluate((menu) => {
    function luminance(rgb: string) {
      const [r, g, b] = rgb.match(/\d+/g)!.map((n) => {
        const c = Number(n) / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    function background(node: Element): string {
      const style = getComputedStyle(node)
      // The lightest stop is the worst case for the header's light text.
      if (node.tagName === 'HEADER') return style.backgroundImage.match(/rgb\([^)]+\)/)![0]
      return style.backgroundColor.startsWith('rgba')
        ? background(node.parentElement!)
        : style.backgroundColor
    }
    let minimum = Infinity
    const errors: string[] = []
    for (const node of [menu, ...menu.querySelectorAll<HTMLElement>('*')]) {
      if (!(node instanceof HTMLElement) || !node.getClientRects().length) continue
      if (node.matches('button,input') && node.getBoundingClientRect().height < 44)
        errors.push('Small ' + node.tagName)
      if (
        node.scrollWidth > node.clientWidth + 1 &&
        node.clientWidth &&
        !(node instanceof HTMLInputElement)
      )
        errors.push('Overflow ' + node.tagName)
      if (![...node.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) continue
      const a = luminance(getComputedStyle(node).color),
        b = luminance(background(node))
      minimum = Math.min(minimum, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
    }
    return { minimum, errors }
  })
  if (process.env.JOURNAL_CAPTURE) {
    const browser = test.info().project.name
    console.log(name, result)
    await page.screenshot({ path: `artifacts/w8/journal/${browser}-${name}.png` })
  }
  expect(result.errors).toEqual([])
  expect(result.minimum).toBeGreaterThanOrEqual(4.5)
}

test('Sol keeps model, alias and evidence distinct through preview, commit and rejection', async ({
  page,
}) => {
  await open(page)
  const facts = page.locator('.facts')
  await expect(facts).toContainText('Earth')
  await expect(facts).toContainText('m/s²')
  await expect(facts).toContainText('Mass estimate')
  await expect(page.locator('.log')).toContainText('Collected · +2 resources')
  await expect(page.locator('.log')).toContainText('primary')
  await capture(page, 'earth')
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Rename')).toBeFocused()
  await page.keyboard.press('Enter')
  const alias = page.getByLabel('New alias')
  await expect(alias).toBeFocused()
  for (const value of ['survey 2', '<script>', ' ', 'a'.repeat(49)]) {
    await alias.fill(value)
    await expect(alias).toHaveAttribute('aria-invalid', 'true')
    await expect(button(page, 'Apply alias')).toBeDisabled()
  }
  expect(await actions(page)).toEqual([])
  await alias.fill('  Cafe\u0301  ')
  await alias.press('Enter')
  await expect(page.locator('article h3')).toHaveText('Café')
  await expect(facts).toContainText('Earth')
  await expect(page.locator('.notice')).toHaveText('World 1 renamed to Café')
  expect(await actions(page)).toEqual([{ type: 'rename', id: 'earth', name: 'Café' }])
  await page.getByRole('searchbox').fill('CAFE\u0301')
  await expect(page.locator('.results button')).toHaveCount(1)
  await page.evaluate(() => window.journalFixture.reject())
  await button(page, 'Rename').click()
  await alias.fill('Northern star')
  await button(page, 'Apply alias').click()
  await expect(page.locator('.notice')).toHaveText('Survey closed')
  await expect(page.locator('article h3')).toHaveText('Café')
  await page.getByRole('searchbox').fill('gen/1/')
  await expect(facts).toContainText('Generated')
  await expect(facts).toContainText('World 1')
  await expect(page.locator('article h3')).toHaveText('Survey 2')
  await expect(page.locator('.notice')).toHaveText('Survey closed')
  await capture(page, 'generated')
})

test('late reads, failed lookup, visit alone and escape', async ({ page }) => {
  await open(page, '?hold')
  await expect.poll(async () => (await stats(page)).held).toBe(true)
  await page.locator('.results button').nth(1).click()
  await expect(page.locator('.facts')).toContainText('Generated')
  await page.evaluate(() => window.journalFixture.release())
  await expect(page.locator('.facts')).toContainText('Generated')
  await expect(page.locator('.facts')).not.toContainText('Earth')
  await expect(page.locator('.lookup')).toBeEmpty()
  await expect(button(page, 'Retry lookup')).toBeHidden()
  expect((await stats(page)).aborted).toBe(1)
  await page.evaluate(() => window.journalFixture.fail(true))
  await page.locator('.results button').first().click()
  await expect(page.locator('.lookup')).toContainText('failed')
  await expect(page.locator('.facts')).toBeEmpty()
  await page.evaluate(() => window.journalFixture.fail(false))
  await button(page, 'Retry lookup').click()
  await expect(page.locator('.facts')).toContainText('Earth')
  await button(page, /Visited/).click()
  const before = (await stats(page)).resolutions
  await page.locator('.results button').nth(1).click()
  await expect(page.locator('article')).toContainText('arrival')
  await expect(button(page, 'Rename')).toHaveCount(0)
  expect((await stats(page)).resolutions).toBe(before)
  await capture(page, 'visit')
  await page.locator('.results button').first().click()
  await button(page, 'Rename').click()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Rename')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toBeFocused()
  expect(await actions(page)).toEqual([{ type: 'panel', panel: 'flight' }])
})

test('disposal aborts a pending lookup and retires all controls', async ({ page }) => {
  await open(page, '?hold')
  await page.waitForFunction(() => window.journalFixture?.stats().held)
  await button(page, 'Rename').click()
  await page.getByLabel('New alias').fill('Do not commit')
  await page.evaluate(() => window.journalFixture.replace())
  await expect(page.locator('.notice')).toContainText('Review again')
  await expect(button(page, 'Apply alias')).toHaveCount(0)
  await expect(page.locator('.facts')).toContainText('Earth')
  expect((await stats(page)).aborted).toBe(1)
  await page.evaluate(() => window.journalFixture.release())
  await page.evaluate(() => window.journalFixture.hold())
  await page.locator('.results button').nth(1).click()
  await page.waitForFunction(() => window.journalFixture.stats().held)
  await page.evaluate(() => {
    const back = document.querySelector<HTMLButtonElement>('header button')!
    window.journalFixture.dispose()
    window.journalFixture.release()
    back.click()
  })
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([])
  expect((await stats(page)).aborted).toBe(3)
})

test('earned purchases require current review, show actual costs and deficits', async ({
  page,
}) => {
  await open(page, '?upgrades&safe')
  const engine = button(page, 'Review main engine')
  await expect(page.locator('.funds')).toHaveText('4 data · 3 resources')
  await expect(button(page, 'Need 2 data')).toBeDisabled()
  await capture(page, 'offers')
  await engine.click()
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Buy upgrade')).toBeFocused()
  await page.evaluate(() => window.journalFixture.replace())
  await expect(page.locator('.notice')).toContainText('Review again')
  await expect(button(page, 'Buy upgrade')).toHaveCount(0)
  await engine.click()
  await page.evaluate(() => window.journalFixture.busy(true))
  await expect(engine).toBeDisabled()
  await page.evaluate(() => window.journalFixture.busy(false))
  expect(await actions(page)).toEqual([])
  await engine.click()
  await expect(page.locator('dialog dialog')).toContainText('Remaining · 1 data · 2 resources')
  // Name the button that the toolbar shows, also when the window changes.
  for (const [width, route] of [
    [1280, 'engine. Maps → Autopilot → Fly to… → Moon still works.'],
    [1440, 'engine. Autopilot → Fly to… → Moon still works.'],
    [1280, 'engine. Maps → Autopilot → Fly to… → Moon still works.'],
  ] as const) {
    await page.setViewportSize({ width, height: 720 })
    await expect(page.locator('dialog dialog')).toContainText(route)
    await expect(page.locator('dialog dialog')).toHaveAccessibleDescription(route.replace('engine. ', '') new RegExp(route)new RegExp(route) new RegExp(route))
  }
  await capture(page, 'review')
  await button(page, 'Buy upgrade').click()
  await expect(page.locator('.notice')).toHaveText('Main engine 1 · Spent 3 data and 1 resource')
  await expect(page.locator('.funds')).toHaveText('1 data · 2 resources')
  await expect(button(page, 'Need 5 data')).toBeDisabled()
  await expect(button(page, 'Need 5 data and 1 resource')).toBeDisabled()
  expect(await actions(page)).toEqual([{ type: 'upgrade', item: 'engine' }])
  await capture(page, 'purchased')
})

test('rank and equipment affect both previews and invalidate stale purchases', async ({ page }) => {
  await open(page, '?upgrades')
  const store = page.getByRole('region', { name: 'Ship upgrades' })
  const scanner = store.locator('section').filter({ hasText: 'Scanner' })
  const drive = store.locator('section').filter({ hasText: 'Jump drive' })
  const review = button(page, 'Review scanner')
  const confirmation = page.locator('dialog dialog')
  await expect(store.locator('.rank')).toBeEmpty()
  await expect(scanner).toContainText('2000 km range · 2 s per scan')
  await page.evaluate(() => window.journalFixture.equipment(5, 'spectrometer'))
  await expect(store.locator('.rank')).toContainText('Navigator bonus included')
  await expect(store.locator('.fitted')).toContainText('spectrometer')
  await expect(scanner).toContainText('3450 km range · 1.16 s per scan')
  await expect(scanner).toContainText('Next · 5175 km range · 0.77 s per scan')
  await expect(drive).toContainText('225 kg per jump · 27 s cooldown')
  await capture(page, 'ranked-spectrometer')
  await review.press('Enter')
  await expect(confirmation).toContainText('5175 km range · 0.77 s per scan')
  await page.evaluate(() => window.journalFixture.equipment(9, 'spectrometer'))
  await expect(confirmation).toBeVisible()
  await page.evaluate(() => window.journalFixture.equipment(18, 'spectrometer'))
  await expect(confirmation).toBeHidden()
  await expect(page.locator('.notice')).toHaveText('Rank changed. Review again.')
  await expect(scanner).toContainText('3900 km range · 1.03 s per scan')
  await review.click()
  await expect(confirmation).toContainText('5850 km range · 0.68 s per scan')
  await page.evaluate(() => window.journalFixture.equipment(18, 'relay'))
  await expect(confirmation).toBeHidden()
  await expect(page.locator('.notice')).toHaveText('Payload changed. Review again.')
  await expect(store.locator('.fitted')).toContainText('relay')
  await expect(drive).toContainText('160 kg per jump · 19.2 s cooldown')
  await expect(drive).toContainText('Next · 106.67 kg per jump · 12.8 s cooldown')
  await expect(page.locator('.funds')).toHaveText('4 data · 3 resources')
  expect(await actions(page)).toEqual([])
  await capture(page, 'ranked-relay')
  await review.click()
  await expect(confirmation).toContainText('3900 km range · 1.03 s per scan')
  await button(page, 'Buy upgrade').click()
  await expect(page.locator('.funds')).toHaveText('0 data · 3 resources')
  await expect(scanner).toContainText('3900 km range · 1.03 s per scan')
  expect(await actions(page)).toEqual([{ type: 'upgrade', item: 'scanner' }])
})

test('Sandbox distinguishes HYG observations, simulated star and legacy evidence', async ({
  page,
}) => {
  await open(page, '?mode=sandbox&legacy')
  await page.locator('.results button').nth(1).click()
  await expect(page.locator('.facts')).toContainText('Generated star')
  await page.locator('.results button').nth(2).click()
  await expect(page.locator('.facts')).toContainText('HYG observations')
  await expect(page.locator('.log')).toContainText('Legacy · time unknown')
  await expect(page.locator('.log')).toContainText('Partial history')
  await capture(page, 'catalogue')
  await page.locator('article').evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  await capture(page, 'legacy')
  await button(page, 'Upgrades').click()
  await expect(button(page, 'Maximum level')).toHaveCount(4)
  await capture(page, 'sandbox')
})

test('Unknown Start at phone width allows touch navigation and cancellation', async ({
  browser,
}) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 320, height: 568 } })
  try {
    await open(page, '?mode=unknown&safe')
    await expect(page.locator('header')).toContainText('The Great Unknown')
    await capture(page, 'phone')
    await page.locator('.results button').first().tap()
    await expect(page.locator('.facts')).toContainText('Generated')
    await capture(page, 'detail')
    await button(page, 'Rename').tap()
    await page.getByLabel('New alias').fill('survey 2')
    await capture(page, 'invalid')
    await button(page, 'Cancel').tap()
    await button(page, /Back to list/).tap()
    await expect(page.locator('.results button').first()).toBeFocused()
    await page.evaluate(() => window.journalFixture.equipment(18, 'relay'))
    await button(page, 'Upgrades').tap()
    await expect(page.locator('.rank')).toContainText('Expedition lead')
    await capture(page, 'ranked-phone')
    await button(page, 'Review scanner').tap()
    await expect(page.locator('dialog dialog')).toContainText('3900 km range · 1.03 s per scan')
    await button(page, 'Cancel').tap()
    await page.setViewportSize({ width: 640, height: 320 })
    await button(page, 'Upgrades').tap()
    await capture(page, 'landscape')
    await button(page, 'Review main engine').tap()
    await button(page, 'Cancel').tap()
    expect(await actions(page)).toEqual([])
  } finally {
    await page.close()
  }
})

test('maximum ledger pages lazily and sparse searches yield and cancel', async ({ page }) => {
  await open(page)
  const start = await page.evaluate(() => window.journalFixture.maximum())
  expect(start.rows).toBe(8)
  expect(start.nodes).toBeLessThan(180)
  expect(start.scanned).toBe(12)
  await button(page, 'Next page').click()
  await expect(page.locator('.results strong').first()).toHaveText('Find 8')
  await button(page, 'Previous page').click()
  await expect(page.locator('.results strong').first()).toHaveText('Find 0')
  await capture(page, 'limit')
  const before = await stats(page)
  const search = page.getByRole('searchbox')
  const began = Date.now()
  // Replace the search in the same task, before its second slice can run.
  const slice = await search.evaluate((el: HTMLInputElement) => {
    el.value = 'no matches'
    el.dispatchEvent(new Event('input'))
    const { scanned } = window.journalFixture.stats()
    el.value = 'find 65535'
    el.dispatchEvent(new Event('input'))
    return scanned
  })
  expect(slice - before.scanned).toBe(1024)
  await expect(page.locator('.results strong')).toHaveText('Find 65535')
  const end = await stats(page)
  expect(end.scanned - slice).toBe(65536)
  expect(end.resolutions - before.resolutions).toBe(1)
  console.log('Maximum ledger', { start, end, searchMs: Date.now() - began })
})
