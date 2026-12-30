import { expect, test, type Page } from '@playwright/test'

const url = 'http://127.0.0.1:5173/tools/flight-menu/'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const actions = (page: Page) => page.evaluate(() => window.flightMenu.actions)

async function capture(page: Page, shot: string) {
  if (process.env.PRACTICE_CAPTURE)
    await page.screenshot({
      path: `artifacts/expansion/landing/start/${test.info().project.name}-${shot}.png`,
    })
}

test('a Moon approach needs explicit confirmation and does not replace the selected orbit', async ({
  page,
}) => {
  await page.goto(url)
  await button(page, 'New flight').click()
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await page.getByRole('radio', { name: 'Saturn' }).check()
  await page.getByLabel('Seed', { exact: true }).fill('596')
  await button(page, 'Landing').press('Enter')
  const world = page.getByRole('combobox', { name: 'World' })
  await expect(world).toHaveValue('moon')
  const options = await world.locator('option').allTextContents()
  expect(options.slice(0, 3)).toEqual(['Moon', 'Earth', 'Mars'])
  expect(options).toContain('Titan')
  expect(options).not.toContain('Jupiter')
  expect(options).not.toContain('Phobos')
  await button(page, 'Reroll seed').press('Tab')
  await expect(world).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('radio', { name: 'Sunlit site' })).toBeFocused()
  await page.keyboard.press('Tab')
  const start = button(page, 'Practice landing')
  await expect(start).toBeFocused()
  await capture(page, 'moon')
  await start.press('Enter')
  const review = page.getByRole('alertdialog')
  await expect(review).toHaveAccessibleName('Practice landing on Moon?')
  await expect(review).toHaveAccessibleDescription(
    /Sandbox · Seed 596.*Sunlit site.*Replacing · Sandbox.*You’ll leave Exploration · Earth\. These flights save separately\./,
  )
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(start).toBeFocused()
  expect(await actions(page)).toEqual([])
  await start.click()
  await button(page, 'Start flight').click()
  await button(page, 'New flight').click()
  await expect(page.getByRole('radio', { name: 'Saturn' })).toBeChecked()
  await page.locator('[data-mode=sandbox]').click()
  await button(page, 'Start flight').click()
  expect(await actions(page)).toEqual([
    { type: 'new', mode: 'sandbox', seed: 596, approach: { bodyId: 'moon', site: null } },
    { type: 'new', mode: 'sandbox', seed: 596, orbit: 'saturn' },
  ])
})

test('invalid sites, stale confirmations and a busy menu cannot start a flight', async ({
  page,
}) => {
  await page.goto(url)
  await button(page, 'Landing').click()
  const start = button(page, 'Practice landing')
  const seed = page.getByLabel('Seed', { exact: true })
  await seed.fill('1e3')
  await expect(start).toBeDisabled()
  await seed.fill('0')
  await page.getByRole('radio', { name: 'Sunlit site' }).press('ArrowRight')
  const lat = page.getByLabel('Latitude (°)')
  const lon = page.getByLabel('Longitude (°)')
  await expect(start).toBeDisabled()
  await lon.fill('180')
  for (const bad of ['0x12', '91', '-90.1', 'Infinity', '1e1', ' ']) {
    await lat.fill(bad)
    await expect(start).toBeDisabled()
  }
  await lat.fill('-90')
  await lon.fill('-180.1')
  await expect(start).toBeDisabled()
  await lon.fill('-180')
  await start.click()
  await page.evaluate(() => window.flightMenu.update({ busy: true }))
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('combobox')).toBeDisabled()
  await expect(start).toBeDisabled()
  await page.evaluate(() => window.flightMenu.update({ busy: false }))
  await start.click()
  await page.evaluate(() => window.flightMenu.update({ seed: 123 }))
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'Sunlit site' })).toBeChecked()
  expect(await actions(page)).toEqual([])
})

test.describe('compact landing controls', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('choose dry Earth or signed coordinates and review them by touch', async ({ page }) => {
    await page.goto(url)
    await button(page, 'Landing').tap()
    const world = page.getByRole('combobox')
    await world.selectOption('earth')
    await expect(page.locator('.tip')).toContainText(/dry land.*120 km/)
    await capture(page, 'phone-earth')
    await world.selectOption('mars')
    await page.getByRole('radio', { name: 'Coordinates' }).tap()
    await page.getByLabel('Latitude (°)').fill('-4.5895')
    await page.getByLabel('Longitude (°)').fill('137.4417')
    const start = button(page, 'Practice landing')
    await start.scrollIntoViewIfNeeded()
    const controls = page.locator('.practice :is(input, select, button):visible')
    const sizes = await controls.evaluateAll((nodes) =>
      nodes.map((n) => {
        const { width, height } = n.getBoundingClientRect()
        return Math.min(width, height)
      }),
    )
    expect(sizes).toHaveLength(6)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44)
    expect(
      await page.locator('.flight-menu').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true)
    await capture(page, 'phone-mars')
    await start.tap()
    const review = page.getByRole('alertdialog')
    await expect(review).toHaveAccessibleName('Practice landing on Mars?')
    await expect(review).toHaveAccessibleDescription(
      /Latitude -4.5895° · Longitude 137.4417°.*Replacing · Sandbox/,
    )
    await capture(page, 'phone-confirm')
    await button(page, 'Start flight').tap()
    expect(await actions(page)).toEqual([
      {
        type: 'new',
        mode: 'sandbox',
        seed: 4294967295,
        approach: { bodyId: 'mars', site: { latitude: -4.5895, longitude: 137.4417 } },
      },
    ])
  })
})
