import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { flightStorage } from '../e2e/flightStorage'
import { button, flight, listen, signal, states, touchTarget } from '../m6-sound/listen'

declare global {
  interface Window {
    original?: { url: string; png: Blob }
  }
}

async function record(page: Page, stage: string) {
  const frame = await page.locator('#space').evaluate((c: HTMLCanvasElement) => ({
    backend: c.dataset.backend,
    pixels: [c.width, c.height],
    dpr: devicePixelRatio,
    settings: localStorage.getItem('thegreatunknown.settings.v1'),
  }))
  console.log(stage, page.viewportSize(), frame)
  await page.screenshot({ path: test.info().outputPath(stage + '.png') })
}

test('flight sound pauses for the Observatory and survives the return without a second device', async ({
  page,
}) => {
  await listen(page)
  const sound = await flight(page)
  const enable = button(page, 'Enable sound')
  await enable.evaluate((el: HTMLButtonElement) => el.click())
  expect(await states(page)).toEqual([])
  await enable.press('Enter')
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await signal(page, 'orbit', true)
  await record(page, 'before')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await signal(page, 'manual pause', false)
  await button(page, 'Flights').click()
  await button(page, 'Observatory').click()
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  await expect(deck).toHaveAttribute('data-target', 'hole')
  await signal(page, 'black hole', false)
  await record(page, 'observatory')
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('Paused')
  await signal(page, 'returned paused', false)
  await page.keyboard.press('Escape')
  await signal(page, 'resumed', true)
  await record(page, 'after')
  // Emulate a device suspend while the tab remains in the foreground.
  await page.evaluate(() => window.devices[0]!.suspend())
  await expect(sound).toHaveAttribute('data-phase', 'interrupted')
  await page.evaluate(() => window.devices[0]!.resume())
  await signal(page, 'device running without consent', false)
  await button(page, 'Resume sound').click()
  await signal(page, 'explicit resume', true)
  expect(await states(page)).toEqual(['running'])
  await button(page, 'Mute').click()
  await expect.poll(() => states(page)).toEqual(['closed'])
})

test('settings change actual flight resolution and the inspected original is the exact download', async ({
  page,
}, info) => {
  // The production CSP permits blob images but blocks fetch(blobURL).
  // Observe the original object at publication without replacing the PNG.
  await page.addInitScript(() => {
    const publish = URL.createObjectURL
    URL.createObjectURL = (source) => {
      const url = publish(source)
      if (source instanceof Blob && source.type === 'image/png')
        window.original = { url, png: source }
      return url
    }
  })
  await page.goto('/play?mode=sol')
  const canvas = page.locator('#space')
  await expect(canvas).toBeFocused({ timeout: 60_000 })
  await page.keyboard.press(',')
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('radio', { name: 'medium' }).check()
  await settings.getByRole('slider', { name: 'Render scale' }).press('ArrowRight')
  await settings.getByRole('slider', { name: 'Vertical FOV' }).press('ArrowRight')
  await expect(settings.locator('#flight-resolution')).toHaveText('1075 × 672 px')
  await expect(settings.locator('input[name=fov]')).toHaveAttribute('aria-valuetext', '52°')
  await record(page, 'resolution')
  await button(page, 'Done').click()
  await expect(canvas).toBeFocused()
  const photo = page.getByRole('dialog', { name: 'Photograph' })
  await button(page, 'Flights').click()
  await button(page, 'Photograph').click()
  await expect(photo.getByRole('button', { name: 'Capture' })).toBeFocused()
  await page.keyboard.press('Enter')
  const download = photo.getByRole('button', { name: 'Download PNG' })
  await expect(download).toBeEnabled({ timeout: 30_000 })
  await record(page, 'fit')
  const image = photo.locator('img')
  const sha = await image.evaluate(async (img: HTMLImageElement) => {
    if (!window.original || window.original.url !== img.currentSrc) throw Error('Wrong preview')
    const bytes = await window.original.png.arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
  })
  await button(page, 'Actual size').click()
  await expect(image).toHaveCSS('width', '1075px')
  await expect(image).toHaveCSS('height', '672px')
  const region = photo.getByRole('region')
  await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await region.press('Home')
  await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBe(0)
  await record(page, 'original')
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  const path = info.outputPath('clean.png')
  await file.saveAs(path)
  const png = await readFile(path)
  expect(createHash('sha256').update(png).digest('hex')).toBe(sha)
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1075, 672])
  console.log('Downloaded PNG', png.length, sha)
  await expect(photo.getByRole('status')).toContainText('Download requested')
  await page.setViewportSize({ width: 960, height: 600 })
  await expect(download).toBeDisabled()
  await expect(photo.getByRole('status')).toContainText('1008 × 630 px')
  await expect(image).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(canvas).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('1×')
})

test.describe('compact pilot', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })

  test('switches, remapped view and a gamepad that must centre after settings', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const pad = {
        id: 'simulated',
        index: 0,
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
      }
      Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    })
    const trigger = (value: number) =>
      page.evaluate((v) => {
        Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { value: v, pressed: v > 0.5 })
      }, value)
    await page.goto('/play?mode=sol')
    const view = page.locator('#space')
    await expect(view).toBeFocused({ timeout: 60_000 })
    await button(page, 'Settings').tap()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    const reduce = settings.getByRole('switch', { name: 'Reduce motion' })
    await expect(reduce).toBeChecked()
    await reduce.tap()
    await settings.getByRole('switch', { name: 'Colour-safe palette' }).tap()
    await settings.getByRole('switch', { name: 'Speech subtitles' }).tap()
    await expect(settings).toHaveClass(/safe/)
    await record(page, 'preferences')
    await button(page, 'Key bindings').tap()
    await button(page, 'Change view, V').tap()
    await page.keyboard.press('f')
    await button(page, 'Cancel').tap()
    await button(page, 'Change view, V').tap()
    await page.keyboard.press('f')
    await button(page, 'Swap').tap()
    await expect(button(page, 'Change view, F')).toBeFocused()
    await record(page, 'bindings')
    await button(page, 'Gamepad').tap()
    const pad = settings.getByRole('region', { name: 'Standard gamepad' })
    await expect(pad).toContainText('Standard gamepad ready')
    await touchTarget(button(page, 'Gamepad'))
    await record(page, 'pad')
    await trigger(1)
    await expect(pad).toContainText('release/centre button 7')
    await button(page, 'Done').tap()
    await expect(view).toBeFocused()
    await page.keyboard.press('Backquote')
    const stats = page.locator('pre.telemetry')
    await expect(stats).toContainText('0 release/centre button 7')
    await expect(page.locator('.thrust')).toHaveText('0%')
    await trigger(0)
    await expect(stats).toContainText('padStatus ready')
    await trigger(1)
    await expect(page.locator('.thrust')).toHaveText('100%')
    await trigger(0)
    await expect(page.locator('.thrust')).toHaveText('0%')
    // Thrust makes a recovery copy eligible. Wait for it to land so the
    // reload always offers it.
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    await expect
      .poll(async () => (await flightStorage(page, 'sol'))?.auto)
      .toMatchObject({ mode: 'sol' })
    page.on('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await button(page, 'Recover Sol Campaign').tap()
    await expect(view).toBeFocused({ timeout: 60_000 })
    await page.keyboard.press('f')
    await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
    await page.keyboard.press(',')
    await expect(reduce).not.toBeChecked()
    await expect(settings.getByRole('switch', { name: 'Colour-safe palette' })).toBeChecked()
    await expect(settings.getByRole('switch', { name: 'Speech subtitles' })).not.toBeChecked()
  })
})
