import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, firefox, webkit, expect, type Browser, type Page } from '@playwright/test'
import { createHost } from '../../host.ts'
import { readBuild } from '../../host-build.ts'
import { sample } from '../../../tests/m7-flight/optics.ts'
import { coldProfile, type ResponseBytes, type Resource } from './cold.ts'

const url = 'http://127.0.0.1:4173/play'
const out = process.env.OUT || 'artifacts/w10/m8-release'
let responses: ResponseBytes[] = []

function deliveryHost() {
  const host = createHost('dist')
  const release = readBuild('dist')
  // This HTTP/1.1 host ends each response synchronously. Measure socket writes
  // per request, before the next keep-alive request can reuse the connection.
  host.prependListener('request', (req, res) => {
    const socket = req.socket
    const before = socket.bytesWritten
    const path = req.url ?? ''
    const row = {
      path,
      received: performance.timeOrigin + performance.now(),
      status: 0,
      gzip: false,
      conditional: 'if-none-match' in req.headers || 'if-modified-since' in req.headers,
      body: 0,
      expected: release.get(path === '/play' ? '/index.html' : path.split('?', 1)[0]!)?.length ?? 0,
      wire: 0,
    }
    responses.push(row)
    res.on('finish', () => {
      row.status = res.statusCode
      row.gzip = res.getHeader('content-encoding') === 'gzip'
      row.body = Number(res.getHeader('content-length'))
      row.wire = socket.bytesWritten - before
    })
  })
  return host
}

interface DeliverySample {
  resources: Resource[]
  interrupted: boolean
}

// High requests these in sequence on the same decoder. Avoid inspecting the
// worker while it is still building the 8K day mip chain. Socket completion
// alone does not mean that the browser has published its Resource Timing.
const promotions = ['/worlds/earth/day-8192.webp', '/worlds/earth/lights-8192.bin']

export async function collectDelivery(
  ledger: readonly ResponseBytes[],
  read: () => Promise<DeliverySample>,
  timeout = 30000,
) {
  let latest: DeliverySample | undefined
  await expect
    .poll(
      async () => {
        const missing = promotions.find((path) => !ledger.some((r) => r.path === path))
        if (missing) return 'Waiting for request ' + missing
        const writing = ledger.find((r) => !r.status)
        if (writing) return 'Waiting for response ' + writing.path

        const count = ledger.length
        latest = await read()
        if (latest.interrupted) return // Let coldProfile reject this opening immediately.
        if (ledger.length !== count) return 'New request during collection ' + ledger[count]!.path

        // A shared favicon timing cannot cover a second HTTP response.
        // Keep the complete, unfiltered sample for coldProfile to validate.
        const available = latest.resources.filter((r) => r.end > 0 && r.transfer > 0)
        for (const { path } of ledger) {
          const index = available.findIndex(
            (r) =>
              r.path === path &&
              (!path.startsWith('/worlds/earth/') || r.source.startsWith('/assets/decode.worker-')),
          )
          if (index < 0) return 'Waiting for resource timing ' + path
          available.splice(index, 1)
        }
      },
      { timeout, message: 'Incomplete cold delivery' },
    )
    .toBeUndefined()
  assert.ok(latest)
  return latest
}

export function timings(pageOrigin: number | null): Resource[] {
  // Page entries already share the flight-ready clock. In WebKit, reading
  // timeOrigin again shifted navigation start from zero to -0.02 ms.
  // Only workers have a different origin to translate.
  const offset = pageOrigin === null ? 0 : performance.timeOrigin - pageOrigin
  return performance
    .getEntries()
    .filter(
      (e): e is PerformanceResourceTiming =>
        e.entryType === 'navigation' || e.entryType === 'resource',
    )
    .map((e) => {
      const resource = new URL(e.name)
      if (resource.origin !== location.origin) throw Error('Foreign resource')
      return {
        path: resource.pathname + resource.search,
        source: location.pathname,
        start: e.startTime + offset,
        end: e.responseEnd && e.responseEnd + offset,
        encoded: e.encodedBodySize,
        decoded: e.decodedBodySize,
        timingStatus: e.responseStatus,
        transfer: e.transferSize,
        serviceWorker: e.workerStart > 0,
      }
    })
}

async function flight(page: Page) {
  await page.waitForFunction(
    () => document.body.dataset.flight || !document.querySelector<HTMLElement>('#retry')!.hidden,
    undefined,
    { timeout: 60000 },
  )
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active')
  await expect(page.locator('#space')).toBeVisible()
  await expect(page.locator('.alt')).toHaveText('400.0')
}

async function probe(browser: Browser, name: string, backend: string, sha: string) {
  responses = []
  const viewport = { width: 1280, height: 800 }
  const page = await browser.newPage({ viewport })
  const errors: string[] = []
  const failures: { path: string; error: string }[] = []
  const record: Record<string, unknown> = {
    sha,
    name,
    version: browser.version(),
    software: true,
    viewport,
    responses,
    errors,
    failures,
  }
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('crash', () => errors.push('Page crashed'))
  page.on('requestfailed', (r) =>
    failures.push({ path: new URL(r.url()).pathname, error: r.failure()?.errorText ?? 'unknown' }),
  )
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.setDefaultTimeout(30000)
  try {
    await page.addInitScript(() => {
      const interrupt = () => {
        document.documentElement.dataset.interrupted = 'yes'
      }
      window.addEventListener('pagehide', interrupt)
      document.addEventListener('visibilitychange', interrupt)
      performance.addEventListener('resourcetimingbufferfull', interrupt)
      if (document.hidden) document.addEventListener('DOMContentLoaded', interrupt)
    })
    const response = await page.goto(url)
    assert.equal(response?.status(), 200)
    assert.equal(page.url(), url)
    // Include the entire guest briefing in cold delivery and time to flight.
    await page.getByRole('button', { name: 'Fly on my own' }).click()
    await flight(page)
    const facts = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#space')!
      const ready = performance.getEntriesByName('flight-ready', 'mark')
      const sky = performance.getEntriesByName('sky-submitted', 'mark')[0] as PerformanceMark
      const scenes = performance.getEntriesByName('scene-budget', 'mark') as PerformanceMark[]
      const scene = scenes.find((entry) => entry.detail.phase === 'adopted')
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
      return {
        build: document.documentElement.dataset.build,
        ua: navigator.userAgent,
        backend: canvas.dataset.backend,
        preset: scene?.detail.views.at(-1)?.preset,
        adoptedMs: scene?.startTime,
        width: canvas.width,
        height: canvas.height,
        dpr: devicePixelRatio,
        navigation: nav.type,
        redirects: nav.redirectCount,
        isolated: crossOriginIsolated,
        origin: performance.timeOrigin,
        readyMs: ready.length === 1 ? ready[0]!.startTime : -1,
        skyMs: sky?.startTime,
        stars: sky?.detail.count,
        system: sky?.detail.system,
      }
    })
    record.facts = facts
    assert.equal(facts.build, sha)
    assert.equal(facts.navigation, 'navigate')
    assert.equal(facts.redirects, 0)
    assert.ok(facts.isolated && facts.width === viewport.width && facts.height === viewport.height)
    assert.equal(facts.backend, backend)
    assert.equal(facts.preset, 'high')
    assert.equal(facts.system, 'sun')
    assert.equal(facts.stars, 7152)
    assert.ok(facts.skyMs > 0 && facts.adoptedMs && facts.skyMs <= facts.adoptedMs)
    assert.ok(facts.adoptedMs <= facts.readyMs)
    await expect(page.locator('.mass')).toHaveText('18000 kg')
    const png = await page.screenshot({ path: out + '/' + name + '.png' })
    record.picture = await sample(page, png)
    await page.keyboard.down('Space')
    await expect(page.locator('.thrust')).toHaveText('100%', { timeout: 15000 })
    await expect(page.locator('.mass')).toHaveText(/^1[0-7]\d{3} kg$/, { timeout: 15000 })
    await page.keyboard.up('Space')
    await expect(page.locator('.thrust')).toHaveText('0%', { timeout: 15000 })
    await page.keyboard.press('v')
    await expect(page.locator('.cycleView span')).toHaveText('cockpit', { timeout: 15000 })
    await page.waitForFunction(() =>
      ['/craft.bin', '/earth-detail.bin', '/catalogue/bright-4.4.bin'].every(
        (p) => performance.getEntriesByName(location.origin + p).length > 0,
      ),
    )
    const { resources, interrupted } = await collectDelivery(responses, async () => {
      const resources = await page.evaluate(timings, null)
      record.resources = resources
      for (const worker of page.workers())
        resources.push(...(await worker.evaluate(timings, facts.origin)))
      const interrupted = await page.evaluate(
        () => document.hidden || !!document.documentElement.dataset.interrupted,
      )
      return { resources, interrupted }
    })
    const profile = coldProfile(facts.readyMs, resources, responses, interrupted)
    record.profile = profile
    // Chrome can signal ERR_ABORTED after the worker consumed the entire
    // response. Require a unique 200 timing with both sizes verified above.
    for (const failure of failures) {
      const matches = resources.filter((r) => r.path === failure.path)
      assert.ok(
        failure.error === 'net::ERR_ABORTED' &&
          failure.path.startsWith('/worlds/earth/') &&
          matches.length === 1 &&
          matches[0]!.timingStatus === 200 &&
          matches[0]!.source.startsWith('/assets/decode.worker-'),
        JSON.stringify(failure),
      )
      console.warn(name, 'Completed decoder response despite', failure)
    }
    const { initial, streamed, ...summary } = profile
    // The optional field must stay off the launch path on every engine.
    const supplement = streamed.filter((r) => r.path === '/catalogue/bright-4.4.bin')
    assert.equal(supplement.length, 1)
    assert.equal(supplement[0]!.decoded, 162280)
    console.log(
      JSON.stringify({
        name,
        version: browser.version(),
        backend,
        ...summary,
        early: initial.length,
        later: streamed.length,
      }),
    )
    assert.equal(profile.delivery, 'pass', 'Initial response bytes over budget')
    if (profile.softwareTime === 'fail')
      console.warn('::warning::' + name + ' exceeded 6 s on software graphics')
    assert.deepEqual(errors, [])
  } catch (error) {
    record.failure = String(error)
    await page.screenshot({ path: out + '/' + name + '-failure.png' }).catch(() => {})
    throw error
  } finally {
    writeFileSync(out + '/' + name + '.json', JSON.stringify(record, null, 2))
    await page.close()
  }
}

async function recovery(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await page.route('**/worlds/earth/**', (route) => route.abort())
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly on my own' }).tap()
    await expect(page.locator('#retry')).toBeVisible({ timeout: 30000 })
    await expect(page.locator('#status')).toContainText('Earth imagery could not load')
    await expect(page.locator('#space')).toBeHidden()
    await expect(page.locator('.tgu')).toHaveCount(0)
    await page.screenshot({ path: out + '/retry.png' })
    await page.unrouteAll()
    await page.locator('#retry').tap()
    await flight(page)
    await page.locator('.cycleView').tap()
    await expect(page.locator('.cycleView span')).toHaveText('cockpit')
    await page.screenshot({ path: out + '/recovered.png' })
  } finally {
    await page.close()
  }
}

const args = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
]
if (import.meta.main) {
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  mkdirSync(out, { recursive: false })
  const host = deliveryHost()
  host.listen(4173, '127.0.0.1')
  await once(host, 'listening')
  try {
    for (const [name, engine, options, backend] of [
      ['chromium', chromium, { args }, 'webgpu'],
      ['chrome', chromium, { channel: 'chrome' }, 'webgl2'],
      ['webkit', webkit, {}, 'webgl2'],
      ['firefox', firefox, {}, 'webgl2'],
      ['edge', chromium, { channel: 'msedge' }, 'webgl2'],
    ] as const) {
      const browser = await engine.launch(options)
      try {
        await probe(browser, name, backend, sha)
        if (name === 'chrome') await recovery(browser)
      } catch (error) {
        console.error(name, error)
        process.exitCode = 1
      } finally {
        await browser.close()
      }
    }
  } finally {
    await host[Symbol.asyncDispose]()
  }
}
