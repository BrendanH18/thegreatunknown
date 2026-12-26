import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

const base = 'http://127.0.0.1:5173/tools/entry-instruments/?'
const capture = process.env.ENTRY_CAPTURE
async function save(page: Page, name: string, metrics?: unknown) {
  if (!capture) return
  const path =
    'artifacts/w8/entry-instruments/' + capture + '/' + test.info().project.name + '-' + name
  await page.screenshot({ path: path + '.png' })
  if (metrics) await writeFile(path + '.json', JSON.stringify(metrics, null, 2))
}
test.use({ hasTouch: true })

test('entry displays committed ablation, proxy heating, vacuum damage and loss', async ({
  page,
}) => {
  const button = page.locator('.entry')
  await page.goto(base)
  await expect(button).toContainText('1200 K · Air')
  await expect(button).toContainText('Hot · Ablating')
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas')).toBeFocused()
  await expect(button).toContainText('W/m²')
  await expect(button).toContainText('Pa')
  await expect(button).toContainText('kg/s')
  await save(
    page,
    'ablation',
    await page.evaluate(() => ({ air: window.instruments.air, state: window.instruments.state })),
  )
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await page.goto(base + 'titan')
  await expect(button).toContainText('Earth proxy')
  await save(page, 'proxy')
  await page.goto(base + 'exit')
  await expect(button).toContainText('Air')
  await expect(button).toContainText('Hull damage · Shield depleted')
  await save(page, 'air')
  await page.locator('.pause').click()
  const frozen = await page.evaluate(() => window.instruments.step())
  expect(frozen.paused).toBe(true)
  expect(frozen.air.bodyId).toBe('earth')
  expect(await page.evaluate(() => window.instruments.step())).toEqual(frozen)
  await page.locator('.pause').click()
  const out = await page.evaluate(() => window.instruments.step())
  expect(out.air.bodyId).toBeNull()
  expect(out.state.temperatureK).toBeLessThan(frozen.state.temperatureK)
  await expect(button).toContainText('Vacuum')
  await expect(button).toContainText('Hull damage · Shield depleted')
  await save(page, 'vacuum', { frozen, out })
  await button.tap()
  await expect(button).toContainText('Vacuum 0 W/m²')
  await expect(button).toContainText('Load 0 Pa · Loss 0.0 kg/s')
  await page.goto(base + 'destroyed')
  await expect(button).toContainText('Hull lost')
  await expect(page.locator('.factor')).toHaveText('Paused')
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  await expect(end).toHaveAccessibleDescription('Earth · Hull 0%. Hull destroyed by heating')
  await expect(end.getByRole('heading')).toBeFocused()
  const select = end.getByLabel('Saved flight')
  await expect(select).toHaveValue('sol')
  await expect(select.locator('option')).toHaveText(['Sol Campaign', 'Sandbox'])
  await select.selectOption('sandbox')
  await end.getByRole('button', { name: 'Load save' }).tap()
  expect(await page.evaluate(() => window.instruments.actions)).toEqual([
    { type: 'resumeVoyage', mode: 'sandbox' },
  ])
  await page.evaluate(() => window.instruments.dispose())
  await expect(end).toHaveCount(0)
  await page.goto(base + 'off')
  await expect(page.locator('.controls')).toBeVisible()
  await expect(page.locator('.entryBlock')).toHaveCount(0)
})

test('entry rejects stale or invalid readings and leaves steady DOM and speech alone', async ({
  page,
}) => {
  await page.goto(base + 'mock')
  const button = page.locator('.entry')
  await expect(button).toBeVisible()
  const metrics = await page.evaluate(() => window.instruments.measure())
  expect(metrics.mutations).toBe(0)
  await save(page, 'steady', metrics)
  await button.click()
  await page.evaluate(() => window.instruments.fault(true))
  await expect(button).toContainText('Entry unavailable')
  await expect(button).not.toContainText('Ablating')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await save(page, 'unavailable')
  await page.evaluate(() => {
    const t = window.instruments
    t.state.temperatureK = NaN
    t.fault(false)
  })
  await expect(button).toBeDisabled()
  await page.evaluate(() => {
    const t = window.instruments
    t.state.temperatureK = 1200
    t.air.bodyId = null
    t.render()
  })
  await expect(button).toBeDisabled()
  await page.evaluate(() => {
    const t = window.instruments
    t.air.bodyId = 'earth'
    t.render()
  })
  await expect(button).toBeEnabled()
  await expect(button).toContainText('Hot · Ablating')
  const speech = await page.evaluateHandle(() => {
    const t = window.instruments
    const records: MutationRecord[] = []
    const watch = new MutationObserver((list) => records.push(...list))
    watch.observe(document.querySelector('.entryWarning')!, {
      subtree: true,
      childList: true,
      characterData: true,
    })
    for (let i = 0; i < 200; i++) {
      t.state.shieldKg -= 0.01
      t.render()
    }
    return () => {
      records.push(...watch.takeRecords())
      watch.disconnect()
      return records.length
    }
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        window.instruments.render()
        return document.querySelector('.entry span')!.textContent
      }),
    )
    .toContain('22.0 kg')
  expect(await speech.evaluate((finish) => finish())).toBe(0)
  await page.evaluate(() => {
    const t = window.instruments
    t.render('settings')
    Object.assign(t.state, {
      shieldKgS: 0,
      hullWarning: '',
      shieldWarning: '',
      temperatureK: 300,
      convectiveWm2: 0,
    })
    Object.assign(t.air, {
      bodyId: null,
      density: 0,
      speed: 0,
      pressurePa: 0,
      dynamicPa: 0,
      dissipationW: 0,
    })
    t.render()
  })
  await expect(button).toContainText('300 K · Vacuum')
  await expect(page.locator('.entryWarning')).toBeEmpty()
  await save(page, 'nominal')
  expect(await page.evaluate(() => window.instruments.dispose())).toBe(0)
  await expect(page.locator('.tgu')).toHaveCount(0)
})

function geometry() {
  const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect()
  const r = rect('.entry')
  const problems: string[] = []
  for (const selector of [
    '.flight',
    '.target',
    '.controls',
    '.guidance',
    '.mission',
    '.lesson',
    '.axes',
    'header',
    '.warp',
  ]) {
    const node = document.querySelector(selector)
    if (!node) continue
    const b = node.getBoundingClientRect()
    if (
      b.width &&
      b.height &&
      b.left < r.right &&
      b.right > r.left &&
      b.top < r.bottom &&
      b.bottom > r.top
    )
      problems.push(selector)
  }
  const button = document.querySelector('.entry')!
  if (
    r.x < 0 ||
    r.right > innerWidth ||
    r.bottom > innerHeight ||
    r.top < 0 ||
    r.height < 44 ||
    button.scrollWidth > button.clientWidth + 1
  )
    problems.push('size')
  if (rect('.entry b').left + document.querySelector('.entry b')!.scrollWidth > r.right)
    problems.push('title')
  const range = document.createRange()
  range.selectNodeContents(button.querySelector('b')!)
  if (range.getBoundingClientRect().right > rect('.entry em').left) problems.push('toggle')
  for (const target of document.querySelectorAll('.tgu button')) {
    const b = target.getBoundingClientRect()
    if (!b.width) continue
    for (const x of [b.left + 5, b.right - 5])
      for (const y of [b.top + 5, b.bottom - 5]) {
        if (!target.contains(document.elementFromPoint(x, y)))
          problems.push(target.className || target.textContent!)
      }
  }
  return { r: r.toJSON(), dpr: devicePixelRatio, problems }
}

test('a cool vacuum keeps live values together and yields to rates, heat and alerts', async ({
  page,
}) => {
  await page.goto(base + 'mock')
  const button = page.locator('.entry')
  const stacked = () =>
    button.evaluate((node) => {
      const title = node.querySelector('b')!.getBoundingClientRect()
      return node.querySelector('span')!.getBoundingClientRect().top >= title.bottom
    })
  await expect(button).toContainText('Hot · Ablating')
  await page.evaluate(() => {
    const t = window.instruments
    Object.assign(t.state, {
      temperatureK: 300,
      heat: 0,
      shieldKg: 18.3,
      shieldKgS: 0,
      convectiveWm2: 0,
      integrity: 0.87,
      hullWarning: '',
      shieldWarning: '',
    })
    t.render()
  })
  await expect(button).toContainText('300 K · Air')
  expect(await stacked()).toBe(true)
  await page.evaluate(() => {
    const t = window.instruments
    Object.assign(t.air, {
      bodyId: null,
      density: 0,
      speed: 0,
      pressurePa: 0,
      dynamicPa: 0,
      dissipationW: 0,
    })
    t.render()
  })
  await expect(button).toContainText('300 K · Vacuum')
  await expect(button).toContainText('Shield 18.3 kg · Hull 87%')
  await expect(button).toHaveAccessibleDescription(/300 K · Vacuum · Shield 18.3 kg · Hull 87%/)
  for (const [width, height, wraps] of [
    [320, 480, true],
    [568, 320, true],
    [1280, 800, false],
    [844, 390, false],
    [375, 667, false],
    [390, 844, false],
  ] as const) {
    await page.setViewportSize({ width, height })
    expect((await page.evaluate(geometry)).problems, String(width)).toEqual([])
    expect(await stacked(), String(width)).toBe(wraps)
  }
  await button.tap()
  await expect(button).toContainText('Load 0 Pa · Loss 0.0 kg/s')
  expect(await stacked()).toBe(true)
  // Temperature changes leave both lines of the Rates page unchanged.
  for (const [kelvin, compact] of [
    [300.5, false],
    [300.49, true],
  ] as const) {
    await expect
      .poll(() =>
        button.evaluate((node, value) => {
          const t = window.instruments
          t.state.temperatureK = value
          t.render()
          return node.classList.contains('vacuum')
        }, kelvin),
      )
      .toBe(compact)
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toContainText('Load 0 Pa · Loss 0.0 kg/s')
    await expect(page.locator('.entryWarning')).toBeEmpty()
  }
  await button.press('Enter')
  expect(await stacked()).toBe(false)
  await page.evaluate(() => {
    const t = window.instruments
    t.render('settings')
    Object.assign(t.state, { temperatureK: 600, heat: 0.25 })
    t.render()
  })
  await expect(button).toContainText('600 K · Vacuum')
  expect(await stacked()).toBe(true)
  await page.evaluate(() => {
    const t = window.instruments
    Object.assign(t.state, { temperatureK: 300, heat: 0, shieldKg: 2, shieldWarning: 'low' })
    t.render()
  })
  await expect(page.locator('.entryWarning')).toHaveText('Shield low')
  expect(await stacked()).toBe(true)
})

for (const dpr of [1, 2]) {
  test.describe('density ' + dpr, () => {
    test.use({ deviceScaleFactor: dpr })
    test('entry leaves controls, guidance, lesson and log clear', async ({ page }) => {
      await page.goto(base + 'mock' + (dpr === 2 ? '&safe' : ''))
      const button = page.locator('.entry')
      await expect(button).toBeVisible()
      await page.evaluate(() => {
        const t = window.instruments
        Object.assign(t.state, {
          shieldKg: 0.04,
          shieldWarning: 'low',
          proxy: true,
          integrity: 0.004,
        })
        t.air.bodyId = 'titan'
        t.phase('burning')
      })
      await expect(button).toContainText('Hot · Shield low · Ablating')
      await expect(button).toContainText('Shield <0.1 kg · Hull <1%')
      const issues: string[] = []
      for (const [width, height] of [
        [320, 568],
        [360, 480],
        [390, 844],
        [529, 390],
        [568, 320],
        [844, 390],
        [768, 1024],
        [1440, 900],
      ] as const) {
        await page.setViewportSize({ width, height })
        const name = width + '-' + dpr
        const check = async (state: string) => {
          const m = await page.evaluate(geometry)
          if (m.problems.length) issues.push(name + ' ' + state + ' ' + m.problems.join(','))
          await save(page, name + '-' + state, m)
        }
        await check('flight')
        await page.evaluate(() => window.instruments.firing(true))
        await check('firing')
        await page.evaluate(() => window.instruments.firing(false))
        await page.locator('.controls').tap()
        await button.tap()
        await expect(button).toHaveAttribute('aria-pressed', 'true')
        await expect(page.getByRole('button', { name: /^Thrust/ })).toBeVisible()
        await check('axes')
        await button.tap()
        await page.locator('.controls').tap()
      }
      expect(issues).toEqual([])
    })
  })
}

test('rates keep steering, Abort, and photography available', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + 'mock')
  await expect(page.locator('.entry')).toBeVisible()
  await page.locator('.controls').tap()
  await page.locator('canvas').focus()
  const entry = page.locator('.entry')
  const throttle = page.getByRole('button', { name: /^Thrust/ })
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    const point = async (node: typeof entry, id: number) => {
      const b = (await node.boundingBox())!
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, id }
    }
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      ...touchPoints: Awaited<ReturnType<typeof point>>[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const a = await point(throttle, 1),
      b = await point(entry, 2)
    await touch('touchStart', a)
    await touch('touchStart', a, b)
    const off = { ...b, x: 10, y: 250 }
    await touch('touchMove', a, off)
    await touch('touchEnd', off)
    await expect(entry).toHaveAttribute('aria-pressed', 'false')
    await expect(throttle).toHaveClass(/held/)
    await touch('touchStart', a, b)
    await touch('touchEnd', b)
    await expect(throttle).toHaveClass(/held/)
    await save(page, 'held')
    await touch('touchEnd', a)
  } else {
    await throttle.hover()
    await page.mouse.down()
    await entry.tap()
    await expect(throttle).toHaveClass(/held/)
    await page.mouse.up()
  }
  await expect(entry).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('canvas')).toBeFocused()
  await page.keyboard.down('w')
  expect(await page.evaluate(() => window.instruments.keys())).toBe(1)
  await page.keyboard.up('w')
  const pitch = page.getByRole('button', { name: /^Pitch ↑/ })
  await pitch.focus()
  await page.keyboard.down('Space')
  await entry.click()
  await expect(pitch).toBeFocused()
  await expect(pitch).toHaveClass(/held/)
  await page.keyboard.up('Space')
  await expect(pitch).not.toHaveClass(/held/)
  await entry.press('Space')
  await expect(page.locator('canvas')).toBeFocused()
  for (const phase of [
    'aligning',
    'waiting',
    'complete',
    'cancelled',
    'fuel',
    'late',
    'drift',
    'residual',
    'burning',
  ] as const) {
    await page.evaluate((p) => window.instruments.phase(p), phase)
    await expect(page.locator('.phase')).toContainText(phase)
    expect((await page.evaluate(geometry)).problems).toEqual([])
  }
  await page.locator('.abort').tap()
  expect(await page.evaluate(() => window.instruments.actions)).toEqual([
    { type: 'control', axis: 'throttle', value: 1 },
    { type: 'control', axis: 'throttle', value: 0 },
    { type: 'control', axis: 'pitch', value: 1 },
    { type: 'control', axis: 'pitch', value: 0 },
    { type: 'abortBurn' },
  ])
  await page.evaluate(() => window.instruments.phase(null))
  await page.locator('.flights').tap()
  await page.getByRole('button', { name: 'Photograph' }).tap()
  await expect(page.getByRole('button', { name: 'Capture' })).toBeFocused()
  await save(page, 'photo')
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toBeFocused()
})
