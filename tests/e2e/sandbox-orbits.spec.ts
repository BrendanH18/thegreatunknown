import { expect, test, type Page } from '@playwright/test'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function saturn(page: Page, target: string) {
  await expect(page.getByRole('dialog', { name: 'Flight menu' })).toBeHidden(ready)
  await expect(page.locator('#space')).toBeFocused(ready)
  await expect(page.locator('.flight .state small:first-child')).toHaveText('Saturn')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription(target)
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await expect(page.locator('.factor')).toHaveText('1×')
  // A restored target can be correct while the normal chase camera
  // points at empty space. Look for the illuminated globe above the
  // ship, clear of the instruments and the optional sound prompt.
  const { width, height } = page.viewportSize()!
  const clip = {
    x: Math.floor(width * (width > height ? 0.6 : 0.35)),
    y: Math.floor(height * 0.36),
    width: Math.floor(width * 0.22),
    height: Math.floor(height * 0.08),
  }
  const image = await page.screenshot({ clip })
  const lit = await page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(32, 16).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, 32, 16)
    bitmap.close()
    const { data } = ctx.getImageData(0, 0, 32, 16)
    let pixels = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 90 && data[i + 1]! > 75) pixels++
    }
    return pixels / (32 * 16)
  }, image.toString('base64'))
  expect(lit, 'Saturn out of view').toBeGreaterThan(0.35)
}

test('a new Saturn Sandbox keeps its orbit and chosen target across a fresh session', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  const watch = (p: Page) => p.on('pageerror', (error) => errors.push(error.message))
  watch(page)
  await page.setViewportSize({ width: 920, height: 620 })
  // Keep the full flight and HUD but limit software rendering work in CI.
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
  await page.goto('/play')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  const choose = (name: string) => button(page, name).click()
  await choose('Flights')
  await choose('New & saved flights')
  await choose('New flight')
  const orbit = (name: string) => page.getByRole('radio', { name, exact: true })
  const start = page.locator('.launch[data-mode=sandbox]')
  const review = page.getByRole('alertdialog')
  await expect(orbit('Earth')).toBeChecked()
  await expect(start).toHaveAccessibleName(/^Sandbox · Earth/)
  await expect(orbit('Moon')).toBeEnabled()
  await expect(orbit('Jupiter')).toBeEnabled()
  await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('42')
  await orbit('Mars').check()
  await start.click()
  await expect(review).toHaveAccessibleName('Start Sandbox · Mars?')
  await choose('Cancel')
  await expect(page.getByRole('heading', { name: 'Sol Campaign' })).toBeVisible()
  await orbit('Saturn').check()
  await expect(start).toHaveAccessibleName(/^Sandbox · Saturn/)
  await start.click()
  await expect(review).toHaveAccessibleName('Start Sandbox · Saturn?')
  await expect(review).toContainText('Seed 42')
  await choose('Start flight')
  await saturn(page, 'Saturn')

  // A restored target must be independent of the ship's orbital primary.
  await choose('Select target')
  await choose('Titan')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Titan')
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Save flight')
  await expect(page.locator('.flight-menu .notice')).toContainText(
    'Flight saved on this device · Rev 1',
    ready,
  )
  const storageState = await page.context().storageState({ indexedDB: true })
  const url = page.url()
  await page.close()

  const phone = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    const restored = await phone.newPage()
    watch(restored)
    await restored.goto(url)
    await expect(button(restored, 'Select target')).toHaveAccessibleDescription('Earth', ready)
    const tap = (name: string) => button(restored, name).tap()
    await tap('Flights')
    await tap('New & saved flights')
    await tap('Load Sandbox')
    await expect(restored.getByRole('alertdialog')).toContainText('Seed 42 · Rev 1')
    await tap('Load flight')
    await saturn(restored, 'Titan')
    await restored.keyboard.down('Space')
    await expect(restored.locator('.mass')).not.toHaveText('18000 kg')
    await restored.keyboard.up('Space')
    await expect(restored.locator('.thrust')).toHaveText('0%')
    await tap('Flights')
    await tap('New & saved flights')
    await tap('Service')
    await tap('Refuel')
    await tap('Confirm service')
    await saturn(restored, 'Titan')
    await tap('Select target')
    await tap('Saturn')
    await expect(button(restored, 'Select target')).toHaveAccessibleDescription('Saturn')
    expect(errors).toEqual([])
  } finally {
    await phone.close()
  }
})
