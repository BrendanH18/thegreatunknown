import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { DeviceAdapter, FrameSample } from '../../src/core/contracts'
import { download } from '../fixtures/device'
import { useMesa, verifyMesa } from './software'

async function isolate(page: Page) {
  const errors: string[] = []
  const paths: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    const { hostname, pathname } = new URL(request.url())
    if (request.method() !== 'GET' || (hostname && hostname !== '127.0.0.1')) errors.push(pathname)
    paths.push(pathname)
  })
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB'])
      Object.defineProperty(window, key, {
        get() {
          document.documentElement.dataset.storage = key
          throw Error('Device flight opened storage')
        },
      })
  })
  return { errors, paths }
}

async function receipt(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#space')!
    const marks = performance.getEntriesByType('mark') as PerformanceMark[]
    return {
      build: document.documentElement.dataset.build,
      backend: canvas.dataset.backend,
      storage: document.documentElement.dataset.storage,
      viewport: [innerWidth, innerHeight, devicePixelRatio],
      buffer: [canvas.width, canvas.height],
      documentBytes: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)
        .transferSize,
      marks: marks.map(({ name, startTime, detail }) => ({ name, startTime, detail })),
      resources: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map(
        ({ name, startTime, responseEnd, transferSize }) => ({
          path: new URL(name).pathname,
          startTime,
          responseEnd,
          transferSize,
        }),
      ),
    }
  })
}

test('manual flight opens a real touch cockpit without access to the player archive', async ({
  page,
  browser,
}, info) => {
  if (useMesa) await verifyMesa(browser)
  const { errors, paths } = await isolate(page)
  await page.goto('/?selftest')
  const lab = page.locator('.flight-test')
  const hud = page.locator('.tgu')
  await expect(lab).toBeVisible({ timeout: 45000 })
  await expect(hud).toHaveCount(1)
  const first = await receipt(page)
  const sky = first.marks.find((mark) => mark.name === 'sky-submitted')!
  expect(sky.detail.count).toBeGreaterThan(0)
  expect(sky.startTime).toBeLessThanOrEqual(
    first.marks.find((mark) => mark.name === 'flight-ready')!.startTime,
  )
  expect(first.buffer).toEqual([390, 844])
  await lab.locator('.device').selectOption('boat')
  await lab.locator('.os').selectOption('linux')
  await lab.locator('.browser').selectOption(useMesa ? 'chrome' : 'chromium')
  await lab.locator('.version').fill(browser.version())
  await lab.locator('.attest').check()
  await lab.locator('form button').tap()
  await expect(hud).toHaveCount(0)
  await expect.poll(() => page.workers().length).toBe(0)
  await lab.locator('.launch').tap()
  await expect(lab.locator('section')).toBeHidden({ timeout: 45000 })
  await expect(hud).toHaveCount(1)
  await expect(hud.locator('.flights')).toHaveCount(0)
  await expect(hud.locator('.mass')).toHaveText('18000 kg')
  await expect
    .poll(() => paths.filter((path) => path === '/craft.bin').length)
    .toBeGreaterThanOrEqual(2)
  await expect
    .poll(() => paths.filter((path) => path === '/earth-detail.bin').length)
    .toBeGreaterThanOrEqual(2)
  await page.screenshot({ path: info.outputPath('manual-chase.png') })
  await hud.locator('.cycleView').tap()
  await expect(hud.locator('.cycleView span')).toHaveText('cockpit')
  await page.screenshot({ path: info.outputPath('manual-cockpit.png') })
  await hud.locator('.cycleView').tap()
  await hud.locator('.controls').tap()
  const thrust = hud.locator('.axes button').filter({ hasText: 'Thrust' })
  const box = await thrust.boundingBox()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }],
  })
  try {
    await expect(hud.locator('.thrust')).toHaveText('100%')
    await expect(hud.locator('.mass')).not.toHaveText('18000 kg')
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await expect(hud.locator('.thrust')).toHaveText('0%')
  await hud.locator('.controls').tap()
  await hud.locator('.scan').tap()
  await expect(hud.locator('.surveyAction')).toContainText(/Inspect|Collect/)
  await hud.locator('.maps').tap()
  await page.getByRole('button', { name: /^System/ }).tap()
  await expect(
    page.getByRole('dialog', { name: 'System chart' }).getByRole('searchbox'),
  ).toBeVisible()
  await page.getByText('Return to flight', { exact: true }).tap()
  await hud.locator('.settings').tap()
  await page.getByRole('button', { name: 'Done', exact: true }).tap()
  await lab.locator('.toggle').tap()
  await lab.locator('.pause').tap()
  await expect(hud.locator('.factor')).toHaveText('Paused')
  await lab.locator('.pause').tap()
  await expect(hud.locator('.factor')).toHaveText('1×')
  const flight = await receipt(page)
  expect(flight.storage).toBeUndefined()
  for (const check of await lab.locator('.manual input').all()) await check.check()
  await lab.locator('.confirm').tap()
  await expect.poll(() => page.workers().length).toBe(0)
  await expect(hud).toHaveCount(0)
  expect(JSON.parse((await download(page)).toString())).toMatchObject({
    schema: 2,
    data: { scenario: 'native', scenarioVersion: 2, sha: first.build, manualConfirmed: true },
  })
  const retired = await receipt(page)
  expect(retired.storage).toBeUndefined()
  const released = retired.marks.find((m) => m.name === 'scene-retired')
  expect(released?.detail).toMatchObject({ resourceBytes: 0, mapLayers: 0, skyCpuBytes: 0 })
  await writeFile(
    info.outputPath('touch.json'),
    JSON.stringify({ browser: browser.version(), first, flight, retired, errors, paths }, null, 2),
  )
  expect(errors).toEqual([])
})

// Keep production code and the real rAF timestamps. Replace only the
// lazy checklist with a subscriber so even early misses remain visible.
test('submitted automated frames retain real timing, dimensions and interruption evidence', async ({
  page,
  browser,
}, info) => {
  const { errors, paths } = await isolate(page)
  await page.route('**/diagnostics-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'export function mountDeviceTest(root, adapter) { window.lab = adapter; return { dispose() {} } }',
    }),
  )
  await page.goto('/?selftest')
  await page.waitForFunction(() => Reflect.has(window, 'lab'), undefined, { timeout: 45000 })
  const opening = await receipt(page)
  const startup = await page.evaluate(() => {
    const adapter: DeviceAdapter = Reflect.get(window, 'lab')
    const { sha, scenarioVersion, startupMs, startupBytes, cold } = adapter
    adapter.end()
    return { sha, scenarioVersion, startupMs, startupBytes, cold }
  })
  await writeFile(
    info.outputPath('opening.json'),
    JSON.stringify({ opening, startup, browser: browser.version() }, null, 2),
  )
  expect(startup.sha).toBe(opening.build)
  expect(startup.scenarioVersion).toBe(2)
  expect(startup.startupMs).toBe(opening.marks.find((m) => m.name === 'flight-ready')!.startTime)
  const visible = opening.resources.reduce(
    (sum, entry) => sum + (entry.startTime <= startup.startupMs ? entry.transferSize : 0),
    0,
  )
  expect(startup.cold).toBe(true)
  expect(startup.startupBytes).toBeGreaterThan(visible + opening.documentBytes)
  for (const mode of ['high', 'low', 'heap', 'terrain'] as const) {
    const frames = await page.evaluate(async (mode) => {
      const adapter: DeviceAdapter = Reflect.get(window, 'lab')
      await adapter.begin(mode)
      const frames: FrameSample[] = []
      return new Promise<FrameSample[]>((resolve) => {
        const unsubscribe = adapter.onFrame((f) => {
          frames.push({ ...f })
          if (!f.valid || frames.length === (mode === 'terrain' ? 4 : 12)) {
            unsubscribe()
            adapter.end()
            resolve(frames)
          }
        })
      })
    }, mode)
    await expect.poll(() => page.workers().length).toBe(0)
    await writeFile(
      info.outputPath(mode + '.json'),
      JSON.stringify({ mode, frames, after: await receipt(page), errors, paths }, null, 2),
    )
    const low = mode === 'low'
    expect(frames[0]).toMatchObject({
      frame: 0,
      tickIndex: 0,
      phase: mode === 'terrain' ? 'measure' : 'warmup',
      valid: true,
      width: low ? 1920 : 2560,
      height: low ? 1080 : 1440,
      terrainLevel: -1,
      routeComplete: false,
    })
    expect(frames[0]!.submissionMs).toBeGreaterThan(0)
    for (const frame of frames) {
      expect(frame.valid || (mode !== 'terrain' && frame.droppedSeconds > 0)).toBe(true)
      expect(frame.gpuFrame).toBeLessThanOrEqual(frame.frame)
      expect(frame.gpuFrame < 0 ? frame.gpuMs === -1 : frame.gpuMs > 0).toBe(true)
    }
    await expect(page.locator('.tgu')).toHaveCount(0)
  }
  // Software rendering can drop ticks long before 15 s. Check that the same
  // real scene does reach its full detail in an open-ended manual flight.
  await page.evaluate(async () => {
    const adapter: DeviceAdapter = Reflect.get(window, 'lab')
    await adapter.begin('native')
    adapter.dispatch({ type: 'debug' })
  })
  const debug = page.locator('pre.telemetry')
  await expect(debug).toContainText('craftFinish baked', { timeout: 45000 })
  await expect(debug).toContainText('earthDetail full', { timeout: 135000 })
  await expect(debug).toContainText(/earth +status ready +detail 1/, { timeout: 45000 })
  await expect(debug).toContainText(/skyStars [1-9]/)
  await writeFile(info.outputPath('warm.txt'), await debug.innerText())
  await page.evaluate(() => {
    const adapter: DeviceAdapter = Reflect.get(window, 'lab')
    adapter.dispatch({ type: 'debug' })
  })
  await expect(debug).toBeHidden()
  await page.screenshot({ path: info.outputPath('warm.png') })
  await page.evaluate(() => Reflect.get(window, 'lab').end())
  await expect.poll(() => page.workers().length).toBe(0)
  expect(errors).toEqual([])
  await expect(page.locator('html')).not.toHaveAttribute('data-storage', /.+/)
})
