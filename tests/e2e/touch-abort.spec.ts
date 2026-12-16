import { expect, test, type Locator, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

const url = 'http://127.0.0.1:5173/tools/'
const capture = process.env.ABORT_CAPTURE
const abort = { type: 'abortBurn' }
const thrust = { type: 'control', axis: 'throttle', value: 1 }
const cut = { ...thrust, value: 0 }
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

async function point(button: Locator, id: number) {
  const b = (await button.boundingBox())!
  return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
type Contact = Awaited<ReturnType<typeof point>>
async function contacts(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    ...touchPoints: Contact[]
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
}

async function save(page: Page, label: string, results?: unknown) {
  if (!capture) return
  const path = 'artifacts/w8/touch-abort/' + capture + '/' + test.info().project.name + '-' + label
  await page.screenshot({ path: path + '.png' })
  if (results) await writeFile(path + '.json', JSON.stringify(results, null, 2))
}

const peer = { id: 1, x: 25, y: 277 }
const read = (page: Page, n = 0) => page.evaluate((n) => window.proof.read(n), n)
for (const mode of ['armed', 'burning', 'landscape', 'thrust']) {
  test('real flight · ' + mode, async ({ page, browserName }) => {
    if (mode === 'landscape') await page.setViewportSize({ width: 568, height: 320 })
    await page.goto(url + 'touch-abort/?' + mode)
    const button = page.locator('.abort')
    await expect(button).toBeVisible()
    await expect(page.locator('.entry')).toBeVisible()
    const before = await read(page)
    expect(before.phase).toBe(mode === 'armed' ? 'aligning' : 'burning')
    expect(before.throttle).toBe(mode === 'armed' ? 0 : 1)
    const held = mode === 'thrust'
    if (held) await page.locator('.controls').tap()
    await page.locator('canvas').focus()
    const first = held ? await point(page.getByRole('button', { name: /^Thrust/ }), 1) : peer
    const second = await point(button, 2)
    let release
    let down = before
    if (browserName === 'chromium') {
      const touch = await contacts(page)
      await touch('touchStart', first)
      await touch('touchStart', first, second)
      if (mode === 'burning') {
        // Drag off and back. Guidance should keep spending propellant
        // until a new secondary tap actually commits.
        await touch('touchMove', first, { ...second, x: 15, y: 355 })
        await touch('touchMove', first, second)
        await touch('touchEnd', second)
        const rejected = await read(page, 1)
        expect(rejected.actions).toEqual([])
        expect(rejected.phase).toBe('burning')
        expect(rejected.fuel).toBeLessThan(before.fuel)
        expect(rejected.dragging).toBe(true)
        await save(page, 'drag-back', rejected)
        await touch('touchStart', first, second)
      }
      await save(page, mode + '-down')
      down = await read(page)
      expect(down.phase).toBe(before.phase)
      expect(down.actions).toEqual(held ? [thrust] : [])
      await touch('touchEnd', second)
      release = () => touch('touchEnd', first)
    } else {
      await page.mouse.move(first.x, first.y)
      await page.mouse.down()
      await save(page, mode + '-down')
      await button.tap()
      release = () => page.mouse.up()
    }
    const after = await read(page)
    expect(after.phase).toBeNull()
    expect(after.throttle).toBe(0)
    expect(after.fuel).toBe(down.fuel)
    expect(after.time).toBe(down.time)
    expect(after.nodes).toBe(Number(mode === 'armed'))
    expect(after.stopMs).not.toBeNull()
    expect(after.message).toMatch(/^Burn aborted/)
    expect(after.actions).toEqual(held ? [thrust, abort] : [abort])
    if (!held) expect(after.dragging).toBe(true)
    else await expect(page.locator('.held')).toHaveCount(1)
    const next = await read(page, 1)
    expect(next.throttle).toBe(Number(held))
    if (held) expect(next.fuel).toBeLessThan(after.fuel)
    else expect(next.fuel).toBe(after.fuel)
    await release()
    const end = await read(page, 1)
    expect(end.throttle).toBe(0)
    expect(end.fuel).toBe(next.fuel)
    expect(end.actions).toEqual(held ? [thrust, abort, cut] : [abort])
    await expect(page.locator('canvas')).toBeFocused()
    await save(page, mode + '-stop', { before, down, after, next, end })
  })
}

async function controls(page: Page) {
  await expect(page.locator('canvas')).toBeFocused()
  await page.keyboard.down('w')
  const axes = await page.evaluate(() => {
    const pad = {
      id: 'standard',
      mapping: 'standard',
      index: 0,
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array(17).fill({ pressed: false, value: 0 }),
    }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
    const { read } = window.targetView
    const { pitch } = read()
    pad.axes[0] = -1
    const { yaw } = read()
    Reflect.deleteProperty(navigator, 'getGamepads')
    return [pitch, yaw]
  })
  await page.keyboard.up('w')
  expect(axes).toEqual([1, 1])
}

for (const selector of ['abort', 'scan']) {
  test(
    selector + ' rejects cancelled presses, preserves input and commits once',
    async ({ page, browserName }) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(url + 'target-view/?journeys')
      const button = page.locator('.' + selector)
      const action = selector === 'abort' ? abort : { type: 'scan' }
      const actions = () => page.evaluate(() => window.targetView.actions.splice(0))
      await page.waitForFunction(() => window.targetView)
      await page.evaluate(() => window.targetView.burn())
      for (const key of ['Enter', 'Space']) await button.press(key)
      await button.click()
      await button.tap()
      await button.tap()
      await button.dispatchEvent('click', { detail: 1 })
      expect(await actions()).toEqual(Array(5).fill(action))
      await controls(page)
      const b = await point(button, 2)
      await page.mouse.move(b.x, b.y)
      await page.mouse.down()
      await page.mouse.move(10, 300)
      await page.mouse.up()
      expect(await actions()).toEqual([])
      await controls(page)
      await page.locator('.controls').tap()
      await page.locator('canvas').focus()
      const throttle = page.getByRole('button', { name: /^Thrust/ })
      await throttle.focus()
      await page.keyboard.down('Space')
      await button.tap()
      await expect(throttle).toBeFocused()
      await expect(throttle).toHaveClass(/held/)
      await page.keyboard.up('Space')
      expect(await actions()).toEqual([thrust, action, cut])
      await page.locator('canvas').focus()
      if (browserName === 'chromium') {
        const touch = await contacts(page)
        for (const firstButton of [false, true])
          for (const axis of [false, true]) {
            const cmd = await point(button, firstButton ? 1 : 2)
            const other = axis
              ? await point(throttle, firstButton ? 2 : 1)
              : { ...peer, id: firstButton ? 2 : 1 }
            const first = firstButton ? cmd : other,
              second = firstButton ? other : cmd
            for (const kind of ['command', 'peer', 'drag', 'cancel']) {
              await touch('touchStart', first)
              await touch('touchStart', first, second)
              await expect(page.locator('.held')).toHaveCount(Number(axis))
              expect(await page.evaluate(() => window.targetView.actions)).toEqual(
                axis ? [thrust] : [],
              )
              if (kind === 'cancel') await touch('touchCancel')
              else {
                const off = { ...cmd, x: 10, y: 330 }
                if (kind === 'drag') await touch('touchMove', other, off)
                if (kind === 'peer') await touch('touchEnd', other)
                await touch('touchEnd', kind === 'drag' ? off : cmd)
                if (kind !== 'peer') {
                  await expect(page.locator('.held')).toHaveCount(Number(axis))
                  await touch('touchEnd', other)
                }
              }
              await button.dispatchEvent('click', { detail: 1 })
              const committed = !firstButton && (kind === 'command' || kind === 'peer')
              const result: unknown[] = axis ? [thrust, cut] : []
              if (committed)
                result.splice(axis && kind === 'command' ? 1 : result.length, 0, action)
              expect(
                await actions(),
                JSON.stringify({ selector, firstButton, axis, kind }),
              ).toEqual(result)
              await controls(page)
            }
          }
      } else {
        await throttle.hover()
        await page.mouse.down()
        await button.tap()
        await expect(throttle).toHaveClass(/held/)
        await page.mouse.up()
        await button.dispatchEvent('click', { detail: 1 })
        expect(await actions()).toEqual([thrust, action, cut])
        await controls(page)
      }
      if (selector === 'abort') {
        await page.locator('.maps').tap()
        const dialog = page.getByRole('dialog')
        await dialog.locator('.abort').tap()
        await expect(dialog).toBeVisible()
        expect(await actions()).toEqual([abort])
        await dialog.getByText('Cancel').tap()
        await controls(page)
      }
      expect(errors).toEqual([])
    },
  )
}

test('pending survey never follows a new target or collects a finished scan', async ({
  page,
  browserName,
}) => {
  await page.goto(url + 'touch-abort/?survey')
  const scan = page.locator('.scan')
  await expect(scan).toBeEnabled()
  const b = await point(scan, 2)
  const touch = browserName === 'chromium' ? await contacts(page) : null
  async function press() {
    if (touch) {
      await touch('touchStart', peer)
      await touch('touchStart', peer, b)
    } else {
      await page.mouse.move(b.x, b.y)
      await page.mouse.down()
    }
  }
  async function release() {
    if (touch) {
      await touch('touchEnd', b)
      await touch('touchEnd', peer)
    } else await page.mouse.up()
    await scan.dispatchEvent('click', { detail: 1 })
  }
  await press()
  await page.evaluate(() => {
    window.proof.target('moon')
    window.proof.target('earth')
  })
  await release()
  expect((await read(page)).actions).toEqual([])
  await scan.focus()
  await page.keyboard.down('Space')
  await page.evaluate(() => window.proof.target('moon'))
  await page.keyboard.up('Space')
  await expect(page.locator('canvas')).toBeFocused()
  expect((await read(page)).actions).toEqual([])
  await page.evaluate(() => window.proof.target('earth'))
  await press()
  await release()
  const started = await read(page, 1)
  expect(started.scanning).toBe('earth')
  await expect(scan).toContainText('Cancel')
  await press()
  const done = await read(page, 240)
  await expect(scan).toContainText('Collect')
  await release()
  const end = await read(page)
  expect(end.resources).toBe(started.resources)
  expect(end.actions).toEqual([{ type: 'scan' }])
  await scan.tap()
  const collected = await read(page)
  expect(collected.resources).toBe(end.resources + 2)
  await save(page, 'survey', { started, done, end, collected })
})
