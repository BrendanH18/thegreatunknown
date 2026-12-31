import { expect, test, type Page } from '@playwright/test'
import { lowDetail } from './lowDetail'
import { testPilot } from './testPilot.ts'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const flight = (page: Page) =>
  expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
const menu = (page: Page) => page.locator('dialog.flight-menu')
const slots = async (page: Page) =>
  (await page.context().storageState({ indexedDB: true })).origins
    .flatMap((origin) =>
      'indexedDB' in origin && Array.isArray(origin.indexedDB) ? origin.indexedDB : [],
    )
    .filter(({ name }) => name.startsWith('thegreatunknown-archive'))
const primary = 'gen/1/10,-1,1/0/start/p0'

test.use({ reducedMotion: 'reduce' })

test.beforeEach(async ({ page, browserName }) => {
  test.setTimeout(180_000)
  await page.setViewportSize(
    browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1180, height: 770 },
  )
  await lowDetail(page)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          if (sessionStorage.getItem('deny'))
            throw new DOMException('Unavailable', 'NotAllowedError')
          sessionStorage.setItem('copied', value)
        },
      },
    })
  })
})

async function inspect(page: Page, name: string, seed = 1) {
  await flight(page)
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(menu(page).locator('h2')).toHaveText(name, ready)
  await expect(menu(page).locator('.current')).toHaveText('Active flight · Seed ' + seed)
}

async function copy(page: Page) {
  await page.evaluate(() => sessionStorage.removeItem('copied'))
  const copy = button(page, 'Copy link')
  await expect(copy).toBeInViewport()
  await copy.click()
  await expect(page.getByText('Link copied', { exact: true })).toBeVisible()
  return new URL((await page.evaluate(() => sessionStorage.getItem('copied')))!)
}

async function capture(page: Page, name: string) {
  if (process.env.SPOT_CAPTURE)
    await page.screenshot({
      path: 'artifacts/spots/' + test.info().project.name + '-' + name + '.png',
    })
}

async function openTaggedSpot(page: Page, path: string, tags: string) {
  const tagged = new URL(path + '&' + tags, page.url())
  const clean = new URL(path + tagged.hash, page.url())
  await page.goto(tagged.href)
  await expect(page).toHaveURL(clean.href, ready)
  await flight(page)
  await expect(page.getByRole('link', { name: 'Open clean link' })).toHaveCount(0)
}

test('a post opens the Moon in the same history entry without keeping its tags', async ({
  page,
}) => {
  const link = '/play?seed=1&body=moon&lat=15&lon=112#pilot'
  await page.goto('/')
  await page.goto('/play?igsh=private&seed=1&body=moon&ref=producthunt&lat=15&lon=112#pilot')
  await expect(page).toHaveURL(link, ready)
  const moon = page.locator('.landingDeck:visible .ldBody')
  await expect(moon).toHaveText('Moon', ready)
  await page.reload()
  await expect(moon).toHaveText('Moon', ready)
  await page.goBack()
  await expect(page).toHaveURL('/')
  await page.goForward()
  await expect(page).toHaveURL(link)
  await expect(moon).toHaveText('Moon', ready)
})

test('a shared approach and rejected links leave the existing campaign intact', async ({
  page,
}, info) => {
  // Each of the seven rejected links boots a new flight and opens Saved flights.
  test.setTimeout(300_000)
  const pilot = info.project.name === 'chromium' ? await testPilot() : null
  try {
    if (pilot) await pilot.signIn(page)
    else await page.goto('/play?mode=sol')
    const base = new URL(page.url()).origin + '/play'
    await inspect(page, 'Exploration · Earth')
    await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
    if (pilot)
      await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = await slots(page)
    expect(original.length).toBeGreaterThan(0)
    const record = await pilot?.saved('sol')
    const writes: string[] = []
    page.on('request', (req) => {
      if (
        new URL(req.url()).pathname.startsWith('/api/') &&
        !['GET', 'HEAD'].includes(req.method())
      )
        writes.push(req.method())
    })
    await openTaggedSpot(
      page,
      '/play?seed=42&body=moon&lat=0&lon=0',
      'fbclid=example&igshid=photo&mibextid=share&twclid=post',
    )
    await expect(page.locator('.landingDeck:visible .ldBody')).toHaveText('Moon', ready)
    await capture(page, 'approach')
    await inspect(page, 'Sandbox', 42)
    await expect(menu(page).locator('.autosave')).toContainText('Saves after landing')
    await expect(page).toHaveURL(base + '?seed=42&body=moon&lat=0&lon=0')
    expect(
      await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
      ),
    ).toBe(true)
    await capture(page, 'flights')
    const link = await copy(page)
    expect(link.origin + link.pathname).toBe(base)
    expect(link.searchParams.get('body')).toBe('moon')
    expect(link.searchParams.get('seed')).toBe('42')
    for (const key of ['lat', 'lon']) {
      expect(link.searchParams.has(key)).toBe(true)
      expect(Number(link.searchParams.get(key))).toBeCloseTo(0, 3)
    }
    const recoverable = [
      '?seed=42&body=moon&fbclid=example&token=private',
      '?seed=42&body=moon&mc_cid=a&mc_unknown=b',
    ]
    for (const query of [
      '?seed=42&body=unknown',
      '?seed=42&body=' + encodeURIComponent(primary) + '&lat=0&lon=2',
      '?body=earth&seed=4&lat=0&lon=-150',
      '?seed=42&body=moon&sound=choice#picture',
      '?seed=42&body=moon&msclkid=a&msclkid=b',
      ...recoverable,
    ]) {
      await page.goto(base + query)
      await flight(page)
      const retry = recoverable.includes(query)
      const notice = page.getByRole('dialog', {
        name: retry ? 'Extra tags on this link' : 'Location unavailable',
      })
      await expect(notice).toContainText('Exploration · Earth')
      const clean = page.getByRole('link', { name: 'Open clean link' })
      if (retry) await expect(clean).toHaveAttribute('href', '/play?seed=42&body=moon')
      else await expect(clean).toHaveCount(0)
      await expect(notice).toContainText('You’re previewing Earth orbit')
      await button(page, 'Start Earth orbit').click()
      await inspect(page, 'Exploration · Earth')
      await expect(page).toHaveURL(base + query)
    }
    expect((await copy(page)).href).toBe(base + '?seed=1&body=earth')
    expect(await slots(page)).toEqual(original)
    if (pilot) expect(await pilot.saved('sol')).toEqual(record)
    expect(writes).toEqual([])
  } finally {
    await pilot?.close()
  }
})

test('a tagged location over a saved flight distinguishes the shared place from Earth', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/play?mode=sol')
  await inspect(page, 'Exploration · Earth')
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  const original = await slots(page)
  const link = '/play?seed=1&body=moon&lat=15&lon=112'
  await page.goto(link + '&unknown=launch')
  const guard = page.getByRole('dialog', { name: 'Extra tags on this link' })
  await expect(guard).toContainText('The shared location did not open', ready)
  await expect(guard).toContainText('You’re previewing Earth orbit')
  const retry = guard.getByRole('link', { name: 'Open clean link' })
  await expect(retry).toBeFocused()
  await expect(retry).toHaveAttribute('href', link)
  const fallback = button(page, 'Start Earth orbit')
  await expect(fallback).toBeInViewport({ ratio: 1 })
  await capture(page, 'tagged-choice')
  await fallback.click()
  await inspect(page, 'Exploration · Earth')
  expect(await slots(page)).toEqual(original)
})

test('a tagged location stays a preview until the pilot explicitly opens the clean link', async ({
  page,
}) => {
  const link = '/play?seed=1&body=moon&lat=15&lon=112'
  const tagged = link + '&unknown=launch#pilot'
  const notice = page.getByRole('complementary', { name: 'Shared location' })
  const retry = page.getByRole('link', { name: 'Open clean link' })
  await page.goto('/play?mode=unknown')
  await inspect(page, 'Exploration · The Great Unknown')
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  const original = await slots(page)
  await page.goto(tagged)
  await flight(page)
  await expect(notice).toContainText('Previewing Earth')
  await expect(retry).toHaveAttribute('href', link)
  await expect(retry).toBeInViewport()
  await expect(page).toHaveURL(tagged)
  await capture(page, 'tagged')
  await button(page, 'Dismiss').click()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  await expect(page).toHaveURL(tagged)
  expect(await slots(page)).toEqual(original)
  await page.reload()
  await flight(page)
  await retry.click()
  await expect(page).toHaveURL(link)
  await expect(page.locator('.landingDeck:visible .ldBody')).toHaveText('Moon', ready)
  await expect(notice).toHaveCount(0)
  await capture(page, 'untagged')
  expect(await slots(page)).toEqual(original)
})

test('a rejected location leaves the latest flight alone until the guest flies', async ({
  page,
}) => {
  await page.goto('/play?mode=unknown')
  await inspect(page, 'Exploration · The Great Unknown')
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  const original = await slots(page)

  const path = '/play?seed=42&body=moon&unknown=chat#pilot'
  for (const rejected of [path, '/play?mode=sol&seed=42&body=moon']) {
    await page.goto(rejected)
    await inspect(page, 'Exploration · Earth')
    await expect(menu(page).locator('.autosave')).toContainText(
      'Autosave starts when you fly',
      ready,
    )
    expect(await slots(page)).toEqual(original)
  }
  await page.goto('/play')
  await inspect(page, 'Exploration · The Great Unknown')

  await page.goto(path)
  await flight(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await inspect(page, 'Exploration · Earth')
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  await expect(page).toHaveURL('/play?unknown=chat#pilot')
  await page.reload()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
})

test('consuming a launch choice cannot turn a mixed link into a location on reload', async ({
  page,
}) => {
  await page.goto('/play?mode=sol&seed=42&body=moon&lat=0&lon=0')
  await inspect(page, 'Exploration · Earth')
  await page.reload()
  await inspect(page, 'Exploration · Earth')
  await expect(page).toHaveURL('/play')

  await page.goto('/play?intro=0&observatory=sun&sound=choice#pilot')
  await flight(page)
  await expect(page).toHaveURL('/play?sound=choice#pilot')
})

test('a seeded home shares a fresh orbit and autosaves after the pilot takes control', async ({
  page,
}) => {
  await page.goto('/play?seed=42&body=' + encodeURIComponent(primary))
  await inspect(page, 'Sandbox', 42)
  const url = await copy(page)
  expect(url.searchParams.get('body')).toBe(primary)
  expect(url.searchParams.size).toBe(2)
  await button(page, 'Return to flight').click()
  await button(page, 'Increase time warp').click()
  await button(page, 'Decrease time warp').click()
  await inspect(page, 'Sandbox', 42)
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  const original = await slots(page)
  await openTaggedSpot(
    page,
    '/play?seed=7&body=saturn',
    'gclid=example&msclkid=ad&gbraid=app&wbraid=web#pilot',
  )
  await expect(page.getByRole('dialog', { name: 'Fly here?' })).toContainText('Sandbox', ready)
  await expect(page.locator('.tgu .mission')).toHaveCSS('visibility', 'hidden')
  await capture(page, 'shared-review')
  await button(page, 'Fly here').click()
  await expect(page.locator('.tgu .mission')).toBeVisible()
  await inspect(page, 'Sandbox', 7)
  expect((await copy(page)).search).toBe('?seed=7&body=saturn')
  expect(await slots(page)).toEqual(original)
  await button(page, 'Load Sandbox').click()
  await button(page, 'Load flight').click()
  await expect(menu(page)).toHaveCount(0, ready)
  await inspect(page, 'Sandbox', 42)
  expect((await copy(page)).href).toBe(url.href)
})

test('leaving a shared Observatory view protects the existing Earth survey', async ({ page }) => {
  await page.goto('/play?mode=sol')
  await flight(page)
  await page.getByRole('button', { name: /^Scan/ }).click()
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled(ready)
  await inspect(page, 'Exploration · Earth')
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  const original = await slots(page)
  await openTaggedSpot(
    page,
    '/play?observatory=sun',
    'utm_source=chat&fbclid=example&_gl=a%26pilot%3Dguest&mc_cid=email&mc_eid=reader#pilot',
  )
  const view = page.getByRole('dialog', { name: 'Observatory', exact: true })
  await expect(view).toHaveAttribute('data-phase', 'ready', ready)
  await expect(view).toHaveAttribute('data-target', 'sun')
  await page.keyboard.press('Escape')
  await expect(view).toHaveCount(0)
  const guard = page.getByRole('dialog', { name: 'Fly here?' })
  await expect(guard).toContainText('1 world surveyed')
  await expect(guard).toContainText('selecting a target')
  await capture(page, 'observatory-review')
  expect(await slots(page)).toEqual(original)
  await guard.getByRole('link', { name: 'Review saved flight' }).click()
  await button(page, 'Continue Exploration · Earth').click(ready)
  await flight(page)
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled(ready)
  expect(await slots(page)).toEqual(original)
})

test('an Observatory link opens the exact view and shares the current target without clipboard access', async ({
  page,
}) => {
  await page.goto('/play?observatory=sun')
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  await expect(deck).toHaveAttribute('data-phase', 'ready', ready)
  await expect(deck).toHaveAttribute('data-target', 'sun')
  expect((await copy(page)).search).toBe('?observatory=sun')
  await button(page, 'Jupiter').click()
  await expect(deck).toHaveAttribute('data-target', 'jupiter')
  await expect(deck).toHaveAttribute('data-phase', 'ready', ready)
  await page.evaluate(() => sessionStorage.setItem('deny', '1'))
  await button(page, 'Copy link').click()
  const fallback = page.getByRole('dialog', { name: 'Copy link manually' })
  await expect(fallback.getByRole('textbox')).toHaveValue(
    new URL(page.url()).origin + '/play?observatory=jupiter',
  )
  await capture(page, 'manual')
  await button(page, 'Done').click()
  await expect(button(page, 'Copy link')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(deck).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
  await inspect(page, 'Exploration · Earth')
})

async function failNextFlightContext(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('lost-canvas')) return
    let failed: HTMLCanvasElement | undefined
    const canvas = HTMLCanvasElement.prototype
    canvas.getContext = new Proxy(canvas.getContext, {
      apply(get, target: HTMLCanvasElement, args: unknown[]) {
        if (
          target.ariaLabel === 'Spaceflight view' &&
          (args[0] === 'webgpu' || args[0] === 'webgl2')
        ) {
          failed ??= target
          if (target === failed) {
            sessionStorage.setItem('lost-canvas', '1')
            return null
          }
        }
        return Reflect.apply(get, target, args)
      },
    })
  })
}

test('a failed graphics context keeps the original link for an explicit retry', async ({
  page,
}) => {
  await failNextFlightContext(page)
  const path = '/play?seed=42&body=saturn'
  await page.goto(path)
  await expect(page.locator('#retry')).toBeVisible(ready)
  await expect(page).toHaveURL(path)
  await page.locator('#retry').click()
  await inspect(page, 'Sandbox', 42)
  expect((await copy(page)).search).toBe('?seed=42&body=saturn')
})

test('a distant start mixed with a shared orbit leaves Earth as the latest flight', async ({
  page,
}) => {
  await page.goto('/play?mode=sol')
  await inspect(page, 'Exploration · Earth')
  await expect(menu(page).locator('.autosave')).toContainText('Autosaved on this device', ready)
  const original = await slots(page)

  // Neither seed belongs to a valid launch. Pausing this preview must not
  // create a distant save or make it the flight selected on the next visit.
  for (const retry of [false, true]) {
    if (retry) await failNextFlightContext(page)
    await page.goto('/play?mode=unknown&galaxy=42&seed=7&body=moon')
    if (retry) {
      await expect(page.locator('#retry')).toBeVisible(ready)
      await page.locator('#retry').click()
    }
    await inspect(page, 'Exploration · The Great Unknown', 1)
    await expect(menu(page).locator('.autosave')).toContainText(
      'Autosave starts when you fly',
      ready,
    )
    await expect(page).toHaveURL('/play')
    expect(await slots(page)).toEqual(original)
  }
  await page.reload()
  await inspect(page, 'Exploration · Earth')
})
