import { expect, test, type Page, type Locator } from '@playwright/test'
import type { Shutter } from '../../tools/shutter/fixture'

declare global {
  interface Window {
    shutter: Shutter
  }
}
const url = 'http://127.0.0.1:5173/tools/shutter/'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const events = (page: Page) => page.evaluate(() => window.shutter.events)
const publish = (page: Page, kind = 'valid') =>
  page.evaluate((k) => window.shutter.publish(k), kind)
async function open(page: Page) {
  await button(page, 'Flights').click()
  await button(page, 'Photograph').click()
}
async function returned(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.lessonStart')).toBeVisible()
  await page.keyboard.down('w')
  expect(await page.evaluate(() => window.shutter.keys())).toBe(1)
  await page.keyboard.up('w')
}

test('Photograph requires journeys and the callback', async ({ page }) => {
  await page.goto(url + '?off')
  await button(page, 'Flights').click()
  await expect(page.locator('.choices button')).toHaveText([
    'New & saved flights',
    'Flight journal',
    'Upgrades',
  ])
  await page.goto(url + '?isolated')
  await expect(page.locator('.lessonStart')).toBeVisible()
  await expect(page.locator('.flights')).toHaveCount(0)
})

test('keyboard repeats never capture or download implicitly, Escape exits while busy', async ({
  page,
}) => {
  await page.goto(url)
  const flights = button(page, 'Flights')
  await expect(page.locator('#space')).toBeFocused()
  await page.keyboard.down('w')
  expect(await page.evaluate(() => window.shutter.keys())).toBe(1)
  await flights.click()
  await page.keyboard.up('w')
  expect(await page.evaluate(() => window.shutter.keys())).toBe(0)
  await page.keyboard.press('p')
  await expect(button(page, 'Photograph')).toBeFocused()
  async function repeat() {
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
  }
  await repeat()
  await expect(button(page, 'Capture')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Capturing')
  await page.keyboard.press('w')
  expect(await page.evaluate(() => window.shutter.keys())).toBe(0)
  await publish(page)
  await expect(button(page, 'Retake')).toBeFocused()
  await expect(button(page, 'Download PNG')).toBeEnabled()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Download PNG')).toBeFocused()
  const metrics = await page.evaluate(() => window.shutter.measure())
  if (process.env.SHUTTER_CAPTURE) console.log('Shutter', test.info().project.name, metrics)
  expect(metrics.previews).toBe(1)
  await expect(button(page, 'Download PNG')).toBeFocused()
  expect(await events(page)).toEqual(['open', 'capture'])
  await repeat()
  await page.keyboard.press('Shift+Tab')
  await repeat()
  await expect(page.locator('dialog img')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await returned(page)
  expect(await events(page)).toEqual(['open', 'capture', 'download', 'capture', 'close'])
})

test('invalid and superseded images, hidden previews and stale buttons cannot download', async ({
  page,
}) => {
  await page.goto(url)
  await open(page)
  const save = button(page, 'Download PNG')
  for (const kind of ['missing', 'wrong', 'revoked']) {
    await publish(page, kind)
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('Preview unavailable')
    await expect(save).toBeDisabled()
    await expect(page.locator('dialog img')).toHaveCount(0)
  }
  await page.evaluate(() => {
    window.shutter.publish()
    window.shutter.publish('error')
  })
  await expect(save).toBeDisabled()
  await publish(page)
  await expect(save).toBeEnabled()
  await save.evaluate((el: HTMLButtonElement) => {
    const img = document.querySelector('dialog img')!
    img.setAttribute('hidden', '')
    el.click()
    img.removeAttribute('hidden')
    window.shutter.publish()
    el.click()
    img.dispatchEvent(new Event('load'))
  })
  await expect(save).toBeEnabled()
  const pos = await point(save, 1)
  await page.mouse.move(pos.x, pos.y)
  await page.mouse.down()
  await publish(page)
  await expect(save).toBeEnabled()
  await page.mouse.up()
  expect(await page.evaluate(() => window.shutter.stats())).toEqual({
    open: true,
    previews: 3,
    failures: 3,
  })
  await button(page, 'Retake').click()
  await page.evaluate(() => {
    window.shutter.publish()
    document.querySelector<HTMLButtonElement>('dialog header button')!.click()
  })
  await returned(page)
  expect(await events(page)).toEqual(['open', 'capture', 'close'])
})

async function point(locator: Locator, id: number) {
  const { x, y, width, height } = (await locator.boundingBox())!
  return { id, x: x + width / 2, y: y + height / 2 }
}
test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('held throttle and multi-touch cannot trigger a photograph or download', async ({
    page,
    browserName,
  }) => {
    await page.goto(url)
    await button(page, 'Controls').tap()
    const throttle = page.getByRole('button', { name: /^Thrust/ })
    if (browserName === 'webkit') {
      await throttle.hover()
      await page.mouse.down()
      await expect(page.locator('.held')).toHaveCount(1)
      await button(page, 'Flights').tap()
      await page.mouse.up()
      await expect(page.locator('.held')).toHaveCount(0)
      await button(page, 'Photograph').tap()
      await button(page, 'Close').tap()
      await returned(page)
      expect(await events(page)).toEqual([
        { type: 'control', axis: 'throttle', value: 1 },
        { type: 'control', axis: 'throttle', value: 0 },
        'open',
        'close',
      ])
      return
    }
    const cdp = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchEnd' | 'touchCancel',
      ...touchPoints: Awaited<ReturnType<typeof point>>[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const thrust = await point(throttle, 1)
    const flights = await point(button(page, 'Flights'), 2)
    await touch('touchStart', thrust)
    await touch('touchStart', thrust, flights)
    await expect(page.locator('.held')).toHaveCount(1)
    await touch('touchEnd', flights)
    await expect(page.locator('.held')).toHaveCount(0)
    await touch('touchEnd', thrust)
    await button(page, 'Photograph').tap()
    for (const name of ['Capture', 'Download PNG']) {
      const action = button(page, name)
      await expect(action).toBeEnabled()
      const key = await point(action, 1)
      const other = { id: 2, x: 100, y: 130 }
      for (const [first, second] of [
        [key, other],
        [other, key],
      ] as const) {
        for (const end of ['cancel', 'first', 'last']) {
          await touch('touchStart', first)
          await touch('touchStart', first, second)
          if (end === 'cancel') await touch('touchCancel')
          else {
            await touch('touchEnd', end === 'first' ? first : second)
            await touch('touchEnd', end === 'first' ? second : first)
          }
          await expect(action).toBeEnabled()
        }
      }
      await action.tap()
      if (name === 'Download PNG') await action.dispatchEvent('click', { detail: 1 })
      if (name === 'Capture') await publish(page)
    }
    await button(page, 'Close').tap()
    await returned(page)
    expect(await events(page)).toEqual([
      { type: 'control', axis: 'throttle', value: 1 },
      { type: 'control', axis: 'throttle', value: 0 },
      'open',
      'capture',
      'download',
      'close',
    ])
  })

  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [768, 1024],
    [1440, 900],
  ] as const) {
    test(`review the exact PNG at ${width}×${height}`, async ({ page }, info) => {
      const errors: string[] = []
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('download', () => errors.push('automatic download'))
      await page.setViewportSize({ width, height })
      for (const safe of [false, true]) {
        await page.emulateMedia({ reducedMotion: safe ? 'reduce' : 'no-preference' })
        await page.goto(url + (safe ? '?safe' : ''))
        await button(page, 'Flights').tap()
        if (process.env.SHUTTER_CAPTURE && safe)
          await page.screenshot({
            path: `artifacts/w8/shutter/screens/${info.project.name}-${width}-flights.png`,
          })
        await button(page, 'Photograph').tap()
        const dialog = page.getByRole('dialog', { name: 'Photograph' })
        const check = async (phase: string) => {
          await expect(dialog).toBeVisible()
          const layout = await dialog.evaluate((el) => {
            const rows = Array.from(el.querySelectorAll('button,img,[role=status]'))
            return rows.map((row) => {
              const { x, y, width: w, height: h } = row.getBoundingClientRect()
              return {
                w,
                h,
                inside: x >= 0 && y >= 0 && x + w <= innerWidth && y + h <= innerHeight,
                hit: row.contains(document.elementFromPoint(x + w / 2, y + h / 2)),
                tag: row.tagName,
              }
            })
          })
          for (const row of layout) {
            expect(row.inside && row.hit, JSON.stringify(row)).toBe(true)
            if (row.tag === 'BUTTON') expect(Math.min(row.w, row.h)).toBeGreaterThanOrEqual(44)
          }
          if (process.env.SHUTTER_CAPTURE) {
            const id = [info.project.name, width, height, safe ? 'safe' : 'standard', phase].join(
              '-',
            )
            console.log(id, JSON.stringify(layout))
            await page.screenshot({ path: 'artifacts/w8/shutter/screens/' + id + '.png' })
          }
        }
        await expect(dialog).toContainText('Cockpit instruments')
        await expect(button(page, 'Capture')).toBeFocused()
        await check('ready')
        const shutter = await point(button(page, 'Capture'), 1)
        await button(page, 'Capture').tap()
        await check('busy')
        await publish(page, 'error')
        await expect(dialog).toContainText('Camera unavailable')
        await check('error')
        await button(page, 'Try again').tap()
        await expect(dialog.getByRole('status')).toContainText('Capturing')
        await publish(page)
        const save = button(page, 'Download PNG')
        await expect(save).toBeEnabled()
        await expect(button(page, 'Retake')).toBeFocused()
        await expect(dialog.getByRole('status')).toContainText('1280 × 720 px')
        expect(
          await dialog
            .locator('img')
            .evaluate((img: HTMLImageElement) => img.currentSrc === window.shutter.url),
        ).toBe(true)
        await check('preview')
        expect(
          await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.textContent, shutter),
        ).toBe('Retake')
        await save.tap()
        await button(page, 'Retake').tap()
        await button(page, 'Close').tap()
        await returned(page)
        expect(await events(page)).toEqual([
          'open',
          'capture',
          'capture',
          'download',
          'capture',
          'close',
        ])
      }
      expect(errors).toEqual([])
    })
  }
})
