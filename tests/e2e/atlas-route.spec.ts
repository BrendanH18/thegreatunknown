import { expect, test, type Page, type TestInfo } from '@playwright/test'

const binary = '**/catalogue/hyg-4.4.bin'
const atlas = (page: Page) => page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })

async function launch(page: Page) {
  test.setTimeout(120_000)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await expect(page.locator('#space')).toBeFocused()
}

async function ready(page: Page) {
  await expect(atlas(page).locator('.sampleBar span')).toHaveText(
    /^4049 local · [1-9]\d* modelled in 18 cells$/,
    { timeout: 20_000 },
  )
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (!process.env.TGU_ATLAS_PROOF) return
  await page.screenshot({
    path: 'artifacts/ops/atlas-route/' + info.project.name + '-' + name + '.png',
  })
}

async function select(page: Page, term: string) {
  const dialog = atlas(page)
  const search = dialog.getByRole('searchbox')
  if (!(await search.isVisible())) await dialog.getByText('Filter list').click()
  await search.fill(term)
  await search.press('Enter')
  await expect(dialog.locator('.identity small')).toContainText(term)
  await expect(dialog.locator('.review')).toBeDisabled()
}

test('Enter honours exact catalogue matches and asks before changing scope or choosing a component', async ({
  page,
}) => {
  await launch(page)
  await page.keyboard.press('g')
  await ready(page)
  const dialog = atlas(page)
  const input = dialog.getByRole('searchbox')
  const all = dialog.getByRole('button', { name: 'All stars' })
  const rows = dialog.locator('.results button')
  const selection = dialog.locator('.identity small')
  const status = dialog.locator('.pages small')
  await input.fill('hyg/4')
  await expect(status).toContainText('Longer IDs · Choose a star')
  await dialog.getByRole('button', { name: 'Next results' }).click()
  await expect(status).toContainText('9–16')
  await input.press('Enter')
  await expect(rows.first()).toBeFocused()
  await expect(rows.first()).toHaveAttribute('data-id', /^hyg\/4\d+/)
  await expect(status).toContainText('9–16')
  await expect(selection).toHaveText('sun · Here')

  await input.fill('hyg/428')
  await expect(rows.first()).toHaveAttribute('data-id', 'hyg/42821')
  await expect(status).toContainText('Exact match hidden')
  await input.press('Enter')
  await expect(all).toBeFocused()
  await expect(all).toHaveAttribute('aria-pressed', 'false')
  await expect(selection).toHaveText('sun · Here')
  await page.keyboard.press('Enter')
  await expect(rows.first()).toHaveAttribute('data-id', 'hyg/428')
  await input.press('Enter')
  await expect(selection).toHaveText('hyg/428 · View only')
  await expect(dialog.locator('.review')).toBeDisabled()

  await input.fill('hyg/42')
  await expect(status).toContainText('Longer IDs · Choose a star')
  await input.press('Enter')
  await expect(rows.first()).toBeFocused()
  await expect(rows.first()).toHaveAttribute('data-id', /^hyg\/42\d+/)
  await expect(selection).toHaveText('hyg/428 · View only')
  await input.press('ArrowDown')
  await expect(rows.first()).toBeFocused()

  await input.fill('hyg/999999')
  await expect(rows).toHaveCount(0)
  await expect(status).toContainText('Try Browse stars')
  await input.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Browse stars' })).toBeFocused()
  await expect(selection).toHaveText('hyg/428 · View only')

  await input.fill('  gL   1  ')
  await expect(rows.first()).toHaveAttribute('data-id', 'hyg/442')
  await dialog.getByRole('button', { name: 'Next results' }).click()
  await expect(status).toContainText('9–16')
  await input.press('Enter')
  await expect(selection).toHaveText('hyg/442 · Unvisited')
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true')
  await input.fill('Gl 84')
  await input.press('Enter')
  await expect(selection).toHaveText('hyg/9702 · View only')

  await input.fill('Alpha Centauri')
  await expect(rows).toHaveCount(2)
  await expect(status).toContainText('Choose a star')
  await input.press('Enter')
  await expect(selection).toHaveText('hyg/9702 · View only')
  await expect(rows.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const second = await rows.last().getAttribute('data-id')
  await page.keyboard.press('Enter')
  await expect(selection).toHaveText(second + ' · View only')
  await expect(dialog.locator('.review')).toBeDisabled()
  await expect(dialog.locator('.fuel')).toBeEmpty()
})

test('real atlas loads once, honours pause and distinguishes travel restrictions', async ({
  page,
}, info) => {
  const failures: string[] = []
  page.on('pageerror', (error) => failures.push(error.message))
  let requests = 0
  let background = 0
  page.on('request', (req) => {
    if (req.url().endsWith('/catalogue/hyg-4.4.bin')) requests++
    if (req.url().endsWith('/catalogue/bright-4.4.bin')) background++
  })
  await page.setViewportSize({ width: 920, height: 560 })
  await launch(page)
  // The flight sky and atlas each load once and own their own catalogue.
  expect(requests).toBe(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  const fuel = await page.locator('.fuel').textContent()
  const opened = await page.evaluate(() => performance.now())
  await page.keyboard.press('g')
  await ready(page)
  const cost = await page.evaluate((start) => {
    const asset = performance
      .getEntriesByType('resource')
      .filter((row) => row.name.endsWith('/catalogue/hyg-4.4.bin'))
      .at(-1) as PerformanceResourceTiming
    return { readyMs: performance.now() - start, decoded: asset.decodedBodySize }
  }, opened)
  console.log(info.project.name, 'atlas', cost)
  expect(cost.decoded).toBe(146332)
  const dialog = atlas(page)
  await expect(dialog.locator('.identity small')).toContainText('sun · Here')
  const scope = (name: string) => dialog.getByRole('button', { name, exact: true })
  const rows = dialog.locator('.results button')
  await expect(scope('Can visit')).toHaveAttribute('aria-pressed', 'true')
  await expect(rows.locator('b')).toHaveText(Array<string>(8).fill('Jump'))
  await capture(page, info, 'sol')
  await select(page, 'hyg/16496')
  const status = dialog.locator('article [role=status]')
  await expect(status).toHaveText('Unlock the jump drive first')
  await expect(dialog.locator('.type')).toContainText('HYG')
  await capture(page, info, 'hyg')
  const search = dialog.getByRole('searchbox')
  await search.fill('Proxima')
  await expect(rows).toHaveCount(0)
  await expect(dialog.locator('.pages small')).toContainText('Try All stars')
  await scope('All stars').click()
  await expect(rows.first()).toContainText('View only')
  await search.clear()
  await capture(page, info, 'all-stars')
  await scope('View only').click()
  await expect(rows.locator('b')).toHaveText(Array<string>(8).fill('View only'))
  await select(page, 'hyg/71456')
  await expect(status).toContainText('observation only')
  await expect(dialog.locator('.identity small')).toContainText('View only')
  await expect(dialog.locator('.fuel')).toBeHidden()
  await expect(dialog.locator('.fuel')).toBeEmpty()
  await scope('Star details').click()
  await expect(page.locator('.starAddress')).toHaveText('hyg/71456')
  await page.keyboard.press('Escape')
  await scope('Can visit').click()
  await select(page, 'gen/1/')
  await expect(dialog.locator('.type')).toContainText('Model')
  await expect(status).toHaveText('Unlock the jump drive first')
  await capture(page, info, 'model')
  // A direct lookup must reveal its result even when the filter would hide it.
  await scope('Browse stars').click()
  const exact = page.getByLabel('Exact star ID')
  await exact.fill('hyg/32263')
  await exact.press('Enter')
  await expect(scope('All stars')).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText(/Sirius.*View only/)
  await expect(status).toContainText('observation only')
  await expect(dialog.locator('.fuel')).toBeHidden()
  await capture(page, info, 'sirius')
  await search.fill('gen/1/999999,0,0/0')
  await expect(dialog.locator('.results button')).toHaveCount(0)
  await page.keyboard.press('Escape')
  // Chromium consumes Escape to clear a nonempty native search field.
  // WebKit cancels the dialog directly. Neither may deliver it as pause.
  const cleared = await search.evaluateAll((rows: HTMLInputElement[]) => {
    const field = rows[0]
    return field && field === document.activeElement && !field.value
  })
  if (cleared) {
    await expect(search).toHaveValue('')
    await expect(dialog.locator('.results button').first()).toBeVisible()
    await page.keyboard.press('Escape')
  }
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('Paused')
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('g')
    await ready(page)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
  await expect(page.locator('.fuel')).toHaveText(fuel!)
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await expect(page.locator('.factor')).toHaveText('Paused')
  expect(requests).toBe(2)
  // The distant field is optical only. Reopening the atlas never loads it.
  expect(background).toBe(1)
  expect(failures).toEqual([])
})

test('returning to an Atlas lookup restores the star and filter but drops any jump approval', async ({
  page,
}, info) => {
  test.setTimeout(150_000)
  await page.setViewportSize(
    info.project.name === 'webkit' ? { width: 390, height: 844 } : { width: 1180, height: 780 },
  )
  await page.goto('/play?mode=sandbox')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  const dialog = atlas(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const filter = dialog.locator('.catalogue input')
  async function returnToTab() {
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(dialog).toHaveCount(0)
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }
  await page.keyboard.press('g')
  await ready(page)
  if (!(await filter.isVisible())) await button('Filter list').click()
  await button('All stars').click()
  await filter.fill('hyg/16496')
  await filter.press('Enter')
  await button('Star details').click()
  await expect(page.locator('.starAddress')).toHaveText('hyg/16496')
  await returnToTab()
  await expect(page.locator('.starAddress')).toHaveText('hyg/16496')
  await capture(page, info, 'restored-profile')
  await page.keyboard.press('Escape')
  await expect(dialog.locator('.identity small')).toContainText('hyg/16496')
  await expect(filter).toHaveValue('hyg/16496')
  await expect(dialog.locator('.allStars')).toHaveAttribute('aria-pressed', 'true')
  await button('Review jump').click()
  await expect(button('Confirm jump')).toBeVisible()
  await returnToTab()
  await expect(dialog.locator('.identity small')).toContainText('hyg/16496')
  await expect(button('Confirm jump')).toHaveCount(0)
  await expect(button('Review jump')).toBeEnabled()
  await expect(filter).toHaveValue('hyg/16496')
  await capture(page, info, 'rechecked-fare')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.fuel')).toContainText('18000')
  await page.keyboard.press('g')
  await ready(page)
  await expect(dialog.locator('.identity small')).toContainText('sun · Here')
  await expect(filter).toHaveValue('')
})

test('closing or hiding while loading rejects late arrivals and allows retry', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let count = 0
  let release = () => {}
  const barrier = new Promise<void>((resolve) => {
    release = resolve
  })
  await launch(page)
  await page.route(binary, async (route) => {
    const attempt = ++count
    if (attempt < 3) await barrier
    if (attempt === 3) await route.fulfill({ status: 503 })
    else await route.continue()
  })
  await page.keyboard.press('g')
  await expect.poll(() => count).toBe(1)
  // The local list has no rows yet. Enter must not silently miss a star.
  const filter = atlas(page).locator('.catalogue input')
  await expect(filter).toBeDisabled()
  await expect(atlas(page).locator('button.browse')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await page.keyboard.press('g')
  await expect.poll(() => count).toBe(2)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(atlas(page)).toHaveCount(0)
  release()
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(atlas(page).locator('section small')).toContainText('Catalogue unavailable')
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await page.keyboard.press('g')
  await ready(page)
  expect(count).toBe(4)
  await expect(filter).toBeEnabled()
  await select(page, 'hyg/16496')
  await page.goto('/?graphics')
  await expect(page.locator('#status')).toContainText('Empty scene', { timeout: 30_000 })
  expect(errors).toEqual([])
})

test.describe('compact flight atlas', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('touch browsing returns to the same ship without a held control', async ({ page }, info) => {
    await launch(page)
    await page.getByRole('button', { name: 'Open map' }).tap()
    await page.getByRole('button', { name: /^Galaxy/ }).tap()
    await ready(page)
    const dialog = atlas(page)
    await dialog.getByText('Filter list').tap()
    await dialog.getByRole('searchbox').fill('hyg/42')
    await expect(dialog.locator('.pages small')).toContainText('Longer IDs · Choose a star')
    await dialog.getByRole('searchbox').press('Enter')
    await expect(dialog.locator('.results button').first()).toBeFocused()
    await expect(dialog.locator('.identity small')).toHaveText('sun · Here')
    await capture(page, info, 'phone-prefix')
    await dialog.getByRole('searchbox').fill('Gl 84')
    await expect(dialog.locator('.pages small')).toContainText('Try All stars')
    await dialog.getByRole('button', { name: 'All stars', exact: true }).tap()
    await expect(dialog.locator('.results button').first()).toHaveAttribute('data-id', 'hyg/9702')
    await dialog.getByRole('searchbox').fill('Sirius B')
    await dialog.getByRole('button', { name: /Gl 244B.*Sirius B/ }).tap()
    await expect(dialog.locator('.identity small')).toHaveText('hyg/118441 · View only')
    await expect(dialog.locator('.review')).toBeDisabled()
    await dialog.getByText('Filter list').tap()
    await dialog.getByRole('searchbox').fill('Sirius')
    const sirius = dialog.locator('.results button[data-id="hyg/32263"]')
    await expect(sirius).toContainText('View only')
    await capture(page, info, 'phone-list')
    await sirius.tap()
    await expect(dialog.locator('.fuel')).toBeEmpty()
    await expect(dialog.locator('.review')).toBeDisabled()
    await dialog.getByText('Filter list').tap()
    await dialog.getByRole('button', { name: 'Can visit', exact: true }).tap()
    await dialog.getByRole('searchbox').fill('hyg/16496')
    await dialog.locator('.results button').first().tap()
    await expect(dialog.locator('article [role=status]')).toHaveText('Unlock the jump drive first')
    await capture(page, info, 'phone')
    await dialog.getByText('Return to flight').tap()
    await expect(page.locator('#space')).toBeFocused()
    await expect(page.locator('.thrust')).toHaveText('0%')
    await expect(page.locator('.factor')).toHaveText('1×')
  })
})
