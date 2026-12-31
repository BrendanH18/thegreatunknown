import { expect, test, type Page } from '@playwright/test'
import { open } from './lowDetail'

const key = 'thegreatunknown.settings.v1'

test('a flight-only setting survives the next edit when storage recovers', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page)
  await page.locator('.settings').click()
  const release = await page.evaluateHandle((settings) => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === settings) throw new DOMException('Blocked', 'SecurityError')
      set.call(this, key, value)
    }
    return () => {
      Storage.prototype.setItem = set
    }
  }, key)
  const palette = page.getByRole('switch', { name: 'Colour-safe palette' })
  await palette.click()
  await expect(palette).toBeChecked()
  await release.evaluate((unblock) => unblock())
  await page.getByRole('switch', { name: /Speech subtitles/ }).click()
  await expect(palette).toBeChecked()
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key)).toMatchObject({
    palette: 'colorblind',
    subtitles: false,
  })
})

test('compact flight uses Low maps while saving the preferred preset and explicit FOV', async ({
  page,
}, info) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(key, JSON.stringify({ preset: 'high', fov: 70 }))
  }, key)
  const days: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/worlds/earth/day-')) days.push(request.url())
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(page.getByRole('img', { name: 'Spaceflight view' })).toBeFocused()
  await page.keyboard.press(',')
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog.locator('[name=fov]')).toHaveValue('70')
  await expect(dialog.locator('[value=high]')).toBeChecked()
  for (const name of ['Low', 'Medium', 'High', 'Ultra'])
    await expect(dialog.getByRole('radio', { name, exact: true })).toHaveValue(name.toLowerCase())
  await expect(dialog.getByRole('status')).toContainText('Low active')
  const subtitles = dialog.getByRole('switch', {
    name: 'Speech subtitles When dialogue is available',
  })
  await expect(subtitles).toBeChecked()
  await expect(dialog).not.toContainText('This flight has no speech')
  await subtitles.click()
  const stored = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as unknown, key)
  await expect.poll(stored).toMatchObject({ preset: 'high', fov: 70, subtitles: false })
  await dialog.getByRole('radio', { name: 'Medium', exact: true }).check()
  await expect.poll(stored).toMatchObject({ preset: 'medium', fov: 70, subtitles: false })
  await page.screenshot({ path: info.outputPath('compact-preference.png') })
  await page.reload()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await page.keyboard.press(',')
  await expect(dialog.locator('[value=medium]')).toBeChecked()
  await expect(subtitles).not.toBeChecked()
  await expect(dialog.locator('[name=fov]')).toHaveValue('70')
  expect(days.length).toBeGreaterThan(0)
  expect(days.every((url) => url.endsWith('/day-4096.webp'))).toBe(true)
})

test('a fresh profile starts with the same vertical FOV as the lab', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 740, height: 520 })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await page.keyboard.press(',')
  await expect(page.locator('dialog [name=fov]')).toHaveValue('51')
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBeNull()
})

test('two tabs keep independent preference changes and key swaps', async ({ page, context }) => {
  test.setTimeout(90_000)
  await open(page)
  await page.locator('.settings').click()
  const other = await context.newPage()
  await other.goto('/play?mode=sandbox')
  await other.locator('.settings').click()
  const swap = async (tab: Page, first: RegExp, second: RegExp) => {
    const settings = tab.getByRole('dialog', { name: 'Settings' })
    const button = (name: string | RegExp) => settings.getByRole('button', { name })
    await button('Key bindings').click()
    await button(first).click()
    await button(second).click()
    await button('Swap').click()
  }
  await other.getByRole('switch', { name: 'Colour-safe palette' }).click()
  await other.getByRole('switch', { name: 'Reduce motion' }).click()
  await swap(other, /^Scan,/, /^Collect,/)
  await other.close()
  await page.getByRole('switch', { name: /Speech subtitles/ }).click()
  await swap(page, /^Pitch up,/, /^Pitch down,/)
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('thegreatunknown.settings.v1')!)),
  ).toMatchObject({
    palette: 'colorblind',
    reducedMotion: true,
    subtitles: false,
    bindings: { pitchUp: 'KeyS', pitchDown: 'KeyW', scan: 'KeyC', collect: 'KeyF' },
  })
  await expect(page.getByRole('button', { name: 'Scan, C' })).toBeVisible()
})
