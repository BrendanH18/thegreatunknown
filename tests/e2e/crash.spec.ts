import { expect, test, type Page } from '@playwright/test'
import { publicDsn } from '../../src/core/crash.ts'
import { previewHeaders } from '../../tools/server-policy.ts'
import { roundTrip } from '../../tools/isolated-worker.ts'
import { testPilot } from './testPilot.ts'

const target = publicDsn('https://00000000000000000000000000000000@o0.ingest.us.sentry.io/42')!
const ready = { timeout: 60_000 }
const chunk = /\/assets\/crash-[\w-]{8}\.js$/

// Intercept the fake project before opening any page. No traffic reaches Sentry.
async function observe(page: Page, offline = false) {
  const reports: { body: string; headers: Record<string, string>; url: string }[] = []
  const scripts: string[] = []
  page.on('request', (r) => {
    if (chunk.test(r.url())) scripts.push(r.url())
  })
  await page.route('https://**.sentry.io/**', async (route) => {
    const request = route.request()
    reports.push({
      body: request.postData() ?? '',
      headers: await request.allHeaders(),
      url: request.url(),
    })
    if (offline) return route.abort()
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      body: '{}',
    })
  })
  return { reports, scripts }
}

test('no DSN leaves flight policy unchanged and downloads no reporter', async ({ page }) => {
  test.setTimeout(90_000)
  const { reports, scripts } = await observe(page)
  const response = await page.goto('/play')
  await page.getByRole('button', { name: 'Fly on my own' }).click()
  expect(response!.headers()['content-security-policy']).toBe(
    previewHeaders['Content-Security-Policy'],
  )
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await expect(page.locator('meta[name="flight-errors"]')).toHaveCount(0)
  await page.evaluate(() =>
    window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('Offline') })),
  )
  await page.goto('/privacy.html')
  expect(scripts).toEqual([])
  expect(reports).toEqual([])
})

test('a signed-in flight sends only scrubbed exceptions, with no session or replay traffic', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const pilot = await testPilot(target)
  const { reports, scripts } = await observe(page)
  try {
    const flight = page.waitForResponse(
      (r) => r.request().resourceType() === 'document' && new URL(r.url()).pathname === '/play',
    )
    await pilot.signIn(page)
    const headers = (await flight).headers()
    expect(headers['cross-origin-opener-policy']).toBe('same-origin')
    expect(headers['cross-origin-embedder-policy']).toBe('require-corp')
    const csp = headers['content-security-policy']!.split('; ')
    expect(csp.filter((s) => s.includes(target.origin))).toHaveLength(1)
    expect(csp.some((s) => s.startsWith('connect-src ') && s.includes(target.origin))).toBe(true)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    expect(await page.evaluate(roundTrip)).toEqual({ page: true, worker: true, value: 42 })
    const sha = await page.locator('html').getAttribute('data-build')
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            typeof window.onerror === 'function' &&
            typeof window.onunhandledrejection === 'function',
        ),
      )
      .toBe(true)
    expect(scripts).toHaveLength(1)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Flights').click()
    await button('New & saved flights').click()
    await expect(page.locator('.flight-menu .autosave')).toContainText(
      'Autosaved on this device',
      ready,
    )
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    expect(reports).toEqual([])
    const lateModule = await page.evaluate(async () => {
      // Load a real split module after Resource Timing has run out of space.
      performance.setResourceTimingBufferSize(1)
      const module = document.createElement('script')
      module.type = 'module'
      module.src = document.querySelector<HTMLMetaElement>(
        'meta[name="flight-module-missionTools"]',
      )!.content
      await new Promise<void>((resolve, reject) => {
        module.onload = () => resolve()
        module.onerror = reject
        document.head.append(module)
      })
      if (performance.getEntriesByName(module.src, 'resource').length)
        throw Error('Late module was still in the timeline')
      history.replaceState(null, '', '/play?code=private-fixture#private-fixture')
      document.cookie = 'pilot=private-fixture; SameSite=Strict'
      // Raise an error with account-like data in its message, URL and function.
      const error = new TypeError(
        'Bearer private-fixture, private-fixture@example.org, ship journal',
      )
      const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')!.src
      error.stack =
        'TypeError: private-fixture\n    at late (' +
        module.src +
        ':8:4)\n    at private-fixture (' +
        script +
        '?state=private-fixture:12:6)'
      window.dispatchEvent(
        new ErrorEvent('error', {
          error,
          message: error.message,
          filename: script,
          lineno: 12,
          colno: 6,
        }),
      )
      return new URL(module.src).pathname
    })
    await expect.poll(() => reports.length).toBe(1)
    await page.evaluate(() => {
      const reason = {
        headers: { authorization: 'Bearer private-fixture' },
        save: 'private-fixture',
      }
      window.dispatchEvent(
        new PromiseRejectionEvent('unhandledrejection', { reason, promise: Promise.resolve() }),
      )
    })
    await expect.poll(() => reports.length).toBe(2)
    await page.goto('/privacy.html')
    expect(reports).toHaveLength(2)
    for (const [index, report] of reports.entries()) {
      expect(report.url.startsWith(target.origin + '/api/42/envelope/')).toBe(true)
      expect(report.headers.cookie).toBeUndefined()
      expect(report.headers.authorization).toBeUndefined()
      expect(report.headers.referer).toBeUndefined()
      expect(report.body).not.toMatch(
        /private-fixture|user_|sess_|Bearer |ship journal|\/play|\/api\/saves|breadcrumbs|request_body|replay_id/,
      )
      const envelope = report.body.trim().split('\n')
      expect(envelope).toHaveLength(3)
      expect(JSON.parse(envelope[1]!).type).toBe('event')
      const event = JSON.parse(envelope[2]!)
      expect(event.release).toBe(sha)
      expect(event.sdk.settings.infer_ip).toBe('never')
      expect(event.level).toBe('error')
      expect(event.exception.values[0].mechanism.type).toBe(
        index ? 'onunhandledrejection' : 'onerror',
      )
      for (const field of [
        'request',
        'user',
        'extra',
        'contexts',
        'tags',
        'transaction',
        'breadcrumbs',
      ])
        expect(event).not.toHaveProperty(field)
      if (!index) {
        expect(event.exception.values[0].type).toBe('TypeError')
        expect(event.exception.values[0].stacktrace.frames).toContainEqual({
          filename: lateModule,
          lineno: 8,
          colno: 4,
          in_app: true,
        })
        expect(event.exception.values[0].stacktrace.frames).toContainEqual({
          filename: expect.stringMatching(/^\/assets\/[\w.-]+\.js$/),
          lineno: 12,
          colno: 6,
          in_app: true,
        })
      }
    }
  } finally {
    await pilot.close()
  }
})

test('a missing reporter cannot block a guest from launching and saving', async ({ page }) => {
  test.setTimeout(100_000)
  const pilot = await testPilot(target)
  const { reports, scripts } = await observe(page)
  try {
    await page.route(chunk, (route) => route.abort())
    await page.goto(pilot.origin + '/play')
    await page.getByRole('button', { name: 'Fly on my own' }).click()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Flights').click()
    await button('New & saved flights').click()
    await expect(page.locator('.flight-menu .autosave')).toContainText(
      'Autosaved on this device',
      ready,
    )
    expect(scripts.length).toBeGreaterThan(0)
    expect(reports).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('a startup fault still offers Retry while the reporting service is unreachable', async ({
  page,
}) => {
  test.setTimeout(100_000)
  const pilot = await testPilot(target)
  const { reports } = await observe(page, true)
  try {
    const missing = '**/worlds/earth/**'
    await page.route(missing, (route) => route.abort())
    await page.goto(pilot.origin + '/play')
    await page.getByRole('button', { name: 'Fly on my own' }).click()
    await expect(page.locator('#retry')).toBeVisible(ready)
    await expect(page.locator('#status')).toContainText('Earth imagery could not load')
    await expect.poll(() => reports.length).toBe(1)
    const report = JSON.parse(reports[0]!.body.split('\n')[2]!)
    expect(report.exception.values[0]).toMatchObject({
      value: 'Flight startup failed',
      mechanism: { type: 'flight.startup', handled: true },
    })
    expect(reports[0]!.body).not.toMatch(/Earth imagery|worlds\/earth|\/play/)
    await page.unroute(missing)
    await page.locator('#retry').click()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    expect(reports).toHaveLength(1)
  } finally {
    await pilot.close()
  }
})
