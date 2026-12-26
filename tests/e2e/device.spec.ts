import { expect, test } from '@playwright/test'
import { packetLimit } from '../../src/diagnostics/report'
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
  await page.evaluate(() => {
    const { text } = Blob.prototype
    Blob.prototype.text = function () {
      const { dataset } = document.body
      dataset.reads = String(Number(dataset.reads ?? 0) + 1)
      return text.call(this)
    }
  })
  // The browser must read a malformed file but reject an oversized one unread.
  for (const size of [packetLimit, packetLimit + 1]) {
    await page.setInputFiles('[type=file]', { ...file, buffer: Buffer.alloc(size) })
    await expect(page.locator('.checked')).toContainText('Invalid report')
    await expect(page.locator('body')).toHaveAttribute('data-reads', '1')
  }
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

test('synthetic terrain shows off-crossing causes and rechecks the download', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'traverse')
  // Fixture-only eligibility. These samples never enter a hardware packet.
  await page.selectOption('.device', 'm-series-mac')
  await page.selectOption('.browser', 'safari')
  await page.selectOption('.mode', 'terrain')
  await page.click('form button')
  const runs = page.locator('.results article')
  await expect(runs).toHaveCount(3, { timeout: 10000 })
  await expect(runs.first()).toContainText('crossings · pass')
  await expect(runs.nth(1)).toContainText(
    'Longest interval between measured frames · 400 ms · over 50 ms',
  )
  await expect(runs.nth(1)).toContainText('crossings · fail')
  await expect(runs.last()).toContainText('Last frame to first drain · 60 ms · over 50 ms')
  await expect(runs.last()).toContainText('Peak synchronous work · 90 ms · over 50 ms')
  await expect(runs.last()).toContainText('Longest overlapping task · 75 ms · over 50 ms')
  await expect(runs.last()).toContainText('crossings · fail')
  await expect(runs.last()).toContainText('15/15/15 ms')
  const panel = page.locator('.flight-test section')
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  await runs.last().evaluate((el) => el.scrollIntoView())
  await page.screenshot({ path: info.outputPath('synthetic-traverse.png') })
  const buffer = await download(page, 1)
  expect(JSON.parse(buffer.toString())).toMatchObject({
    data: {
      result: {
        longestMs: 400,
        traverse: { finalIntervalMs: 15, syncSamples: 387, syncMs: 4, taskMs: 50 },
      },
    },
    results: { crossings: 'fail' },
  })
  await page.click('summary')
  const file = { name: 'synthetic.json', mimeType: 'application/json', buffer }
  await page.setInputFiles('[type=file]', file)
  await expect(page.locator('.checked')).toContainText('400 ms · over 50 ms')
  await expect(page.locator('.checked')).toContainText('crossings · fail')
  await page.setInputFiles('[type=file]', {
    ...file,
    buffer: Buffer.from(buffer.toString().replace('"syncSamples":387', '"syncSamples":386')),
  })
  await expect(page.locator('.checked')).toContainText('Invalid report')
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
  // The first two callbacks retire the previous viewport. All subsequent
  // callbacks must be accounted for, including a late or repeated timestamp.
  const times = (await trace.jsonValue()).slice(2)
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

for (const [fixture, data] of [
  ['busy', { interruption: 'calibration', calibration: null }],
  ['unstable', { interruption: 'calibration', calibration: { median: 10, p95: 40 } }],
  ['slow', { interruption: 'slow', calibration: { median: 40, p95: 40 } }],
] as const)
  test('reject ' + fixture + ' calibration before replay', async ({ page }) => {
    await open(page, fixture)
    await page.selectOption('.mode', 'high')
    await page.click('form button')
    await expect(page.locator('article')).toContainText('workload · unknown')
    await expect(page.locator('body')).not.toHaveAttribute('data-begin', /.*/)
    expect(JSON.parse((await download(page)).toString()).data).toMatchObject(data)
  })

test('a local packet preserves prior stages, focus and reported power interruptions', async ({
  page,
}) => {
  await open(page)
  await page.selectOption('.mode', 'startup')
  await page.locator('form button').press('Enter')
  const first = await download(page)
  await page.locator('.next').press('Enter')
  await expect(page.locator('.mode option[value=startup]')).toBeDisabled()
  await expect(page.locator('.device')).toBeDisabled()
  await page.selectOption('.mode', 'heap')
  await page.locator('form button').press('Enter')
  await expect(page.locator('strong')).toContainText('Preparing')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.locator('strong')).toContainText('lost focus')
  await page.click('.next')
  await page.click('form button')
  await expect(page.locator('strong')).toContainText('Preparing')
  await page.click('.heat')
  await expect(page.locator('strong')).toContainText('Power or temperature')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.packet a').click(),
  ])
  const { readFile } = await import('node:fs/promises')
  const buffer = await readFile(await file.path())
  const packet = JSON.parse(buffer.toString())
  expect(packet.schema).toBe(2)
  expect(packet.reports).toHaveLength(3)
  expect(packet.reports[0]).toEqual(JSON.parse(first.toString()))
  expect(packet.reports[1].data.interruption).toBe('focus')
  expect(packet.reports[2].data.interruption).toBe('power')
  await page.click('summary')
  const input = page.locator('input[type=file]')
  const item = { name: 'report.json', mimeType: 'application/json', buffer }
  await input.setInputFiles(item)
  await expect(page.locator('.checked article')).toHaveCount(3)
  await input.setInputFiles([
    { ...item, buffer: first },
    { ...item, name: 'second.json', buffer: await download(page, 1) },
  ])
  await expect(page.locator('.checked a')).toHaveText('Download packet')
  await input.setInputFiles({
    ...item,
    buffer: Buffer.from(
      first
        .toString()
        .replace('"schema":2', '"schema":1')
        .replace('"scenarioVersion":2', '"scenarioVersion":1'),
    ),
  })
  await expect(page.locator('.checked')).toContainText('Archived v1')
  await expect(page.locator('.checked')).toContainText('Unverified startup archive · 6100 ms')
  await expect(page.locator('.checked a')).toHaveCount(0)
  await input.setInputFiles({
    ...item,
    buffer: Buffer.from(first.toString().replace('a'.repeat(40), 'b'.repeat(40))),
  })
  await expect(page.locator('.checked')).toContainText('Invalid report for this build')
})
