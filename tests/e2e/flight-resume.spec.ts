import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { digest } from '../../tools/cloud/storage'
import { testPilot } from './testPilot'
import { flightStorage } from './flightStorage'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const opened = (page: Page) =>
  expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
const warning = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
const capture = async (page: Page, view: string) => {
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({
      path: process.env.RESUME_CAPTURE + '/' + test.info().project.name + '-' + view + '.png',
    })
}
async function settings(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
}
async function flights(page: Page) {
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(button(page, 'Save flight')).toBeEnabled(ready)
}
async function hide(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    try {
      document.dispatchEvent(new Event('visibilitychange'))
    } finally {
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000)
  await settings(page)
})

test('recover a guest scan and hidden-tab target without overwriting the manual save', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 1050, height: 760 })
  await page.goto('/play')
  await button(page, 'Fly on my own').click()
  await opened(page)
  await flights(page)
  await button(page, 'Save flight').click()
  const load = button(page, 'Load Sol Campaign')
  await expect(load).toHaveAccessibleDescription(
    /Earth orbit · 0 worlds surveyed · Saved today at \d\d:\d\d/,
    ready,
  )
  const first = (await flightStorage(page, 'sol'))!.manual
  expect(first.revision).toBe(1)
  expect(first.stamp?.digest).toBe(first.digest)
  expect(first.stamp?.savedAt).toBeGreaterThan(0)
  expect(await warning(page)).toBe(false)
  await button(page, 'Return to flight').click()
  await button(page, /^Scan/).click()
  await expect(button(page, /^Collect/)).toBeEnabled(ready)
  const storage = () => flightStorage(page, 'sol')
  await expect
    .poll(async () => (await storage())?.auto, ready)
    .toMatchObject({ mode: 'sol', frame: 'earth', surveys: 1, target: 'earth' })
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await hide(page)
  await expect
    .poll(async () => (await storage())?.auto, ready)
    .toMatchObject({ surveys: 1, target: 'moon' })
  expect((await storage())?.manual).toEqual(first)
  expect(await warning(page)).toBe(true)

  const prompts: string[] = []
  page.on('dialog', (dialog) => {
    prompts.push(dialog.type())
    void dialog.accept()
  })
  await page.reload()
  if (browserName === 'chromium') expect(prompts).toEqual(['beforeunload'])
  const recover = button(page, 'Recover Sol Campaign')
  await expect(recover).toHaveAccessibleDescription(
    /Autosave · Earth orbit · 1 world surveyed · Saved today/,
    ready,
  )
  await expect(button(page, 'Continue Sol Campaign')).toHaveAccessibleDescription(
    /On this device · Earth orbit · 0 worlds surveyed · Saved today/,
  )
  await expect(page.locator('#status')).toContainText(
    'The next autosave replaces this recovery copy',
  )
  await expect(button(page, 'New flight')).toBeVisible()
  await expect(recover).toBeFocused()
  await capture(page, 'recovery')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(button(page, 'New flight')).toBeInViewport()
  await capture(page, 'phone-recovery')
  await recover.click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  expect((await storage())?.manual).toEqual(first)
  await flights(page)
  await button(page, 'Save flight').click()
  const prompt = page.getByRole('alertdialog')
  await expect(prompt).toContainText(/Earth orbit · 0 worlds surveyed · Saved today/)
  await expect(prompt).not.toContainText(/Seed|Rev |J2000/)
  await capture(page, 'phone-replace')
  await button(page, 'Replace save').click()
  await expect(load).toHaveAccessibleDescription(
    /Earth orbit · 1 world surveyed · Saved today/,
    ready,
  )
  expect((await storage())?.manual.revision).toBe(2)
  expect((await storage())?.auto).toBeNull()
  expect(await warning(page)).toBe(false)
  await capture(page, 'phone-saves')
  prompts.length = 0
  await page.reload()
  await opened(page)
  expect(prompts).toEqual([])
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  expect(await warning(page)).toBe(false)
})

test('an edit made as the tab closes is kept, and a stale Recover choice yields to a newer copy', async ({
  page,
  context,
}) => {
  await page.goto('/play?mode=sandbox')
  await opened(page)
  await button(page, 'Select target').click()
  // Leave in the same task as the choice, before another frame can draw.
  await button(page, 'Moon').evaluate((moon: HTMLElement) => {
    moon.click()
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const copy = async () => (await flightStorage(page, 'sandbox'))?.auto
  await expect.poll(copy, ready).toMatchObject({ target: 'moon' })
  page.on('dialog', (dialog) => void dialog.accept())
  await page.goto('/play')
  await expect(button(page, 'Recover Sandbox')).toBeVisible(ready)
  const other = await context.newPage()
  await settings(other)
  await other.goto('/play')
  await button(other, 'Recover Sandbox').click(ready)
  await opened(other)
  await button(other, 'Select target').click()
  await button(other, 'Mars').click()
  await hide(other)
  await expect.poll(copy, ready).toMatchObject({ target: 'mars' })
  const newer = await copy()
  await button(page, 'Recover Sandbox').click()
  await expect(page.locator('#status')).toContainText('Could not load that flight', ready)
  await expect(button(page, 'Recover Sandbox')).toBeVisible(ready)
  expect(await copy()).toEqual(newer)
  await button(page, 'Recover Sandbox').click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
})

test('a recovery-only guest can use Continue playing and special links leave that copy alone', async ({
  page,
}) => {
  await page.goto('/play?mode=sandbox')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await hide(page)
  const read = async () => (await flightStorage(page, 'sandbox'))?.auto
  await expect.poll(read, ready).toMatchObject({ mode: 'sandbox', target: 'moon' })
  await page.goto('/')
  const saved = await read()
  const resume = page.getByRole('link', { name: 'Continue playing' })
  await expect(resume).toHaveCount(2)
  await resume.first().click()
  await expect(button(page, 'Recover Sandbox')).toBeVisible(ready)
  await expect(page.locator('#status')).toContainText(
    'The next autosave replaces this recovery copy',
  )
  await button(page, 'New flight').click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth')
  expect(await read()).toEqual(saved)
  await page.goto('/play?seed=42&body=mars')
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
  expect(await warning(page)).toBe(false)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await hide(page)
  await expect.poll(() => warning(page)).toBe(true)
  expect(await read()).toEqual(saved)
  // Retry the explicit Sol launch even though the briefing URL has
  // already been consumed. An ordinary reload would offer Sandbox.
  const boot = '**/assets/boot-*.js'
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route(boot, (route) => route.abort())
  await page.goto('/play?intro=1')
  await expect(page.locator('#retry')).toBeVisible(ready)
  await page.unroute(boot)
  await page.locator('#retry').click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth')
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect.poll(() => warning(page)).toBe(true)
  await hide(page)
  await flights(page)
  await expect(page.locator('.flight-menu > .notice')).toContainText('Autosave paused to protect')
  await capture(page, 'phone-paused')
  expect(await read()).toEqual(saved)
  await button(page, 'Save flight').click()
  await expect(page.locator('.flight-menu > .notice')).toContainText('Flight saved on this device')
  await expect(page.locator('.flight-menu > .notice')).not.toContainText('Autosave paused')
  expect(await warning(page)).toBe(false)
  expect(await read()).toEqual(saved)
  await page.goto('/play?selftest')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'lab', ready)
  expect(await read()).toEqual(saved)
  await page.goto('/play')
  await button(page, 'Recover Sandbox').click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  expect((await flightStorage(page, 'sandbox'))?.manual.revision).toBeUndefined()
})

test('a shared flight can be saved and later progress recovered on reload', async ({ page }) => {
  const link = '/play?seed=42&body=mars'
  await page.goto(link)
  await opened(page)
  await hide(page)
  expect(await warning(page)).toBe(false)
  expect((await flightStorage(page, 'sandbox'))?.auto).toBeFalsy()
  await expect(page).toHaveURL(link)
  await flights(page)
  await button(page, 'Save flight').click()
  await expect(page.locator('.flight-menu > .notice')).toContainText('Flight saved on this device')
  const manual = (await flightStorage(page, 'sandbox'))!.manual
  expect(manual.revision).toBe(1)
  expect(await warning(page)).toBe(false)
  await button(page, 'Return to flight').click()
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect.poll(() => warning(page)).toBe(true)
  await hide(page)
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.auto, ready)
    .toMatchObject({ frame: 'mars', target: 'moon' })
  await expect(page).toHaveURL('/play')
  page.on('dialog', (dialog) => void dialog.accept())
  await page.reload()
  await button(page, 'Recover Sandbox').click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  expect((await flightStorage(page, 'sandbox'))?.manual).toEqual(manual)
})

test('a signed-in pilot continues a cloud-only flight on another device without re-uploading it', async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'chromium',
    'The mock pilot uses the isolated Chromium account fixture',
  )
  const pilot = await testPilot()
  const other = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await pilot.signIn(page)
    await opened(page)
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await button(page, 'Save flight').click()
    await expect(page.locator('.flight-menu > .notice')).toContainText(
      'Cloud copy confirmed',
      ready,
    )
    const onFile = await pilot.saved('sandbox')
    expect(onFile.voyage.snapshot.targetId).toBe('moon')
    const writes: string[] = []
    other.on('request', (req) => {
      if (req.url().includes('/api/saves') && req.method() !== 'GET') writes.push(req.method())
    })
    await settings(other)
    let release!: () => void
    const delayed = new Promise<void>((resolve) => {
      release = resolve
    })
    await other.route(
      pilot.origin + '/api/saves',
      async (route) => {
        await delayed
        await route.continue()
      },
      { times: 1 },
    )
    try {
      await pilot.signIn(other)
      await expect(button(other, 'Continue without checking cloud saves')).toBeVisible(ready)
      await expect(other.locator('body')).not.toHaveAttribute('data-flight', 'active')
    } finally {
      release()
    }
    const resume = button(other, 'Continue Sandbox')
    await expect(resume).toHaveAccessibleDescription(
      /Cloud · Earth orbit · 0 worlds surveyed · Saved today/,
      ready,
    )
    await capture(other, 'phone-cloud')
    await resume.tap()
    await opened(other)
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Moon')
    expect(await warning(other)).toBe(false)
    expect((await flightStorage(other, 'sandbox', true))?.manual.revision).toBe(1)
    expect(await flightStorage(other, 'sandbox')).toBeNull()
    await other.goto(pilot.origin)
    await other.getByRole('link', { name: 'Continue playing' }).first().tap()
    await opened(other)
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Moon')
    expect(writes).toEqual([])
  } finally {
    await other.close()
    await pilot.close()
  }
})

test('a pilot can fly the device save without waiting for a slow cloud', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Uses the isolated account fixture')
  const pilot = await testPilot()
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await pilot.signIn(page)
    await opened(page)
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await opened(page)
    await flights(page)
    await button(page, 'Save flight').click()
    await expect(page.locator('.flight-menu > .notice')).toContainText(
      'Cloud copy confirmed',
      ready,
    )
    const { manual } = (await flightStorage(page, 'sandbox', true))!
    // Another device's save arrives only after this pilot has moved on.
    const newer = {
      id: 'aaaaaaab-1111-4111-8111-bbbbbbbbbbbb',
      digest: 'f'.repeat(64),
      size: 14,
      seed: 42,
      time: 100,
      savedAt: Date.now() + 60_000,
    }
    await page.route(pilot.origin + '/api/saves', async (route) => {
      await delayed
      await route.fulfill({ json: { sol: [], unknown: [], sandbox: [newer] } })
    })
    await page.goto(pilot.origin + '/play')
    await button(page, 'Continue without checking cloud saves').click(ready)
    await opened(page)
    const late = page.waitForResponse('**/api/saves')
    release()
    await late
    await flights(page)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active')
    expect((await flightStorage(page, 'sandbox', true))?.manual).toEqual(manual)
  } finally {
    release()
    await pilot.close()
  }
})

test('let a pilot choose when one release save has no reliable date without rewriting either', async ({
  page,
}) => {
  const rows = [3, 6].map((version) => {
    const file = readFileSync('tests/fixtures/archive/flight-v' + version + '.txt')
    return { text: file.toString(), digest: digest(file) }
  })
  await page.goto('/about.html')
  await page.evaluate(async (rows) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('thegreatunknown-archive', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('slots')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      const tx = db.transaction('slots', 'readwrite')
      const store = tx.objectStore('slots')
      for (const { text, digest } of rows) {
        const { header } = JSON.parse(text)
        store.put({ bytes: new TextEncoder().encode(text), digest }, header.mode)
        store.put(header.revision, ['revision', header.mode])
      }
      // A previous client overwrote this mode after a newer client saved.
      // Its stale sidecar must not decide which of these saves to resume.
      store.put({ digest: rows[1]!.digest, savedAt: Date.now() }, ['saved-at', 'sol'])
      store.put({ digest: rows[1]!.digest, savedAt: Date.now() }, ['saved-at', 'sandbox'])
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  }, rows)
  const sol = (await flightStorage(page, 'sol'))?.manual
  const sandbox = (await flightStorage(page, 'sandbox'))?.manual
  await page.goto('/')
  await page.getByRole('link', { name: 'Continue playing' }).first().click()
  await expect(button(page, 'Continue Sandbox')).toHaveAccessibleDescription(
    /Docked at Meridian .*Saved today/,
    ready,
  )
  const choice = button(page, 'Continue Sol Campaign')
  await expect(choice).toHaveAccessibleDescription(
    /Earth orbit · 1 world surveyed · Save date unavailable/,
  )
  await choice.click()
  await opened(page)
  await expect(button(page, /^Inspect/)).toBeEnabled(ready)
  await flights(page)
  await expect(button(page, 'Load Sandbox')).toHaveAccessibleDescription(
    /Docked at Meridian .*Saved today/,
  )
  expect((await flightStorage(page, 'sol'))?.manual).toEqual(sol)
  expect((await flightStorage(page, 'sandbox'))?.manual).toEqual(sandbox)
})

test('confirmed account navigation bypasses the unsaved-flight prompt', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Uses the isolated account fixture')
  const pilot = await testPilot()
  const dialogs: string[] = []
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type())
    void dialog.accept()
  })
  try {
    await page.route(pilot.origin + '/account', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Pilot account' }),
    )
    await page.goto(pilot.origin + '/play')
    await button(page, 'Fly on my own').click()
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await expect.poll(() => warning(page)).toBe(true)
    await button(page, 'Account').click()
    await button(page, 'Sign in or create account').click()
    await button(page, 'Cancel').click()
    expect(await warning(page)).toBe(true)
    await button(page, 'Sign in or create account').click()
    await button(page, 'Continue').click()
    await expect(page).toHaveURL(pilot.origin + '/account')
    expect(dialogs).toEqual([])
  } finally {
    await pilot.close()
  }
})
