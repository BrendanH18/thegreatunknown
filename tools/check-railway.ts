// Run from Boat with the HTTPS origin and full deployed revision.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { checkInstall } from './check-install.ts'
import { roundTrip } from './isolated-worker.ts'
import { previewHeaders } from './server-policy.ts'
import { accountHeaders } from './cloud/server.ts'
import { publicDsn } from '../src/core/crash.ts'
import { clerkOrigin } from '../src/core/cloudProtocol.ts'

const origin = new URL(process.argv[2]!)
const build = process.argv[3]!
const issuer = process.argv[4]
const legacy = origin.hostname === 'thegreatunknown.up.railway.app'
const noindex = /<meta\s+name="robots"\s+content="noindex"\s*\/?>/i
assert.equal(origin.protocol, 'https:')
assert.equal(origin.href, origin.origin + '/')
assert.match(build, /^[0-9a-f]{40}$/)

function check(
  headers: Record<string, string>,
  path: string,
  policy: Record<string, string> = previewHeaders,
) {
  for (const [name, value] of Object.entries(policy))
    assert.equal(headers[name.toLowerCase()], value, path + ' ' + name)
}

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--disable-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ baseURL: origin.href })
  const errors: string[] = []
  let reports = 0
  // Never write a real event when verifying a hosted guest flight.
  await page.route(/^https:\/\/(?:[\w.-]+\.)?sentry\.io\//, (route) => {
    reports++
    return route.abort()
  })
  const accountRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin === issuer || (url.origin === origin.origin && url.pathname.startsWith('/api/')))
      accountRequests.push(url.pathname)
  })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  if (!legacy) {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const links = (name: string) => page.getByRole('link', { name, exact: true })
    const play = links(issuer ? 'Play as guest' : 'Play now')
    const signIn = links('Sign in')
    const signUp = links('Get started')
    assert.equal(await play.count(), 2)
    assert.equal(await signIn.count(), issuer ? 1 : 0)
    assert.equal(await signUp.count(), issuer ? 2 : 0)
    assert.equal(await page.locator('.intro .actions + [data-cloud]').isVisible(), !!issuer)
    for (const link of await play.all())
      assert.equal(await link.getAttribute('href'), '/play?intro=1')
    for (const link of await signIn.all()) assert.equal(await link.getAttribute('href'), '/account')
    for (const link of await signUp.all())
      assert.equal(await link.getAttribute('href'), '/account?signup')
    await play.first().click()
    await page.getByRole('heading', { name: 'Your first orbit' }).waitFor()
    await page.getByRole('button', { name: 'Fly on my own' }).waitFor()
    await page.getByRole('button', { name: 'Start tutorial' }).click()
    await page.locator('.lesson[data-stage="scan"]').waitFor({ timeout: 60000 })
    assert.equal(page.url(), new URL('/play', origin).href)
    await page.getByRole('button', { name: 'Skip lesson' }).click()
    await page.getByRole('button', { name: 'Replay lesson' }).click()
    await page.locator('.lesson[data-stage="scan"]').waitFor()
    assert.deepEqual(accountRequests, [], 'Guest onboarding contacted the account service')
    assert.deepEqual(errors, [])
    console.log('First orbit, skip and replay verified')
  }
  for (const path of ['/play', '/?selftest']) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
    assert.equal(response?.status(), 200)
    assert.equal(page.url(), new URL(path, origin).href)
    assert.ok(noindex.test(await response!.text()), path + ' must serve noindex before scripts run')
    if (legacy && path === '/play')
      await page.getByRole('button', { name: 'Fly on my own' }).click()
    const accounts = path === '/play' && issuer
    const key = await page
      .locator('meta[name="flight-account"]')
      .evaluateAll((tags) => tags.map((tag) => tag.getAttribute('content')))
    const errorsConfig = await page
      .locator('meta[name="flight-errors"]')
      .evaluateAll((tags) => tags.map((tag) => tag.getAttribute('content')))
    const monitored = path === '/play' && !legacy && process.env.TGU_EXPECT_REPORTING === '1'
    assert.equal(
      errorsConfig.length,
      monitored ? 1 : 0,
      'Unexpected reporting configuration on ' + path,
    )
    if (accounts) {
      assert.equal(key.length, 1)
      assert.equal(clerkOrigin(key[0]!), issuer)
    } else {
      assert.equal(key.length, 0, 'Unexpected account configuration on ' + path)
    }
    const agent = await page.evaluate(() => navigator.userAgent)
    const policy: Record<string, string> = {
      ...(accounts ? accountHeaders(accounts, false, agent) : previewHeaders),
    }
    if (monitored) {
      const target = publicDsn(errorsConfig[0] ?? undefined)
      assert.ok(target, 'A public Sentry project is required')
      const connection = "connect-src 'self' " + target.origin
      const csp = policy['Content-Security-Policy']!
      policy['Content-Security-Policy'] = accounts
        ? csp.replace("connect-src 'self'", connection)
        : csp + '; ' + connection
      policy['Cross-Origin-Embedder-Policy'] = 'require-corp'
      await page.waitForFunction(
        () =>
          typeof window.onerror === 'function' && typeof window.onunhandledrejection === 'function',
      )
    }
    check(response!.headers(), path, policy)
    assert.match(response!.headers()['cache-control'] ?? '', /\bno-store\b/, path)
    const modulePath = await page
      .locator('script[type="module"][src^="/assets/"]')
      .first()
      .getAttribute('src')
    assert.ok(modulePath)
    const module = await page.request.head(modulePath, { maxRedirects: 0 })
    assert.equal(module.status(), 200, modulePath)
    assert.equal(
      module.headers()['cache-control'],
      'public, max-age=31536000, immutable',
      modulePath,
    )
    check(module.headers(), modulePath)
    await page.locator(path === '/play' ? 'body[data-flight="active"]' : '.flight-test').waitFor({
      timeout: 60000,
    })
    assert.equal(await page.locator('html').getAttribute('data-build'), build)
    const isolation = await page.evaluate(roundTrip)
    assert.deepEqual(isolation, { page: true, worker: true, value: 42 })
    const workers = page.workers().filter((worker) => {
      const url = new URL(worker.url())
      return (
        url.origin === origin.origin && /^\/assets\/(stars|terrain)\.worker-/.test(url.pathname)
      )
    })
    assert.ok(workers.length > 0, 'No flight worker on ' + path)
    for (const worker of workers) {
      assert.equal(await worker.evaluate(() => crossOriginIsolated), true)
      const headers = { 'Accept-Encoding': 'identity' }
      const resource = await page.request.get(worker.url(), { headers, maxRedirects: 0 })
      assert.equal(resource.status(), 200)
      check(resource.headers(), worker.url())
      const etag = resource.headers().etag
      assert.ok(etag, 'Missing worker validator')
      const cached = await page.request.get(worker.url(), {
        headers: { ...headers, 'If-None-Match': etag },
        maxRedirects: 0,
      })
      assert.equal(cached.status(), 304)
      check(cached.headers(), worker.url())
      for (const response of [resource, cached]) {
        assert.match(response.headers()['cache-control'] ?? '', /(?:^|,)\s*private\s*(?:,|$)/i)
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(accountRequests, [], 'A guest or device test contacted the account service')
    console.log({ path, build, isolation, workers: workers.map((worker) => worker.url()) })
  }
  for (const [path, maxAge] of [
    ['/home-earth.jpg', 86400],
    ['/home.css', 3600],
    ['/home-session.js', 3600],
    ['/pilot.css', 3600],
    ['/craft.bin', 3600],
  ] as const) {
    const response = await page.request.head(path, { maxRedirects: 0 })
    assert.equal(response.status(), 200, path)
    assert.equal(response.headers()['cache-control'], 'public, max-age=' + maxAge, path)
    check(response.headers(), path)
  }
  for (const [path, status] of [
    ['/health', 200],
    ['/', 200],
    ['/play?seed=42&body=moon', 200],
    ['/about.html', 200],
    ['/privacy.html', 200],
    ['/licenses/sentry.txt', 200],
    ['/robots.txt', 200],
    ['/sitemap.xml', 200],
    ['/account', issuer ? 200 : 404],
    ['/account?signup', issuer ? 200 : 404],
    ['/api/saves', issuer ? 401 : 404],
  ] as const) {
    const response = await page.request.get(path, { maxRedirects: 0 })
    assert.equal(response.status(), status, path)
    assert.match(response.headers()['cache-control'] ?? '', /\bno-store\b/, path)
    if (path === '/robots.txt' || path === '/sitemap.xml') {
      const mime = path === '/robots.txt' ? 'text/plain' : 'application/xml'
      assert.equal(response.headers()['content-type']?.split(';')[0], mime, path)
      if (path === '/sitemap.xml') assert.doesNotMatch(await response.text(), /\/play/)
      else assert.match(await response.text(), /^Allow: \/play$/m)
    }
    if (path.startsWith('/play?') || (path === '/' && legacy)) {
      assert.ok(noindex.test(await response.text()), path + ' must serve noindex')
    } else if (path === '/' || path.endsWith('.html')) {
      assert.doesNotMatch(response.headers()['x-robots-tag'] ?? '', /noindex/i, path)
      assert.ok(!noindex.test(await response.text()), path + ' must remain indexable')
    }
    if (path === '/' && legacy) {
      assert.match(await response.text(), /id="space"/)
    } else if (path === '/') {
      const html = await response.text()
      assert.match(html, /href="\/privacy\.html"/)
      assert.match(html, /\/home-session\.js/)
      assert.equal(html.includes('data-selection='), !!issuer)
      assert.doesNotMatch(html, /id="space"|flight-account/)
    }
    if (path.endsWith('.html')) {
      const html = await response.text()
      assert.match(response.headers()['content-type'] ?? '', /^text\/html\b/i, path)
      assert.match(html, /href="\/privacy\.html"/, path)
      assert.doesNotMatch(html, /<script\b|flight-account|flight-errors/i, path)
      if (path === '/privacy.html') {
        assert.match(html, /href="mailto:b9238156@gmail\.com"/)
        assert.match(html, /href="\/licenses\/sentry\.txt"/)
      } else assert.doesNotMatch(html, /mailto:/i, path)
    }
  }
  assert.equal(reports, 0, 'Unexpected error transmission during the guest journey')
  await checkInstall(page.request, origin)
  console.log('Standalone manifest and all three icon sizes verified')
  const missing = await page.request.get('/assets/missing.worker-probe.js', { maxRedirects: 0 })
  assert.equal(missing.status(), 404)
  assert.doesNotMatch(
    missing.headers()['cache-control'] ?? '',
    /\bimmutable\b|\b(?:max-age|s-maxage)\s*=\s*"?[1-9]/i,
  )
} finally {
  await browser.close()
}
