import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { reachable } from '../m6-onboarding/view'
import { autosaved, savedTime } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { litArea } from './litArea'
import { lowDetail, open } from './lowDetail'
import { openPhone } from './testPilot.ts'

const ready = { timeout: 60000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const deck = (page: Page) => page.locator('.landingDeck:visible')
const engine = /\/assets\/rapier-[\w-]+\.js(?:\?.*)?$/
async function capture(page: Page, view: string) {
  if (process.env.LANDING_CAPTURE)
    await page.screenshot({
      path: 'artifacts/expansion/landing/live/' + test.info().project.name + '-' + view + '.png',
    })
}
async function practise(page: Page, world?: 'mars', opened = false) {
  const choose = (name: string) => button(page, name).click()
  if (!opened) {
    await choose('Flights')
    await choose('New & saved flights')
  }
  await choose('Landing')
  await page.getByLabel('Seed', { exact: true }).fill('1')
  if (world) await page.getByRole('combobox', { name: 'World' }).selectOption(world)
  await choose('Practice landing')
  await choose('Start flight')
}

async function moonLink(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Try a Moon landing' }).click()
}

for (const earth of [false, true]) {
  test(`homepage Moon landing and return ${earth ? 'with an Earth save' : 'as a new guest'}`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    await lowDetail(page)
    if (earth) {
      await page.goto('/play?mode=sol')
      await page.getByRole('button', { name: /^Scan/ }).click(ready)
      await button(page, 'Flights').click()
      await button(page, 'New & saved flights').click()
    }
    const original = earth ? await autosaved(page, 'sol') : undefined
    await moonLink(page)
    const panel = deck(page)
    const fromEarth = panel.getByRole('link', { name: 'Fly from Earth' })
    await expect(panel.locator('.ldBody')).toHaveText('Moon', ready)
    await expect(panel.locator('.ldMotion b').first()).toHaveText('25.0')
    await expect(fromEarth).toBeHidden()
    await button(page, 'Cut thrust').click()
    const end = page.getByRole('dialog', { name: 'Flight ended' })
    await expect(end.locator('button.primary')).toHaveText('Try again', ready)
    await expect(end.getByRole('button').first()).toHaveText('Try again')
    await button(page, 'Try again').click()
    await expect(panel.locator('.ldBody')).toHaveText('Moon', ready)
    if (!earth) {
      // Leave in the frame the link appears, before the landing is stored.
      await panel.locator('.ldEarth').evaluate((link: HTMLElement) => {
        const watch = new MutationObserver(() => {
          if (link.hidden) return
          watch.disconnect()
          sessionStorage.setItem('left', String(Date.now()))
          link.click()
        })
        watch.observe(link, { attributeFilter: ['hidden'] })
      })
    }
    await panel.locator('.ldSettle').click()
    await panel.locator('.ldPace').click()
    if (!earth) {
      await expect(button(page, 'Start lesson')).toBeVisible({ timeout: 160_000 })
      const saved = await flightStorage(page, 'sandbox')
      const waited = await page.evaluate(
        () => performance.timeOrigin - Number(sessionStorage.getItem('left')),
      )
      // The link waits up to five seconds for the save. On a slow machine the
      // interruption copy carries the landing instead.
      const late = waited >= 5000 && !saved?.slot.digest
      expect(late ? saved?.auto : saved?.slot).toMatchObject({
        frame: 'moon',
        landed: true,
        mode: 'sandbox',
      })
      return
    }
    await expect(button(page, 'Step outside')).toBeVisible({ timeout: 160_000 })
    await expect(fromEarth).toHaveAttribute('href', '/play?intro=1')
    await expect
      .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
      .toMatchObject({ frame: 'moon', landed: true, mode: 'sandbox' })
    expect((await flightStorage(page, 'sol'))?.slot).toEqual(original)
    await fromEarth.click()
    await expect(button(page, 'Continue Exploration · Earth')).toBeVisible(ready)
    await expect(button(page, 'Start over…')).toBeVisible()
    expect((await flightStorage(page, 'sol'))?.slot).toEqual(original)
  })
}

test('the homepage Moon landing asks before replacing a Sandbox flight', async ({ page }) => {
  test.setTimeout(150_000)
  await open(page, '/play?mode=sandbox')
  await button(page, 'Select target').click()
  await button(page, 'Mars').click()
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  const original = await autosaved(page, 'sandbox')
  await moonLink(page)
  const guard = page.getByRole('dialog', { name: 'Fly here?' })
  await expect(guard).toContainText('Sandbox', ready)
  await expect(guard.getByRole('link', { name: 'Review saved flight' })).toBeVisible()
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(original)
  await button(page, 'Fly here').click()
  await expect(deck(page).locator('.ldBody')).toHaveText('Moon', ready)
  await button(page, 'Cut thrust').click()
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  await expect(end.locator('button.primary')).toHaveText('Load save', ready)
  await expect(end.getByRole('button').first()).toHaveText('Load save')
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(original)
  await button(page, 'Load save').click()
  await expect(end).toHaveCount(0, ready)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
})

test('surface Cut releases held thrust until the pilot presses again', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  const panel = deck(page)
  const power = panel.locator('.ldPower')
  const gap = panel.locator('.ldMotion b').first()
  await expect(power).toHaveText(/1[56]\.\d%/, ready)
  await page.locator('#space').focus()
  await page.keyboard.down('Space')
  try {
    await expect(power).toHaveText('100.0%', ready)
    // Activate without moving focus. A blur would release Space on its own.
    await button(page, 'Cut thrust').evaluate((el: HTMLButtonElement) => el.click())
    await page.keyboard.down('Space') // automatic repeat
    await expect(power).toHaveText('0.0%')
    await expect(gap).not.toHaveText(await gap.innerText(), ready)
    await expect(power).toHaveText('0.0%')
    await expect(panel.getByRole('slider')).toHaveValue('0')
  } finally {
    await page.keyboard.up('Space')
  }
  await page.keyboard.down('Space')
  await expect(power).toHaveText('100.0%', ready)
  await page.keyboard.up('Space')
  await expect(power).toHaveText('0.0%', ready)
})

test.describe('paused surface instruments', () => {
  test.use({ hasTouch: true })

  test('a shared hover stays read-only through pause, rotation and Flights', async ({ page }) => {
    // Keep one untouched hover through three layouts. With two software
    // renderers it can take two minutes just to reach Cut thrust.
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
    const surface = deck(page)
    const pause = page.locator('.tgu:visible .pause')
    const motion = surface.locator('.ldMotion')
    const power = surface.locator('.ldPower')
    const forecast = surface.locator('.ldForecast')
    const speaker = button(page, 'Sound off · Sound options')
    const enable = button(page, 'Enable sound')
    const read = () => flightStorage(page, 'sandbox')
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    const slot = await read()
    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height })
      const tools = surface.locator('.ldTools')
      if (width === 390) {
        await surface.locator('.ldAxes button').nth(1).tap()
        await tools.evaluate((el) => (el.scrollTop = el.scrollHeight))
      }
      const offset = await tools.evaluate((el) => el.scrollTop)
      const position = await pause.boundingBox()
      await pause.tap()
      await expect(pause).toHaveAccessibleName('Resume')
      expect(await pause.boundingBox()).toEqual(position)
      await expect(surface.locator('.ldStatus')).toContainText('Hover')
      await expect(motion.locator('b')).toHaveText(['25.0', '0.00', '0.00'])
      await expect(motion).toBeInViewport({ ratio: 1 })
      await expect(forecast).toContainText('without thrust')
      await expect(forecast).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.flight:visible, .mission:visible')).toHaveCount(0)
      await expect(surface.locator('button:visible:enabled, input:visible')).toHaveCount(0)
      await expect(power).toHaveText(/1[56]\.\d%/)
      await expect(page.locator('#hud')).toHaveJSProperty('scrollTop', 0)
      await reachable(pause)
      await reachable(button(page, 'Flights'))
      await reachable(page.locator('#credits summary'))
      await reachable(speaker)
      await expect(speaker).toHaveAttribute('aria-expanded', 'false')
      await expect(enable).toBeHidden()
      await capture(page, 'paused-hover-' + width)
      await speaker.tap()
      await expect(speaker).toHaveAttribute('aria-expanded', 'true')
      await reachable(enable)
      await reachable(button(page, 'Fly silent'))
      await capture(page, 'paused-sound-' + width)
      await speaker.tap()
      await expect(enable).toBeHidden()
      await expect(pause).toHaveAccessibleName('Resume')
      if (width === 390) {
        for (const key of ['ArrowDown', 'h', 'x', 'Space']) await page.keyboard.press(key)
        await button(page, 'Flights').tap()
        await expect(button(page, 'Resume landing controls')).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(pause).toHaveAccessibleName('Resume')
        await page.keyboard.press('Escape')
      } else await pause.tap()
      await expect(pause).toHaveAccessibleName('Pause')
      await expect(surface.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
      await expect(surface.getByRole('slider')).toHaveAccessibleName('East velocity')
      await expect(tools).toHaveJSProperty('scrollTop', offset)
      await expect(surface.locator('.ldAxes b')).toHaveText(['0.0', '0.0', '0.0'])
      await expect(power).toHaveText(/1[56]\.\d%/)
      await expect(forecast).toBeHidden()
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await button(page, 'Surface mark').tap()
    const latitude = surface.locator('[name=latitude]')
    await latitude.fill('12.3789')
    await pause.tap()
    await expect(latitude).toBeHidden()
    await button(page, 'Flights').tap()
    await button(page, 'Resume landing controls').tap()
    await expect(latitude).toHaveValue('12.3789')
    await button(page, 'Surface mark').tap()
    const fold = button(page, 'Surface flight controls')
    await fold.tap()
    await page.locator('.controls').tap()
    await expect(page.locator('.axes')).toBeVisible()
    const position = await pause.boundingBox()
    await pause.tap()
    await expect(pause).toHaveAccessibleName('Resume')
    expect(await pause.boundingBox()).toEqual(position)
    await expect(page.locator('.axes')).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(pause).toHaveAccessibleName('Pause')
    await expect(page.locator('.axes')).toBeVisible()
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await page.locator('.controls').tap()
    await fold.tap()
    expect(await read()).toEqual(slot)
    await button(page, 'Cut thrust').tap()
    await expect(surface.locator('.ldStatus')).toHaveText('Manual')
    await expect(surface.locator('.ldWarn')).toHaveText('Fast descent · Rate to brake')
    await pause.tap()
    await expect(forecast).toContainText('Impact risk · Thrust off')
    await expect(surface.locator('.ldWarn')).toHaveText('Fast descent · Rate to brake')
    await expect(surface.locator('.ldStatus')).toHaveText('Manual')
    await expect(power).toHaveText('0.0%')
  })
})

test('a hard landing offers a retry without losing a legacy guest recovery flight', async ({
  page,
}) => {
  test.setTimeout(210000)
  await page.setViewportSize({ width: 844, height: 390 })
  // This guest left an earlier release with only its recovery copy. A
  // normal scan now commits to the mode slot, so use a real older flight.
  await page.goto('/about.html')
  await page.evaluate(
    (text) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('thegreatunknown-archive', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('slots')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('slots', 'readwrite')
          const copy = {
            id: crypto.randomUUID(),
            savedAt: Date.now(),
            record: JSON.parse(text).record,
          }
          tx.objectStore('slots').put(copy, ['autosave', 1])
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error)
          open.result.close()
        }
      }),
    readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8'),
  )
  // Start from a shared orbit to leave the earlier flight as the only
  // available recovery while choosing the Mars practice approach.
  await open(page, '/play?seed=1&body=mars')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
  const choose = (name: string) => button(page, name).click()
  const read = () => flightStorage(page, 'sol')
  const legacy = await read()
  expect(legacy?.auto).toMatchObject({ version: 3, mode: 'sol', frame: 'earth', surveys: 1 })
  expect(legacy?.slot.revision).toBeUndefined()
  await practise(page, 'mars')
  const surface = deck(page)
  await expect(surface.locator('.ldBody')).toHaveText('Mars', ready)
  const location = await surface.locator('.ldLocation').textContent()
  await choose('Manual')
  await expect(surface.locator('.ldManual')).toHaveAttribute('aria-pressed', 'true')
  await capture(page, 'mars-manual')
  await choose('Cut thrust')
  await expect(page.locator('.factor')).toHaveText('Paused', ready)
  await expect(surface).toHaveCount(0)
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  await expect(end).toContainText('Hard landing')
  await expect(end).toContainText('Mars · Hull 0%')
  await expect(page.locator('.entry')).toContainText('Hull 0%')
  const recover = end.getByRole('button', { name: 'Recover', exact: true })
  await expect(recover).toHaveAccessibleDescription(
    /Exploration · Earth · Earth orbit · 1 world surveyed/,
  )
  await expect(end.locator('button.primary')).toHaveText('Try again')
  await expect(end.getByRole('button').first()).toHaveText('Try again')
  await expect(button(page, 'Load save')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(end).toBeVisible()
  await expect(button(page, 'Resume')).toBeHidden()
  await capture(page, 'mars-impact')
  await choose('Try again')
  await expect(surface.locator('.ldBody')).toHaveText('Mars', ready)
  await expect(surface.locator('.ldLocation')).toHaveText(location!)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.locator('.entry')).toContainText('Hull 100%')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(page.locator('[data-slot=sol] .record')).toHaveText('No local save', ready)
  await expect(button(page, 'Load Exploration · Earth')).toBeHidden()
  expect(await read()).toEqual(legacy)
  await choose('Return to flight')
  await choose('Manual')
  await choose('Cut thrust')
  await expect(end).toBeVisible(ready)
  await choose('New flight')
  await expect(page.getByRole('region', { name: 'Start a new flight' })).toBeVisible()
  await choose('Landing')
  await expect(button(page, 'Practice landing')).toBeEnabled(ready)
  await choose('Back')
  await expect(end).toBeVisible()
  expect(await read()).toEqual(legacy)
  await recover.click()
  await expect(end).toHaveCount(0, ready)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light')
  await expect(page.getByRole('button', { name: /^Inspect/ })).toBeEnabled(ready)
  await choose('Select target')
  await choose('Moon')
  await choose('Flights')
  await choose('New & saved flights')
  const migrated = await autosaved(page, 'sol')
  expect(migrated).toMatchObject({ frame: 'earth', surveys: 1, target: 'moon' })
  await expect(button(page, 'Load Exploration · Earth')).toHaveAccessibleDescription(
    /1 world surveyed/,
  )
  await expect.poll(async () => (await read())?.auto, ready).toBeNull()
})

test('load an autosaved survey directly after losing a practice flight', async ({ page }) => {
  test.setTimeout(190000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await page.getByRole('button', { name: /^Scan/ }).click()
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot, ready)
    .toMatchObject({ version: 7, mode: 'sol', frame: 'earth', surveys: 1, target: 'earth' })
  await choose('Select target')
  await choose('Moon')
  await choose('Flights')
  await choose('New & saved flights')
  const slot = await autosaved(page, 'sol')
  expect(slot).toMatchObject({ target: 'moon', surveys: 1 })
  await expect(button(page, 'Load Exploration · Earth')).toHaveAccessibleDescription(
    /Earth orbit · 1 world surveyed/,
  )
  const saved = await page.locator('[data-slot=sol] .record').innerText()
  await practise(page, 'mars', true)
  await expect(deck(page).locator('.ldBody')).toHaveText('Mars', ready)
  await choose('Manual')
  await choose('Cut thrust')
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  await expect(end).toBeVisible(ready)
  await expect(end.locator('select')).toHaveValue('sol')
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(slot)
  await expect(end.locator('.record')).toHaveText(saved)
  await expect(end.locator('button.primary')).toHaveText('Try again')
  await expect(end.getByRole('button').first()).toHaveText('Try again')
  await expect(button(page, 'Load Exploration · Earth')).toHaveAccessibleDescription(saved)
  await capture(page, 'ended-desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(button(page, 'Load Exploration · Earth')).toBeInViewport({ ratio: 1 })
  await capture(page, 'ended-phone')
  await choose('Load Exploration · Earth')
  await expect(end).toHaveCount(0, ready)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.locator('.entry')).toContainText('Hull 100%')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(page.locator('.flight-menu h2')).toHaveText('Exploration · Earth')
  await expect(button(page, 'Load Exploration · Earth')).toBeEnabled()
  await expect(page.locator('[data-slot=sol] .record')).toHaveText(saved)
})

test('the landing view retries an interrupted load while the pilot stays paused', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Network fault in Chromium and stable Chrome')
  test.setTimeout(150000)
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  let attempts = 0
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/\/assets\/landingView-[\w-]+\.js(?:\?.*)?$/, async (route) => {
    if (++attempts !== 1) return route.continue()
    await paused
    await route.abort()
  })
  try {
    await page.setViewportSize({ width: 920, height: 620 })
    await open(page)
    await practise(page)
    await expect(deck(page).locator('.ldBody')).toHaveText('Moon', ready)
    await expect.poll(() => attempts).toBe(1)
    await page.keyboard.press('Backquote')
    await page.keyboard.press('Escape')
    await expect(page.locator('.factor')).toHaveText('Paused')
    // Let incoming tiles and the hidden-globe retention pass finish. Either
    // can otherwise wake the backdrop and mask a missing retry.
    const pane = page.locator('pre.telemetry')
    await expect(pane).toContainText(/skipped [1-9]/, ready)
    let last = ''
    let since = 0
    await expect
      .poll(async () => {
        const reading = (await pane.textContent())?.match(/draws (\d+)/)?.[1]
        if (!reading) return 0
        if (reading !== last) {
          last = reading
          since = Date.now()
        }
        return Date.now() - since
      }, ready)
      .toBeGreaterThan(5500)
  } finally {
    release()
  }
  await expect.poll(() => attempts, { timeout: 15000 }).toBe(2)
  await expect(page.locator('pre.telemetry')).toContainText('landingGear true', ready)
  await expect(page.locator('.factor')).toHaveText('Paused')
  expect(errors).toEqual([])
})

test('an unavailable contact engine leaves time and flight controls working', async ({
  page,
  browserName,
}, info) => {
  test.skip(
    browserName !== 'chromium' || info.project.name === 'chrome',
    'Network fault in Chromium',
  )
  test.setTimeout(180000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let blocked = 0
  await page.route(engine, (route) => {
    blocked++
    return route.abort()
  })
  await page.setViewportSize({ width: 920, height: 620 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await practise(page)
  const surface = deck(page)
  await expect(surface.locator('.ldBody')).toHaveText('Moon', ready)
  await expect.poll(() => blocked).toBeGreaterThan(0)
  await surface.locator('.ldSettle').click()
  await surface.locator('.ldPace').click()
  await expect(button(page, 'Retry gear')).toBeVisible({ timeout: 95000 })
  await expect(surface.locator('.ldWarn')).toContainText('climb or retry')
  await expect(page.locator('.factor')).toHaveText('1×')
  await capture(page, 'offline')
  await choose('Manual')
  await page.getByRole('slider', { name: 'Throttle', exact: true }).press('End')
  await expect(surface.locator('.ldMotion')).toContainText('Up', ready)
  await expect
    .poll(async () => parseFloat(await surface.locator('.ldMotion b').first().innerText()), ready)
    .toBeGreaterThan(8)
  expect(errors).toEqual([])
})

test('a pilot lands a fresh Sandbox flight, resumes on a phone and takes off', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(300000)
  const errors: string[] = []
  const watch = (p: Page) => p.on('pageerror', (e) => errors.push(e.message))
  watch(page)
  // Stable Chrome retains the failed prefetch. Entry must fetch the same
  // engine again without reloading the page or changing the flight.
  const interrupted = info.project.name === 'chrome' || info.project.name === 'dev'
  let attempts = 0
  if (interrupted)
    await page.route(engine, (route) => (++attempts === 1 ? route.abort() : route.continue()))
  await page.setViewportSize({ width: 1024, height: 660 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await choose('Pause')
  await choose('Flights')
  await choose('Landing controls')
  await expect(deck(page).locator('.ldBody')).toHaveText('Earth', ready)
  await expect(page.locator('.factor')).toHaveText('1×')
  await choose('Flights')
  await choose('Close landing controls')
  await expect(deck(page)).toHaveCount(0)
  await practise(page)
  const surface = deck(page)
  await expect(surface.locator('.ldBody')).toHaveText('Moon', ready)
  await expect(surface.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
  await capture(page, 'rate')
  await page.keyboard.press('Escape')
  await expect(surface.locator('.ldPausedLabel')).toBeVisible()
  await expect(button(page, 'Cut thrust')).toBeHidden()
  await expect(surface.locator('.ldMotion')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(surface.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
  await choose('Surface mark')
  await choose('Use here')
  await choose('Set mark')
  await expect(surface.locator('.ldBearing')).not.toBeEmpty()
  await surface.locator('.ldSettle').click()
  await surface.locator('.ldPace').click()
  await expect(surface.locator('.ldPace')).toHaveText('Pace 4×')
  await expect(button(page, 'Launch')).toBeVisible({ timeout: 160000 })
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
    .toMatchObject({ version: 7, frame: 'moon', landed: true, mode: 'sandbox' })
  if (interrupted) expect(attempts).toBe(2)
  const balance = await surface.locator('.ldFuel').innerText()
  expect(parseFloat(balance)).toBeLessThan(18000)
  await expect
    .poll(() => litArea(page, { x: 810, y: 370, width: 130, height: 86 }), ready)
    .toBeGreaterThan(0.4)
  await capture(page, 'parked')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(surface).toHaveCount(0)
  const slot = await autosaved(page, 'sandbox')
  expect(slot).toMatchObject({ frame: 'moon', landed: true })
  expect(slot.fuel).toBeLessThan(18000)
  const url = page.url()
  const phone = await openPhone(page, browser)
  try {
    const resumed = await phone.newPage()
    watch(resumed)
    await resumed.goto(url)
    await expect(resumed.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(button(resumed, 'Launch')).toBeVisible(ready)
    await expect(deck(resumed).locator('.ldFuel')).toHaveText(balance)
    const tap = (name: string) => button(resumed, name).tap()
    await tap('Flights')
    await tap('New & saved flights')
    await tap('Load Sandbox')
    await expect(resumed.getByRole('alertdialog')).toContainText(
      new RegExp('Landed on Moon .*' + (await savedTime(resumed, 'sandbox'))),
    )
    await tap('Load flight')
    await expect(button(resumed, 'Launch')).toBeVisible(ready)
    const panel = deck(resumed)
    await expect(panel.locator('.ldBody')).toHaveText('Moon')
    await expect(panel.locator('.ldFuel')).toHaveText(balance)
    const motion = panel.locator('.ldMotion')
    const readings = await motion.innerText()
    await tap('Pause')
    await expect(panel.locator('.ldStatus')).toHaveText('Landed')
    await expect(motion).toHaveText(readings, { useInnerText: true })
    await expect(motion).toBeInViewport({ ratio: 1 })
    await expect(panel.locator('.ldForecast')).toBeHidden()
    await expect(button(resumed, 'Launch')).toBeHidden()
    await expect(button(resumed, 'Step outside')).toBeHidden()
    await expect(resumed.locator('.flight:visible')).toHaveCount(0)
    await capture(resumed, 'phone-parked-paused')
    await tap('Resume')
    await expect(panel.locator('.ldFuel')).toHaveText(balance)
    await expect(button(resumed, 'Launch')).toBeVisible()
    const gap = await motion.locator('b').first().innerText()
    await tap('Close surface flight')
    await tap('Pause')
    await expect(resumed.locator('.flight:visible .altLabel')).toHaveText('Pad gap')
    await expect(resumed.locator('.flight:visible .alt')).toHaveText(gap)
    await expect(resumed.locator('.flight:visible .speed')).toHaveText('0.00')
    await tap('Flights')
    await tap('Landing controls')
    await expect(button(resumed, 'Launch')).toBeVisible()
    // An upright launch pose used to point the camera at empty sky.
    // The sunlit ground should be visible beside the ship after loading.
    await expect
      .poll(() => litArea(resumed, { x: 12, y: 296, width: 74, height: 98 }), ready)
      .toBeGreaterThan(0.4)
    await capture(resumed, 'phone-parked')
    await tap('Launch')
    await expect(panel.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true', ready)
    await expect(panel.locator('.ldMotion')).toContainText('Up', ready)
    await expect(panel.locator('.ldFuel')).not.toHaveText(balance, ready)
    await capture(resumed, 'phone-liftoff')
    await tap('Close surface flight')
    await expect(panel).toHaveCount(0)
    await tap('Flights')
    await tap('Landing controls')
    await expect(panel.locator('.ldBody')).toHaveText('Moon')
    await expect(panel.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  } finally {
    await phone.close()
  }
})
