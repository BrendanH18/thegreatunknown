import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const open = async (page: Page) => button(page, 'Browse stars').press('Enter')
const lookup = async (page: Page, id: string) => {
  await open(page)
  const input = page.getByLabel('Exact star ID')
  await input.fill(id)
  await input.press('Enter')
}
async function capture(page: Page, name: string) {
  const layout = await page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    const overflow = [
      ...document.querySelectorAll<HTMLElement>(
        'dialog[open], section, .sampleBar, aside, header, .sourcesList, form',
      ),
    ]
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.className || e.tagName)
    const small = [...document.querySelectorAll<HTMLButtonElement>('dialog button')]
      .filter((e) => e.clientWidth && (e.offsetWidth < 44 || e.offsetHeight < 44))
      .map((e) => e.textContent)
    return { overflow, small, stats: window.fixture.stats() }
  })
  if (process.env.STAR_CAPTURE) {
    console.log(name, layout)
    await page.screenshot({
      path: process.env.STAR_CAPTURE + '/' + test.info().project.name + '-' + name + '.png',
    })
  }
  expect(layout.overflow).toEqual([])
  expect(layout.small).toEqual([])
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.goto('http://127.0.0.1:5173/tools/atlas/?browse')
  await page.waitForFunction(() => window.fixture?.stats()?.records === 18000)
})

test('filters locally, requests exact IDs, focuses once and never commits travel', async ({
  page,
}) => {
  const filter = page.getByRole('searchbox', { name: 'Filter this list' })
  const sample = page.locator('.sampleBar')
  await button(page, 'Galaxy').click()
  await capture(page, 'dense')
  await filter.fill('vega')
  await filter.press('Enter')
  await expect(page.locator('strong')).toHaveText('Vega')
  await open(page)
  await capture(page, 'picker')
  const exact = page.getByLabel('Exact star ID')
  for (const id of ['hyg/0002', 'gen/1/0,0,0/640', 'sunx']) {
    await exact.fill(id)
    await exact.press('Enter')
    await expect(page.locator('.lookup output')).toContainText('case-sensitive')
  }
  expect(await page.evaluate(() => window.fixture.requests)).toEqual([])
  await exact.fill('hyg/32263')
  await exact.press('Enter')
  await expect(page.locator('strong')).toHaveText('Sirius')
  await expect(sample).toContainText('ID hyg/32263')
  await expect(page.locator('dialog canvas')).toBeFocused()
  await expect(filter).toHaveValue('')
  await expect(page.locator('.pages small')).toContainText('1–1 of 1')
  await button(page, 'Sol').click()
  await page.evaluate(() => {
    const f = window.fixture
    f.refresh()
    f.repeatQuote()
    f.repeat()
  })
  await expect(page.locator('strong')).toHaveText('Sol')
  await lookup(page, 'hyg/32263')
  await expect(page.locator('strong')).toHaveText('Sirius')
  await button(page, 'Review jump').click()
  await page.evaluate(() => window.fixture.update([]))
  await expect(page.locator('.confirm')).toBeHidden()
  await expect(page.locator('.review')).toBeDisabled()
  await lookup(page, 'hyg/999999')
  await expect(sample).toContainText('Star not found')
  await expect(page.locator('.review')).toBeDisabled()
  await lookup(page, await page.evaluate(() => window.fixture.stars.at(-1)!.id))
  await expect(page.locator('article [role=status]')).toContainText('unsupported')
  await expect(page.locator('.review')).toBeDisabled()
  await capture(page, 'observation')
  await lookup(page, 'sun')
  await expect(page.locator('strong')).toHaveText('Sol')
  await expect(page.locator('.review')).toBeDisabled()
  await open(page)
  await button(page, 'Nearby').press('Enter')
  await expect(sample).toContainText('Nearby · Page 1 of 16')
  await expect(page.locator('.pages small')).toContainText('of 256')
  await button(page, 'Next sample page').press('Enter')
  await expect(sample).toContainText('Page 2 of 16')
  await capture(page, 'nearby')
  await button(page, 'Previous sample page').press('Enter')
  await expect(button(page, 'Previous sample page')).toBeDisabled()
  await open(page)
  await button(page, 'Visits').press('Enter')
  await expect(page.locator('.pages small')).toContainText('of 16')
  await button(page, 'Next sample page').click()
  await expect(page.locator('.pages small')).toHaveText('1–1 of 1 · 3D range')
  await capture(page, 'visits')
  await expect(page.locator('.results small')).toContainText('Visited')
  await open(page)
  await button(page, 'Local stars').click()
  await expect(sample).toContainText('Local stars')
  await expect(page.locator('.pages small')).toContainText('18000')
  expect(await page.evaluate(() => window.fixture.actions)).toEqual([])
})

test('supersedes delayed samples, recovers from errors and disposes safely', async ({ page }) => {
  const sample = page.locator('.sampleBar')
  await lookup(page, 'hyg/32263')
  await page.evaluate(() => (window.fixture.state.delay = true))
  await lookup(page, 'sun')
  await expect(sample).toContainText('Loading')
  await capture(page, 'loading')
  await expect(page.locator('.review')).toBeDisabled()
  await expect(page.locator('.results button')).toHaveCount(0)
  const old = await page.evaluateHandle(() => window.fixture.deferred()!)
  await open(page)
  await button(page, 'Regions').press('Enter')
  await page.evaluate((late) => {
    window.fixture.finish()
    late()
  }, old)
  await expect(sample).toContainText('Regions')
  await capture(page, 'sparse')
  await open(page)
  await button(page, 'Nearby').click()
  await page.evaluate(() => {
    window.fixture.reject()
    window.fixture.finish()
  })
  await expect(sample).toContainText('Sample unavailable')
  await capture(page, 'rejected')
  await expect(page.locator('.review')).toBeDisabled()
  await page.evaluate(() => (window.fixture.state.throws = true))
  await lookup(page, 'sun')
  await expect(sample).toContainText('Request failed')
  await page.evaluate(() => (window.fixture.state.throws = false))
  await lookup(page, 'hyg/32263')
  await page.evaluate(() => window.fixture.finish())
  await expect(page.locator('strong')).toHaveText('Sirius')
  await lookup(page, 'sun')
  await open(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(1)
  await expect(button(page, 'Browse stars')).toBeFocused()
  await button(page, 'Return to flight').click()
  await page.evaluate(() => window.fixture.finish())
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  expect(await page.evaluate(() => window.fixture.actions)).toEqual([
    { type: 'panel', panel: 'flight' },
  ])
})

test('holds Sirius through Vega switch attempts and releases only on rejection', async ({
  page,
}) => {
  const input = page.getByRole('searchbox')
  await input.fill('Sirius')
  await input.press('Enter')
  await input.fill('Vega')
  const vega = page.locator('.results button').first()
  await expect(vega).toContainText('Vega')
  const box = (await vega.boundingBox())!
  await button(page, 'Review jump').click()
  await expect(button(page, 'Jump anyway')).toHaveAccessibleDescription(/340 kg left.*160 kg short/)
  await button(page, 'Jump anyway').press('Enter')
  await expect(button(page, 'Browse stars')).toBeDisabled()
  await expect(button(page, 'Sol')).toBeDisabled()
  await capture(page, 'pending')
  await page.mouse.click(box.x + 25, box.y + 20)
  await page.keyboard.press('Enter')
  await page.evaluate(() => {
    const f = window.fixture
    for (const s of ['.results button', '.sources', '.confirm'])
      document.querySelector<HTMLButtonElement>(s)!.click()
    f.update([])
    f.refresh()
    f.update()
  })
  await expect(page.locator('strong')).toHaveText('Sirius')
  await expect(page.locator('article [role=status]')).toContainText('Jump requested')
  expect(await page.evaluate(() => window.fixture.state.selected)).toBe('hyg/32263')
  expect(await page.evaluate(() => window.fixture.requests)).toEqual([])
  await page.evaluate(() => {
    window.fixture.quote.blocked = 'Arrival rejected'
    window.fixture.refresh()
  })
  await expect(page.locator('article [role=status]')).toHaveText('Arrival rejected')
  await expect(button(page, 'Browse stars')).toBeEnabled()
  await input.press('Enter')
  await expect(page.locator('strong')).toHaveText('Vega')
  await page.evaluate(() => {
    window.fixture.quote.blocked = null
    window.fixture.refresh()
  })
  await button(page, 'Review jump').click()
  await button(page, 'Cancel').click()
  expect(await page.evaluate(() => window.fixture.actions)).toMatchObject([
    { type: 'jump', star: { id: 'hyg/32263' } },
  ])
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 568 } })
  test('signed cells, empty pages, return and exit while pending', async ({ page }) => {
    const tap = (name: string) => button(page, name).tap()
    const sample = page.locator('.sampleBar')
    await tap('Browse stars')
    await page.getByRole('textbox', { name: 'X', exact: true }).fill('-32768')
    await page.getByRole('textbox', { name: 'Y', exact: true }).fill('0')
    const z = page.getByRole('textbox', { name: 'Z', exact: true })
    await z.fill('32768')
    await tap('Open cell')
    await expect(page.locator('.cell output')).toContainText('whole numbers')
    await expect(z).toBeFocused()
    expect(await page.evaluate(() => window.fixture.requests)).toEqual([])
    await z.fill('32767')
    await capture(page, 'portrait-picker')
    await tap('Open cell')
    await expect(sample).toContainText('Cell -32768, 0, 32767 · Page 1 of 3')
    await tap('Next sample page')
    await expect(sample).toContainText('No matches')
    await capture(page, 'portrait-empty')
    await tap('Next sample page')
    await expect(button(page, 'Next sample page')).toBeDisabled()
    await tap('Previous sample page')
    await tap('Previous sample page')
    await expect(button(page, 'Previous sample page')).toBeDisabled()
    expect(await page.evaluate(() => window.fixture.requests)).toEqual(
      [0, 1, 2, 1, 0].map((page) => ({ kind: 'cell', centre: [-32768, 0, 32767], page })),
    )
    await page.setViewportSize({ width: 568, height: 320 })
    await tap('Browse stars')
    await tap('Regions')
    await capture(page, 'landscape')
    await tap('Browse stars')
    await page.getByLabel('Exact star ID').fill('hyg/32263')
    await tap('Look up')
    await capture(page, 'landscape-route')
    await page.setViewportSize({ width: 390, height: 844 })
    await capture(page, 'portrait-route')
    await tap('Review jump')
    await tap('Cancel')
    await tap('Review jump')
    await tap('Jump anyway')
    await expect(button(page, 'Filter list')).toBeDisabled()
    await expect(button(page, 'Browse stars')).toBeDisabled()
    await tap('Local')
    await page.locator('dialog canvas').tap()
    await expect(page.locator('strong')).toHaveText('Sirius')
    await tap('Return to flight')
    await expect(page.locator('#space')).toBeFocused()
    const actions = await page.evaluate(() => window.fixture.actions)
    expect(actions).toHaveLength(2)
    expect(actions[0]).toMatchObject({ type: 'jump', star: { id: 'hyg/32263' } })
    expect(actions[1]).toEqual({ type: 'panel', panel: 'flight' })
  })
})
