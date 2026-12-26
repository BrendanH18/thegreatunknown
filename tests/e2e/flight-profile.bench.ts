import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { navigation } from '../../src/flight/device'
import { fly, viewport } from '../../tools/perf/flight-route'
import { install, summarize } from '../../tools/perf/flight-samples'

const dir = 'artifacts/w10/flight-profile'
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
mkdirSync(dir, { recursive: true })
function save(file: string, data: unknown) {
  writeFileSync(dir + '/' + file + '.json', JSON.stringify(data))
}

function memory() {
  const timing = performance as Performance & { memory?: { usedJSHeapSize: number } }
  return {
    atMs: performance.now(),
    heapBytes: timing.memory?.usedJSHeapSize ?? null,
    nodes: document.getElementsByTagName('*').length,
    huds: document.querySelectorAll('.tgu').length,
  }
}

// Map requests run in the decoder workers. Each has its own clock and timeline.
function transfers({ origin, ms }: { origin: number; ms: number }) {
  const offset = performance.timeOrigin - origin
  return performance
    .getEntries()
    .filter((e) => e.entryType === 'navigation' || e.entryType === 'resource')
    .filter((e) => e.startTime + offset <= ms)
    .map((e) => {
      const { transferSize, encodedBodySize, responseEnd, workerStart } =
        e as PerformanceResourceTiming
      return {
        url: new URL(e.name).pathname,
        transferSize,
        encodedBodySize,
        responseEnd: responseEnd && responseEnd + offset,
        workerStart,
      }
    })
}

async function startup(page: Page) {
  await page.addInitScript(() => {
    let interrupted = document.hidden
    document.addEventListener('visibilitychange', () => {
      interrupted = true
    })
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) interrupted = true
    })
    const times: number[] = []
    const sample = (ms: number) => {
      if (document.body?.dataset.flight === 'active') times.push(ms)
      if (times.length < 12) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    Object.assign(window, { opening: () => ({ interrupted, times }) })
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(page.locator('html')).toHaveAttribute('data-build', sha)
  await expect(page.locator('.alt')).toHaveText('400.0')
  await page.waitForFunction(() => Reflect.get(window, 'opening')().times.length === 12)
  const opening = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#space')!
    const ms = performance.getEntriesByName('flight-ready')[0]!.startTime
    const { interrupted, times }: { interrupted: boolean; times: number[] } = Reflect.get(
      window,
      'opening',
    )()
    return {
      ms,
      origin: performance.timeOrigin,
      interrupted,
      times,
      backend: canvas.dataset.backend,
      width: canvas.width,
      height: canvas.height,
    }
  })
  const entries = await page.evaluate(transfers, opening)
  for (const worker of page.workers()) entries.push(...(await worker.evaluate(transfers, opening)))
  const result = { ...opening, entries }
  expect(result.entries.filter((e) => e.url.startsWith('/worlds/earth/'))).toHaveLength(3)
  expect(result.entries.some((e) => e.url.includes('diagnostics-'))).toBe(false)
  expect(result).toMatchObject(viewport)
  await page.keyboard.press(',')
  await expect(page.locator('dialog [value=high]')).toBeChecked()
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Low active')
  expect(result.entries.filter((e) => e.url.endsWith('/day-4096.webp'))).toHaveLength(1)
  expect(result.entries.some((e) => e.url.endsWith('/day-8192.webp'))).toBe(false)
  await expect(page.locator('dialog [name=scale]')).toHaveValue('1')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
  return { ...navigation(sha, result.ms, result.interrupted, result.entries), ...result }
}

async function profile(page: Page, name: string, capture: boolean) {
  await page.addInitScript(install)
  // At the lazy module boundary substitute a read-only subscriber for the
  // checklist. Keep the exact boot, physics, renderer, assets and HUD.
  await page.route('**/diagnostics-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'export function mountDeviceTest(root, adapter) { window.observeFlight(adapter); return {dispose(){}} }',
    }),
  )
  await page.goto('/?selftest')
  await page.waitForFunction(() => window.trace?.frames.length >= 12, undefined, { timeout: 35000 })
  await page.locator('#space').focus()
  const snapshots = [await page.evaluate(memory)]
  const captures: { stage: string; start: number; end: number }[] = []
  for (let lap = 1; lap <= 2; lap++) {
    await fly(
      page,
      async (step) => {
        await page.evaluate(
          (stage) => {
            window.trace.stage = stage
          },
          lap + '-' + step,
        )
      },
      async (step) => {
        const stage = lap + '-' + step
        await page.waitForFunction((stage) => window.trace.frames.at(-6)?.stage === stage, stage, {
          timeout: 15000,
        })
        if (capture) {
          const start = await page.evaluate(() => performance.now())
          await page.screenshot({ path: dir + '/' + name + '-' + stage + '.png' })
          const end = await page.evaluate(() => performance.now())
          captures.push({ stage, start, end })
          await page.waitForFunction((end) => window.trace.frames.at(-2)!.timestampMs > end, end)
        }
      },
    )
    snapshots.push(await page.evaluate(memory))
  }
  const trace = await page.evaluate(() => {
    const { stop, ...data } = window.trace
    stop()
    return data
  })
  await expect(page.locator('.tgu')).toHaveCount(0)
  snapshots.push(await page.evaluate(memory))
  const { frames, ...facts } = trace
  const file = name + (capture ? '-captures' : '-clean')
  save(file, { sha, ...trace, snapshots, captures })
  expect(
    frames.every(
      (f, i) =>
        f.frame === i &&
        f.valid &&
        f.draws > 0 &&
        f.width === viewport.width &&
        f.height === viewport.height &&
        (!i || f.timestampMs > frames[i - 1]!.timestampMs),
    ),
  ).toBe(true)
  expect(facts.prewarm.draws).toBeGreaterThan(0)
  expect(facts.prewarm.pipelines).toBeGreaterThan(0)
  expect(frames.some((f) => f.pitch !== 0)).toBe(true)
  expect(frames.at(-1)!.fuel).toBeLessThan(frames[0]!.fuel)
  return { file, ...facts, backend: frames[0]!.backend, snapshots, ...summarize(frames, captures) }
}

test('production flight on Boat software graphics', async ({ browser, baseURL }, info) => {
  const name = info.project.name
  const smoke = name === 'firefox' || name === 'edge'
  const errors: string[] = []
  async function fresh() {
    const page = await browser.newPage({ baseURL: baseURL!, viewport })
    page.on('pageerror', (e) => errors.push(e.message))
    return page
  }
  const cold = []
  for (let n = 0; n < (smoke ? 1 : 3); n++) {
    const page = await fresh()
    const result = await startup(page)
    if (!smoke) expect(result.backend).toBe(name === 'gpu' ? 'webgpu' : 'webgl2')
    cold.push(result)
    if (smoke) await fly(page)
    if (!n) await page.screenshot({ path: dir + '/' + name + '-game.png' })
    await page.close()
  }
  const meta = {
    sha,
    name,
    version: browser.version(),
    software: true,
    viewport,
    preset: 'low',
    scale: 1,
  }
  save(name + '-startup', { ...meta, cold })
  const runs = []
  if (!smoke)
    for (const capture of [false, true]) {
      const page = await fresh()
      const run = await profile(page, name, capture)
      expect(run.backend).toBe(cold[0]!.backend)
      runs.push(run)
      await page.close()
    }
  save(name, {
    ...meta,
    runs,
    cold: cold.map((c) => ({ ms: c.ms, bytes: c.startupBytes, cold: c.cold, backend: c.backend })),
  })
  expect(errors).toEqual([])
})
