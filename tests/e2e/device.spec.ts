import { expect, test } from '@playwright/test'
import { bundle, download, open } from '../fixtures/device'

test.beforeAll(bundle)

test('manual checklist, gesture download and bounded local validation', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.screenshot({ path: info.outputPath('device-phone.png') })
  await page.click('form button')
  await page.click('.launch')
  await expect(page.locator('section')).toBeHidden()
  expect(await page.evaluate(() => document.activeElement === document.body)).toBeTruthy()
  await page.click('.toggle')
  await page.click('.pause')
  await expect(page.locator('.pause')).toHaveText('Resume flight')
  await page.click('.pause')
  await expect(page.locator('.confirm')).toBeDisabled()
  for (const check of await page.locator('.manual input').all()) await check.check()
  await page.screenshot({ path: info.outputPath('device-checklist.png') })
  await page.click('.confirm')
  await expect(page.locator('article')).toContainText('Descriptive only')
  await expect(page.locator('article')).toContainText('GPU unknown')
  const buffer = await download(page)
  expect(JSON.parse(buffer.toString())).toMatchObject({
    data: { manualConfirmed: true, scenario: 'native' },
    results: { descriptive: true },
  })
  await page.click('summary')
  const file = { name: 'flight.json', mimeType: 'application/json', buffer }
  await page.setInputFiles('[type=file]', file)
  await expect(page.locator('.checked')).toContainText('Valid format')
  await expect(page.locator('body')).not.toHaveAttribute('data-violation', /.+/)
  await page.setInputFiles('[type=file]', { ...file, buffer: Buffer.alloc(32769) })
  await expect(page.locator('.checked')).toContainText('Invalid report')
})

test('fresh repeats, unavailable scene and interruption during begin', async ({ page }, info) => {
  await open(page)
  await page.selectOption('.mode', 'high')
  await page.screenshot({ path: info.outputPath('device-desktop.png') })
  await page.click('form button')
  await expect(page.locator('article').last()).toContainText('3 of 3', { timeout: 10000 })
  await expect(page.locator('article').last()).toContainText('GPU 8 ms · 3601/3601')
  await expect(page.locator('body')).toHaveAttribute('data-ends', '3')
  expect(Number(await page.locator('body').getAttribute('data-drain-ms'))).toBeGreaterThanOrEqual(
    900,
  )
  await expect(page.locator('strong')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('strong')).toContainText('Test complete')
  await expect(page.locator('body')).toHaveAttribute('data-announced', 'true')
  await page.screenshot({ path: info.outputPath('device-results.png') })
  await page.click('.reset')
  await page.selectOption('.mode', 'terrain')
  await page.click('form button')
  await expect(page.locator('strong')).toContainText('Scene unavailable')
  await expect(page.locator('article')).toContainText('workload · unknown')
  await page.screenshot({ path: info.outputPath('device-missing.png') })
  await page.click('.reset')
  await page.selectOption('.mode', 'heap')
  await page.click('form button')
  await expect(page.locator('strong')).toContainText('Preparing')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect(page.locator('article')).toContainText('interrupted')
  await expect(page.locator('body')).toHaveAttribute('data-ends', '5')
  await page.evaluate(() => document.dispatchEvent(new Event('dispose')))
  await expect(page.locator('aside')).toHaveCount(0)
})

test('startup share requires a gesture, cancellation keeps the download', async ({
  page,
}, info) => {
  await open(page)
  await page.evaluate(() => {
    Object.defineProperties(navigator, {
      canShare: {
        value: ({ files }: ShareData) =>
          files?.length === 1 && files[0]!.type === 'application/json',
      },
      share: {
        value: ({ files }: ShareData) => {
          document.body.dataset.shared =
            String(navigator.userActivation.isActive) + ':' + files![0]!.name
          throw new DOMException('cancel', 'AbortError')
        },
      },
    })
  })
  await page.selectOption('.mode', 'startup')
  await page.getByLabel('Download speed').fill('100')
  await page.getByLabel('Round-trip time').fill('35')
  await page.click('form button')
  await expect(page.locator('body')).not.toHaveAttribute('data-shared', /.*/)
  await expect(page.locator('article')).toContainText('6100 ms')
  await expect(page.locator('article')).toContainText('startup · unknown')
  await page.screenshot({ path: info.outputPath('device-startup.png') })
  await page.getByText('Share file').click()
  await expect(page.locator('body')).toHaveAttribute('data-shared', 'true:flight-startup-1.json')
  await expect(page.getByText('Share again')).toBeVisible()
  expect(JSON.parse((await download(page)).toString()).data.result).toMatchObject({
    mbps: 100,
    rttMs: 35,
    cold: false,
  })
})

test('owner abort preserves the first report and the interrupted second pass', async ({
  page,
}, info) => {
  await open(page, 'hold')
  await page.selectOption('.mode', 'high')
  await page.click('form button')
  await expect(page.locator('strong')).toContainText('2 of 3')
  await expect(page.locator('strong')).toContainText('measure ·')
  await page.click('.abort')
  await expect(page.locator('article')).toHaveCount(2)
  await expect(page.locator('article').last()).toContainText('interrupted')
  await expect(page.locator('strong')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('body')).toHaveAttribute('data-announced', 'true')
  expect(JSON.parse((await download(page)).toString()).data.result).toMatchObject({
    frames: 3601,
    gpuSamples: 3601,
    gpuInvalid: false,
    issue: null,
  })
  const buffer = await download(page, 1)
  const partial = JSON.parse(buffer.toString())
  expect(partial).toMatchObject({
    data: { interruption: 'owner', result: { issue: 'interrupted' } },
    results: { workload: 'unknown' },
  })
  expect(partial.data.result.frames).toBeGreaterThanOrEqual(31)
  await page.screenshot({ path: info.outputPath('device-aborted.png') })
  await page.click('.reset')
  await page.click('summary')
  const file = { name: 'flight.json', mimeType: 'application/json', buffer }
  await page.setInputFiles('[type=file]', file)
  await expect(page.locator('.checked')).toContainText('Stopped by owner')
  await page.setInputFiles('[type=file]', {
    ...file,
    buffer: Buffer.from(
      buffer.toString().replace('"interruption":"owner"', '"interruption":"private"'),
    ),
  })
  await expect(page.locator('.checked')).toContainText('Invalid report')
})

test('the last invalid callback still proves a crossing miss', async ({ page }, info) => {
  await open(page, 'hitch')
  // Exercise eligibility using synthetic attestations, never hardware evidence.
  await page.selectOption('.device', 'm-series-mac')
  await page.selectOption('.os', 'macos')
  await page.selectOption('.browser', 'safari')
  await page.selectOption('.mode', 'terrain')
  await page.click('form button')
  await expect(page.locator('article')).toContainText('crossings · fail')
  await expect(page.locator('article')).toContainText('Long-task coverage')
  await expect(page.locator('body')).toHaveAttribute('data-ends', '1')
  const buffer = await download(page)
  expect(JSON.parse(buffer.toString())).toMatchObject({
    data: {
      result: { issue: 'dropped ticks', longestMs: 140, terrain: [{ intervals: [15, 140, -1] }] },
    },
    results: { workload: 'unknown', crossings: 'fail' },
  })
  await page.screenshot({ path: info.outputPath('device-hitch.png') })
  await page.click('summary')
  await page.setInputFiles('[type=file]', {
    name: 'flight.json',
    mimeType: 'application/json',
    buffer,
  })
  await expect(page.locator('.checked')).toContainText('dropped ticks')
})

test('manual panel owns Escape and explains native resize', async ({ page }) => {
  await open(page)
  await page.click('form button')
  await page.click('.launch')
  await page.click('.toggle')
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement).blur()
  })
  await page.keyboard.press('Escape')
  await expect(page.locator('section')).toBeHidden()
  await expect(page.locator('body')).not.toHaveAttribute('data-flight-escape', /.*/)
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-flight-escape', 'true')
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await expect(page.locator('strong')).toContainText('Size changed')
  expect(JSON.parse((await download(page)).toString()).data).toMatchObject({
    interruption: 'resize',
    manualConfirmed: false,
  })
})

test('sample actual callbacks without a scripted workload', async ({ page }, info) => {
  await open(page, 'real')
  await page.selectOption('.mode', 'terrain')
  // Record the browser's timestamps unchanged. A busy CI browser can deliver
  // repeated timestamps, which must invalidate the entire calibration.
  const trace = await page.evaluateHandle(() => {
    const times: number[] = []
    const request = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) =>
      request((t) => {
        times.push(t)
        callback(t)
      })
    return times
  })
  await page.click('form button')
  await expect(page.locator('.results a')).toBeVisible({ timeout: 15000 })
  const times = await trace.jsonValue()
  const gaps = times.slice(1).map((t, i) => t - times[i]!)
  const ms = times.at(-1)! - times[0]!
  expect(ms).toBeGreaterThanOrEqual(5000)
  const json = JSON.parse((await download(page)).toString())
  console.log(
    info.project.name,
    page.context().browser()!.version(),
    'Boat rAF, synthetic missing scene',
    { ms, min: Math.min(...gaps), max: Math.max(...gaps) },
    json.data.calibration,
    json.results,
  )
  if (gaps.some((gap) => gap <= 0 || gap > 1000)) {
    expect(json.data).toMatchObject({ calibration: null, interruption: 'calibration' })
    await expect(page.locator('body')).not.toHaveAttribute('data-begin', /.*/)
  } else expect(json.data.calibration).toMatchObject({ ms, intervals: gaps.length })
  expect(json.results.workload).toBe('unknown')
})

for (const fixture of ['busy', 'unstable', 'slow'] as const)
  test('reject ' + fixture + ' calibration before replay', async ({ page }) => {
    await open(page, fixture)
    await page.selectOption('.mode', 'high')
    await page.click('form button')
    await expect(page.locator('article')).toContainText('workload · unknown')
    await expect(page.locator('body')).not.toHaveAttribute('data-begin', /.*/)
  })
