import { expect, test } from '@playwright/test'
import { playerSelection } from '../../src/core/cloudProtocol.ts'
import { installFiles } from '../../tools/host-build.ts'
import { createHost } from '../../tools/host.ts'
import { issuer, listen } from '../cloudFixture.ts'
import { pilotHost } from './testPilot.ts'

test('return visits fetch current HTML and reuse homepage images and flight assets', async ({
  playwright,
  browserName,
  channel,
}) => {
  // WebKit's private contexts bypass the network cache for fetch(). An
  // empty profile path gives each run a fresh, disposable browser profile.
  const context = await playwright[browserName].launchPersistentContext(
    '',
    channel ? { channel } : {},
  )
  const hosts: string[] = []
  const host = createHost('dist', { hosts })
  // Playwright routing disables the browser cache. Count actual requests at the origin.
  const requests: string[] = []
  host.prependListener('request', (request) => requests.push(request.url!))
  try {
    const origin = await listen(host)
    hosts.push(new URL(origin).host)
    const page = await context.newPage()
    async function visit() {
      await page.goto(origin)
      await page.locator('.scene .earth').evaluate((image: HTMLImageElement) => image.decode())
      const modelBytes = await page.evaluate(async () => {
        const response = await fetch('/craft.bin', { credentials: 'omit', redirect: 'error' })
        return (await response.arrayBuffer()).byteLength
      })
      expect(modelBytes).toBeGreaterThan(0)
    }
    await visit()
    await page.goto(origin + '/privacy.html')
    await visit()
    expect(requests.filter((url) => url === '/')).toHaveLength(2)
    for (const path of ['/home-earth.jpg', '/home.css', '/home-session.js', '/craft.bin'])
      expect(
        requests.filter((url) => url === path),
        path,
      ).toHaveLength(1)
  } finally {
    await context.close()
    host.closeAllConnections()
    await host[Symbol.asyncDispose]()
  }
})

test('the homepage offers a guest launch without loading flight or account code', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const requests: URL[] = []
  page.on('request', (request) => requests.push(new URL(request.url())))
  await page.goto('/?utm_source=friend')
  await expect(page.getByRole('heading', { level: 1, name: 'The Great Unknown' })).toBeVisible()
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(/\S+@\S+/)
  await expect(page.locator('[data-account]:visible')).toHaveCount(0)
  await expect(page.locator('header').getByRole('link', { name: 'TGU' })).toBeVisible()
  await expect(page.locator('header').getByRole('link', { name: 'Sign in' })).toHaveCount(0)
  await expect(page.locator('main .actions a:visible')).toHaveText(['Play now', 'Play now'])
  await expect(page.locator('.launch-note')).toHaveText('Flights autosave in this browser.')
  await expect(page.locator('#modes')).not.toContainText('Guest save')
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([])
  await expect(page.locator('.actions a[href="/play?intro=1"]:visible')).toHaveCount(2)
  await expect(page.locator('#game .feature')).toHaveCount(6)
  await expect(page.locator('#game img[loading=lazy], #observatory img[loading=lazy]')).toHaveCount(
    7,
  )
  await expect(page.getByRole('heading', { name: 'Return to a world you named' })).toBeAttached()
  await expect(page.locator('[data-cloud]:visible')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute(
    'href',
    'https://github.com/BrendanH18/thegreatunknown',
  )
  await expect(page.locator('#saves, a[href="#saves"]')).toHaveCount(0)
  await expect(page.locator('canvas, script:not([src="/home-session.js"]), iframe')).toHaveCount(0)
  await expect(page.locator('script[src="/home-session.js"]')).toHaveCount(1)
  await page.getByText('Saturn', { exact: true }).click()
  await expect(page.locator('.scene .saturn')).toBeVisible()
  await expect(page.locator('.scene .earth')).toBeHidden()
  const origin = new URL(page.url()).origin
  expect(
    requests.every(
      (url) =>
        url.origin === origin &&
        (/^(?:\/|\/home[-.][\w.]+|\/horizon\.svg)$/.test(url.pathname) ||
          installFiles.has(url.pathname)),
    ),
  ).toBe(true)
  await page.getByRole('link', { name: 'The game', exact: true }).click()
  const moon = page.locator('#game .feature').first()
  await expect(moon.getByRole('heading')).toHaveText('Step onto the Moon')
  const landing = moon.getByRole('link', { name: 'Try a Moon landing' })
  await expect(landing).toHaveAttribute('href', '/play?seed=1&body=moon&lat=15&lon=112')
  await expect(landing).toHaveAccessibleDescription(
    'Start 25 m up, no account needed. Saves as your Sandbox flight.',
  )
  expect((await landing.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(moon.locator('a img')).toHaveCount(0)
  const captures = page.locator('#game figure.capture img')
  await expect(captures).toHaveCount(6)
  await expect(page.locator('a[href$=".jpg"]')).toHaveCount(0)
  await expect(captures.first()).toBeInViewport()
  for (const capture of await captures.all()) {
    await expect(capture).toHaveAccessibleName(/\w+/)
    await capture.scrollIntoViewIfNeeded()
    await expect
      .poll(() => capture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(1280)
  }
  await page.getByRole('link', { name: 'Play now' }).last().click()
  await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
  await expect(page.getByRole('button')).toHaveText(['Start tutorial', 'Fly on my own'])
  await page.getByRole('button', { name: 'Fly on my own' }).click()
  await expect(page).toHaveURL(origin + '/play')
  await expect(page.locator('#space')).toBeVisible({ timeout: 45000 })
})

test('only occupied guest starts describe the choice to continue or start over', async ({
  page,
}) => {
  const { origin, close } = await pilotHost()
  const other = await page.context().newPage()
  const requests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== origin || url.pathname.startsWith('/api/')) requests.push(url.pathname)
  })
  const replaceKeys = (...keys: (string | [string, string | number])[]) =>
    other.evaluate(
      (keys) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('thegreatunknown-archive', 1)
          open.onupgradeneeded = () => open.result.createObjectStore('slots')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const db = open.result
            const tx = db.transaction('slots', 'readwrite')
            const store = tx.objectStore('slots')
            store.clear()
            // A value read cannot distinguish these entries from missing keys.
            for (const key of keys) store.put(undefined, key)
            tx.oncomplete = () => resolve()
            tx.onabort = () => reject(tx.error)
            db.close()
          }
        }),
      keys,
    )
  try {
    await other.goto(origin + '/about.html')
    await replaceKeys('sol', 'sandbox', ['before-transfer', 'unknown'])
    await page.goto(origin + '/#modes')
    const cards = page.locator('#modes')
    const link = (name: string) => cards.getByRole('link', { name, exact: true })
    const saved = /Guest save · Continue or start over/
    await expect(link('Earth').getByText(saved)).toBeVisible()
    await expect(link('Earth')).toHaveAccessibleDescription(saved)
    await expect(link('The Great Unknown')).not.toHaveAccessibleDescription(saved)
    await expect(link('Launch Sandbox')).toHaveAccessibleDescription(saved)
    await expect(page.locator('.actions a:first-child')).toHaveText([
      'Continue playing',
      'Continue playing',
    ])
    await link('Earth').focus()
    await page.keyboard.press('Tab')
    await expect(link('The Great Unknown')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(link('Launch Sandbox')).toBeFocused()

    // A selected pilot can share this browser without inheriting any guest hints.
    const selection = playerSelection(issuer)
    await other.evaluate((key) => localStorage.setItem(key, 'user_Selected'), selection)
    await expect(page.locator('header [data-account]')).toHaveText('Account')
    await expect(cards).not.toContainText(saved)
    await replaceKeys('unknown')
    await other.evaluate((key) => localStorage.removeItem(key), selection)
    await expect(link('The Great Unknown')).toHaveAccessibleDescription(saved)
    await expect(link('Earth')).not.toHaveAccessibleDescription(saved)
    await expect(link('Launch Sandbox')).not.toHaveAccessibleDescription(saved)

    // An interruption key alone has no mode. Keep ordinary resume available.
    await replaceKeys(['autosave', 1])
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(cards).not.toContainText(saved)
    await expect(page.getByRole('link', { name: 'Continue playing' })).toHaveCount(2)
    expect(requests).toEqual([])
  } finally {
    await other.close()
    await close()
  }
})

test('blocked storage leaves the homepage launch links usable', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'indexedDB'])
      Object.defineProperty(window, key, {
        get() {
          throw new DOMException('Storage blocked', 'SecurityError')
        },
      })
  })
  await page.goto('/#modes')
  await expect(page.locator('#modes')).not.toContainText('Guest save')
  await expect(page.locator('.actions [data-play]')).toHaveText(['Play now', 'Play now'])
  await page.locator('#modes').getByRole('link', { name: 'Earth', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
  expect(errors).toEqual([])
})

test('game information and privacy are public without scripts or an account', async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  try {
    await page.goto('/play')
    const info = page.getByRole('navigation', { name: 'Game information' })
    await expect(info.getByText('Privacy policy')).toHaveAttribute('href', '/privacy.html')
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    await info.getByText('About the game').click()
    const origin = new URL(page.url()).origin
    for (const [path, title] of [
      ['about', 'The Great Unknown'],
      ['privacy', 'Privacy policy'],
    ] as const) {
      if (path === 'privacy')
        await page.locator('footer').getByRole('link', { name: 'Privacy policy' }).click()
      await expect(page).toHaveURL(origin + '/' + path + '.html')
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
      await expect(page.locator('script, iframe, form, meta[name="flight-account"]')).toHaveCount(0)
      const mail = page.locator('a[href^="mailto:"]')
      for (const [width, height] of [
        [1200, 860],
        [360, 740],
      ] as const) {
        await page.setViewportSize({ width, height })
        expect(await page.locator('html').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
          true,
        )
        const dir = process.env.TGU_CLOUD_EVIDENCE
        if (dir)
          await page.screenshot({
            path: `${dir}/${test.info().project.name}-${path}-${width}.png`,
            fullPage: true,
          })
      }
      if (path === 'about') {
        await expect(mail).toHaveCount(0)
        await expect(page.locator('body')).not.toContainText(/\S+@\S+/)
        await expect(page.locator('[data-account]:visible')).toHaveCount(0)
        await expect(page.locator('[data-play][href="/play?intro=1"]:visible')).toHaveCount(2)
        const modes = page.locator('#modes')
        await expect(modes).not.toContainText('Guest save')
        await expect(modes.getByRole('heading', { level: 3 })).toHaveText([
          'Exploration',
          'Sandbox',
        ])
        await expect(
          modes.getByRole('region', { name: 'Exploration' }).getByRole('link'),
        ).toHaveCount(2)
        await expect(modes.getByRole('region', { name: 'Sandbox' }).getByRole('link')).toHaveCount(
          1,
        )
        await expect(modes.getByRole('link')).toHaveCount(3)
        for (const [name, mode] of [
          ['Earth', ''],
          ['The Great Unknown', '&mode=unknown'],
          ['Launch Sandbox', '&mode=sandbox'],
        ] as const) {
          const link = modes.getByRole('link', { name, exact: true })
          await expect(link).toHaveAttribute('href', '/play?intro=1' + mode)
          await expect(link).toHaveAccessibleDescription(/\w+/)
        }
        await expect(page.locator('#observatory')).toContainText('black hole')
        await expect(page.locator('footer')).toContainText('Privacy policy')
      } else {
        const policy = page.getByRole('main')
        await expect(policy.locator('time')).toHaveAttribute('datetime', '2026-12-27')
        await expect(mail).toHaveAccessibleName('b9238156@gmail.com')
        await expect(mail).toHaveAttribute('href', 'mailto:b9238156@gmail.com')
        await expect(mail).toBeVisible()
        await expect(policy).not.toContainText('consent screen')
        for (const detail of [
          'Guest flights stay in this browser',
          'your flights automatically sync to your account',
          'At signup or in account settings you can choose to transfer your guest flights',
          'session cookies',
          'in-game location or Observatory target',
          'surface expeditions, docking history, refits and mission progress',
          'latest three cloud versions per slot',
          'private PostgreSQL database',
          'private object storage',
          'browser and server send Sentry only',
          'sign-in tokens, personal content, free-form messages and save data',
          'no session replays or performance measurements',
          'IP address',
          'advertising networks or data brokers',
          'Flights → New & saved flights → Export',
          'Account → Manage account → Security → Delete account',
          'expires after one hour',
          'no scheduled backups of the save index',
          '89 days for monthly copies',
          'revoke the game’s access',
          'Children under 13',
        ])
          await expect(policy).toContainText(detail)
        await expect(policy.getByRole('link', { name: 'Sentry software licence' })).toHaveAttribute(
          'href',
          '/licenses/sentry.txt',
        )
        const providers = policy.getByRole('navigation', { name: 'Provider privacy policies' })
        for (const [name, href] of Object.entries({
          Clerk: 'https://clerk.com/legal/privacy',
          Google: 'https://policies.google.com/privacy',
          GitHub:
            'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement',
          Railway: 'https://railway.com/legal/privacy',
          Cloudflare: 'https://www.cloudflare.com/privacypolicy/',
          Sentry: 'https://sentry.io/privacy/',
        }))
          await expect(providers.getByRole('link', { name, exact: true })).toHaveAttribute(
            'href',
            href,
          )
        await policy
          .getByRole('link', { name: 'How to access, export or delete your data' })
          .click()
        await expect(
          policy.getByRole('heading', { name: 'Access, correction and deletion' }),
        ).toBeInViewport()
        await policy.getByRole('link', { name: 'support email' }).click()
        await expect(mail).toBeInViewport()
      }
    }
    for (const request of requests)
      expect(
        [
          '/about.html',
          '/privacy.html',
          '/pilot.css',
          '/horizon.svg',
          ...installFiles.keys(),
          '/home.css',
          '/home-earth.jpg',
          '/home-jupiter.jpg',
          '/home-saturn.jpg',
          '/home-planner.jpg',
          '/home-field.jpg',
          '/home-station.jpg',
          '/home-mission.jpg',
          '/home-return.jpg',
          '/home-atlas.jpg',
          '/home-lens.jpg',
        ].map((path) => origin + path),
      ).toContain(request)
  } finally {
    await page.close()
  }
})

test('software notices are reachable and decoded correctly', async ({ page }) => {
  await page.goto('/?graphics')
  const notices = page.getByRole('navigation', { name: 'Software licences' })
  const rapier = notices.getByRole('link', { name: 'Rapier' })
  await expect(rapier).toHaveAttribute('href', '/licenses/rapier.txt')
  await rapier.press('Enter')
  await expect(page).toHaveURL(/\/licenses\/rapier\.txt$/)
  const text = await page.locator('body').innerText()
  for (const credit of [
    'Apache License',
    'Copyright 2020 Dimforge EURL',
    'Copyright 2020 Sébastien Crozet',
    'base64-js 1.5.1',
    'tslib 2.4.1',
    'Khaled Mamou',
    'Unicode, Inc.',
    'https://raw.githubusercontent.com/dimforge/rapier/b716d375efc0201003f0cd9ef7168eee0b62c177/src/data/arena.rs',
  ]) {
    expect(text).toContain(credit)
  }
  expect(text).not.toContain('\uFFFD')
  await page.goto('/?graphics')
  await notices.getByRole('link', { name: 'Three.js' }).click()
  await expect(page).toHaveURL(/\/licenses\/three\.txt$/)
  await expect(page.locator('body')).toContainText('Copyright © 2010-2026 three.js authors')
})
