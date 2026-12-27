import { expect, test } from '@playwright/test'
import { installFiles } from '../../tools/host-build.ts'
import { createHost } from '../../tools/host.ts'
import { listen } from '../cloudFixture.ts'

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
