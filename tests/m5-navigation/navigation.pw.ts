import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const atlas = (page: Page) => page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
const details = (page: Page) => page.getByRole('dialog', { name: 'Star details', exact: true })

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await expect(page.locator('#space')).toBeFocused()
})

async function capture(page: Page, name: string) {
  const dialog = atlas(page)
  await expect(dialog.locator('canvas')).toBeInViewport({ ratio: 0.99 })
  const layout = await dialog.evaluate((root) => {
    const nodes = [root, ...root.querySelectorAll('aside, section, header, nav, .actions')]
    const overflow = nodes.filter((el) => el.scrollWidth > el.clientWidth + 1)
    return overflow.map((el) => el.className || el.tagName)
  })
  expect(layout).toEqual([])
  for (const action of ['Galaxy', 'Explore regions', 'Star details', 'Review jump']) {
    const control = button(page, action)
    await expect(control).toBeInViewport({ ratio: 0.99 })
    const bounds = await control.boundingBox()
    expect(bounds!.height).toBeGreaterThanOrEqual(44)
    expect(bounds!.width).toBeGreaterThanOrEqual(44)
  }
  await page.screenshot({ path: test.info().outputPath(name + '.png') })
}

test('keyboard can inspect home and observation-only stars without requesting travel', async ({
  page,
}) => {
  await page.keyboard.press('g')
  const inspect = button(page, 'Star details')
  await expect(inspect).toBeEnabled()
  await inspect.press('Enter')
  await expect(details(page).locator('.starAddress')).toHaveText('sun')
  await page.keyboard.press('Escape')
  await expect(inspect).toBeFocused()
  await button(page, 'Galaxy').press('Enter')
  await expect(atlas(page).locator('.sampleBar b')).toHaveText('Local stars')
  await button(page, 'Explore regions').press('Enter')
  await expect(atlas(page).locator('.sampleBar span')).toHaveText(/^[1-9]\d* stars · .* regions$/)
  await expect(button(page, 'Galaxy')).toHaveAttribute('aria-pressed', 'true')
  await expect(atlas(page).locator('.identity small')).toHaveText('sun · Here')
  await expect(atlas(page).locator('.results button').first()).toBeVisible()
  // Wait for the asynchronous field of light, beyond the sparse points and grid.
  await expect
    .poll(() =>
      atlas(page)
        .locator('canvas')
        .evaluate((canvas: HTMLCanvasElement) => {
          const { width, height } = canvas
          const side = Math.floor(Math.min(width, height) / 2)
          const pixels = canvas
            .getContext('2d')!
            .getImageData((width - side) / 2, (height - side) / 2, side, side).data
          let lit = 0
          for (let i = 1; i < pixels.length; i += 4) if (pixels[i]! > 24) lit++
          return lit / (side * side)
        }),
    )
    .toBeGreaterThan(0.15)
  await capture(page, 'galaxy')
  await button(page, 'Browse stars').press('Enter')
  await page.getByLabel('Exact star ID').fill('hyg/71456')
  await button(page, 'Look up').press('Enter')
  await expect(atlas(page).locator('article [role=status]')).toContainText('observation only')
  await expect(button(page, 'Review jump')).toBeDisabled()
  await inspect.press('Space')
  await expect(details(page).locator('.starAddress')).toHaveText('hyg/71456')
  await button(page, 'Back to atlas').press('Enter')
  await expect(inspect).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(atlas(page)).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('find a pair without an address, rotate, choose a different pair and cancel travel', async ({
    page,
  }) => {
    const tap = (name: string) => button(page, name).tap()
    await tap('Flights')
    await tap('New & saved flights')
    await tap('New flight')
    await page.getByLabel('Seed', { exact: true }).fill('0')
    await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
    await page.getByRole('button', { name: /^Sandbox/ }).tap()
    await tap('Start flight')
    await expect(page.locator('#space')).toBeFocused()
    await page.getByRole('button', { name: 'Open map' }).tap()
    await page.getByRole('button', { name: /^Galaxy/ }).tap()
    await tap('Browse stars')
    await tap('Binary stars')
    const id = atlas(page).locator('.identity small')
    await expect(id).toContainText('gen/1/0,10,0/1 · Binary')
    await expect(button(page, 'Review jump')).toBeEnabled()
    await capture(page, 'first-pair')
    await tap('Star details')
    await expect(details(page).getByRole('slider', { name: 'Binary orbit phase' })).toBeVisible()
    await tap('Back to atlas')
    await expect(button(page, 'Star details')).toBeFocused()
    await page.setViewportSize({ width: 844, height: 390 })
    await tap('Filter list')
    const other = 'gen/1/11,0,1/1'
    await page.getByRole('searchbox').fill(other)
    await atlas(page)
      .locator('.results button[data-id="' + other + '"]')
      .tap()
    await expect(id).toContainText(other)
    await expect(button(page, 'Review jump')).toBeEnabled()
    await capture(page, 'other-pair')
    await tap('Review jump')
    await tap('Cancel')
    await expect(id).toContainText(other)
    await expect(atlas(page).locator('.epoch span').first()).toHaveText('From Sol')
    await tap('Return to flight')
    await expect(page.locator('#space')).toBeFocused()
  })
})
