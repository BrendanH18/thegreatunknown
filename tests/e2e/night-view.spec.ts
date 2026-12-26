import { expect, test, type Page } from '@playwright/test'
import { open } from './lowDetail'

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true })

// One capture and count can take five seconds on a CI runner.
const drawn = (page: Page) => expect.poll(() => relief(page), { timeout: 30_000 })

/** Share of a patch of open ground drawn in the night view's blue green. */
async function relief(page: Page) {
  const image = await page.screenshot({ clip: { x: 900, y: 480, width: 320, height: 160 } })
  return page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(64, 32).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, 64, 32)
    bitmap.close()
    const { data } = ctx.getImageData(0, 0, 64, 32)
    let pixels = 0
    for (let i = 0; i < data.length; i += 4) if (data[i + 2]! > data[i]! + 12) pixels++
    return pixels / (64 * 32)
  }, image.toString('base64'))
}

test('the night view reveals dark ground and stays out of photographs', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, '/play?seed=1&body=mercury&lat=0&lon=160')
  const night = button(page, 'Night view')
  await expect(night).toBeVisible({ timeout: 60_000 })
  await expect(night).toHaveAttribute('aria-pressed', 'false')
  expect(await relief(page)).toBeLessThan(0.02)
  await night.click()
  const active = button(page, /^Night 5\sm$/)
  await expect(active).toHaveAttribute('aria-pressed', 'true')
  await expect(active).toHaveAccessibleDescription('Range rings every 5 metres')
  await drawn(page).toBeGreaterThan(0.9)

  await page.keyboard.press('b')
  await expect(button(page, 'Capture')).toBeFocused()
  await drawn(page).toBeLessThan(0.02)
  await button(page, 'Close').click()
  await drawn(page).toBeGreaterThan(0.9)

  await page.keyboard.press('Escape')
  await expect(active).toBeHidden()
  await drawn(page).toBeGreaterThan(0.9)
  await page.keyboard.press('Escape')

  await active.click()
  await expect(night).toHaveAttribute('aria-pressed', 'false')
  await drawn(page).toBeLessThan(0.02)
})
