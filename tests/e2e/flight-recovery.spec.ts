import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { flightStorage } from './flightStorage'
import { returnToControls } from './flightFocus'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const active = (page: Page) =>
  expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)

test.describe.configure({ timeout: 240_000 })

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 790 })
  await lowDetail(page)
})

// A verified First light mission 190 km above the Moon, with a completed
// Earth survey. Only the velocity changes between orbit and descent.
async function resumeMoon(page: Page, descending: boolean) {
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  if (!descending) Object.assign(record.voyage.snapshot.ship.velocity, { x: 0, y: 1600 })
  await resume(page, record)
}

test('First light keeps the warning, the latest approach and a way back after two impacts', async ({
  page,
}) => {
  const hint = page.locator('.mission:visible .objectiveText')
  const ended = page.getByRole('dialog', { name: 'Flight ended' })
  await resumeMoon(page, false)
  await expect(hint).toContainText('Scan this world', ready)
  await resumeMoon(page, true)
  await expect(hint).toContainText('Impact risk', ready)
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({ path: process.env.RESUME_CAPTURE + '/risk.png' })
  for (let i = 0; i < 3; i++) await page.keyboard.press(']')
  await expect
    .poll(async () => parseFloat(await page.locator('.range .height').innerText()), ready)
    .toBeLessThan(65)
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused', ready)
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(button(page, /^Earlier checkpoint/)).toBeEnabled(ready)
  await expect(page.locator('[data-slot="sol"] .record')).toContainText('Moon approach')
  await button(page, 'Return to flight').click()
  await expect(page.locator('#space')).toBeFocused(ready)
  if (await button(page, 'Resume').isVisible()) await button(page, 'Resume').click()
  await expect(page.locator('.factor')).not.toHaveText('Paused')
  await expect(ended).toBeVisible(ready)
  await expect(page.locator('.saveWait')).toBeEmpty()
  const rewind = button(page, 'Load earlier checkpoint')
  await expect(rewind).toBeEnabled(ready)
  await expect(rewind).toHaveAccessibleDescription(
    /replaces your Exploration · Earth save.*lose progress made since the checkpoint/,
  )
  await expect(button(page, 'Resume approach')).toHaveAccessibleDescription(/Moon approach/)
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({ path: process.env.RESUME_CAPTURE + '/checkpoint.png' })
  await button(page, 'Resume approach').click()
  await expect(ended).toHaveCount(0, ready)
  await expect(hint).toContainText('Impact risk', ready)
  expect(parseFloat(await page.locator('.range .height').innerText())).toBeLessThan(65)
  await expect(ended).toBeVisible(ready)
  await rewind.click()
  await expect(ended).toHaveCount(0, ready)
  await expect(hint).toContainText('Scan this world', ready)
  expect(parseFloat(await page.locator('.range .height').innerText())).toBeGreaterThan(185)
  await button(page, 'Select target').click()
  await button(page, 'Earth').click()
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot.target, ready)
    .toBe('earth')
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(page.locator('[data-slot="sol"] .record')).toContainText('Moon orbit', ready)
  await expect(button(page, /^Earlier checkpoint/)).toHaveCount(0)
})

test('a refused tow offers the saved flight’s own checkpoint confirmation only when available', async ({
  page,
}) => {
  const dry = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  const ship = dry.voyage.snapshot.ship
  ship.fuel = 0
  const earlier = button(page, 'Earlier checkpoint')
  const quote = async () => {
    await button(page, 'Flights').click()
    await button(page, 'Space stations').click()
    await button(page, 'Quote transfer').click()
  }
  await resume(page, dry)
  await quote()
  await expect(page.locator('.dpMessage')).toHaveText('Too low for the tug')
  await expect(earlier).toHaveCount(0)
  await button(page, 'Close station').click()
  await resumeMoon(page, false)
  Object.assign(ship.velocity, { x: 0, y: 2600 })
  await resume(page, dry)
  await quote()
  await expect(page.locator('.dpMessage')).toHaveText('Too fast for the tug')
  await earlier.click()
  const review = page.locator('.flight-menu dialog[open]')
  await expect(review).toContainText('You’ll lose progress made since the checkpoint.')
  await button(page, 'Cancel').click()
  await button(page, 'Return to flight').click()
  await expect(page.locator('.mass')).toHaveText('0 kg')
  await earlier.click()
  await button(page, 'Load checkpoint').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await expect(page.locator('.mass')).toHaveText('5900 kg', ready)
  await expect(page.locator('.mission .objectiveText')).toContainText('Scan this world', ready)
})

test('a dry ship in a safe orbit reports zero thrust even with Space held', async ({ page }) => {
  const { record } = JSON.parse(readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')) as {
    record: FlightRecord
  }
  record.voyage.snapshot.ship.fuel = 0
  await resume(page, record)
  await expect(page.locator('#space')).toBeFocused(ready)
  await expect(page.locator('.lesson')).toHaveCount(0)
  await page.keyboard.down('Space')
  await expect(page.locator('.mission .objectiveText')).toHaveText(
    'Fuel empty · Flights → Space stations',
    ready,
  )
  await expect(page.locator('.dial small')).toHaveText('No fuel')
  await expect(page.locator('.thrust')).toHaveText('0%')
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({ path: process.env.RESUME_CAPTURE + '/empty.png' })
  await page.keyboard.up('Space')
  await expect(page.locator('.mission .objectiveText')).toContainText(
    'Fuel empty · Flights → Space stations',
    ready,
  )
  await page.keyboard.press('m')
  await expect(page.locator('.live')).toContainText('No fuel · No thrust')
})

test('an unchecked outbound coast keeps the earlier Earth orbit through reload', async ({
  page,
}) => {
  const orbit: FlightRecord = JSON.parse(
    readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8'),
  ).record
  await resume(page, orbit)
  const original = (await flightStorage(page, 'sol'))!.slot
  expect(original.fuel).toBeGreaterThan(0)
  const coast = structuredClone(orbit)
  // The return intersects Earth, but the Moon could change the path first.
  Object.assign(coast.voyage.snapshot.ship, {
    position: { x: 6_771_000, y: 0, z: 0 },
    velocity: { x: 3000, y: 10_380, z: 0 },
    fuel: 0,
  })
  await resume(page, coast)
  await page.reload()
  await active(page)
  expect((await flightStorage(page, 'sol'))!.slot.fuel).toBe(0)
  await expect(page.locator('.dial small')).toHaveText('No fuel')
  await expect(page.locator('#space')).toBeFocused(ready)
  await page.keyboard.down('Space')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await expect(page.locator('.dial .power')).toHaveAttribute('stroke-dasharray', '0 100')
  // A hazard takes precedence over the empty-tank reminder.
  await expect(page.locator('.mission .objectiveText')).toContainText('Impact risk', ready)
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({ path: process.env.RESUME_CAPTURE + '/hazard.png' })
  await page.keyboard.up('Space')
  const latest = await flightStorage(page, 'sol')
  await page.goto('/play?mode=sandbox')
  await active(page)
  await button(page, 'Select target').click()
  await button(page, 'Mars').click()
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot.target, ready)
    .toBe('mars')
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  const earlier = button(page, /^Earlier checkpoint/)
  await expect(earlier).toBeVisible()
  await expect(page.locator('[data-slot="sol"] .record')).toContainText('In flight near Earth')
  // Sandbox can autosave another coast before Flights pauses it. The menu
  // waits for the last write before offering the Earth checkpoint.
  const sandbox = await flightStorage(page, 'sandbox')
  expect(sandbox!.slot.target).toBe('mars')
  expect(sandbox!.slot.stamp!.savedAt).toBeGreaterThan(latest!.slot.stamp!.savedAt)
  await earlier.click()
  await button(page, 'Load checkpoint').click()
  // Loading alone leaves the latest flight intact. Fly from the earlier
  // orbit before expecting it to become the current save.
  await expect(earlier).toHaveCount(0, ready)
  await expect(page.locator('.mass')).toHaveText(original.fuel + ' kg', ready)
  await expect(page.locator('.dial small')).toHaveText('Throttle')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light')
  // Reload the chosen orbit, not the newer Sandbox or the dry Earth coast.
  for (let i = 0; i < 2; i++) {
    await page.reload()
    await active(page)
    await expect(page.locator('.mass')).toHaveText(original.fuel + ' kg')
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light')
    expect(await flightStorage(page, 'sol')).toEqual(latest)
    expect(await flightStorage(page, 'sandbox')).toEqual(sandbox)
  }
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot, ready)
    .toMatchObject({ fuel: original.fuel, target: 'moon' })
  expect(await page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
  expect(await flightStorage(page, 'sandbox')).toEqual(sandbox)
})

test('an over-budget draft cannot block a survey save or a same-task target change on reload', async ({
  page,
}) => {
  await page.goto('/play?mode=sol')
  await active(page)
  await expect(page.locator('#space')).toBeFocused(ready)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('input[name=prograde]').fill('6092')
  await chart.locator('input[name=time]').fill('86400')
  await button(page, 'Add burn').click()
  await expect(button(page, 'Clear all burns')).toBeVisible()
  await returnToControls(button(page, 'Return to flight'))
  const storage = () => flightStorage(page, 'sol')
  await expect.poll(async () => (await storage())?.slot.revision, ready).toBeGreaterThan(0)
  await page.keyboard.down('Space')
  await expect
    .poll(async () => parseFloat(await page.locator('.mass').innerText()), ready)
    .toBeLessThan(17850)
  await page.keyboard.up('Space')
  await button(page, /^Scan/).click()
  await expect(button(page, /^Collect/)).toBeEnabled(ready)
  await button(page, /^Collect/).click()
  await expect.poll(async () => (await storage())?.slot.surveys, ready).toBe(1)
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(page.locator('dialog.flight-menu')).toContainText(
    'Autosave excludes these burns',
    ready,
  )
  await button(page, 'Return to flight').click()
  await button(page, 'Select target').click()
  await Promise.all([
    page.waitForEvent('framenavigated'),
    button(page, 'Moon').evaluate((moon: HTMLElement) => {
      moon.click()
      location.reload()
    }),
  ])
  await active(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  await expect
    .poll(async () => (await storage())?.slot, ready)
    .toMatchObject({ surveys: 1, target: 'moon' })
  expect((await storage())!.slot.fuel!).toBeLessThan(17850)
  await page.keyboard.press('m')
  await expect(chart).toBeVisible()
  await expect(button(page, 'Clear all burns')).toHaveCount(0)
})

async function retryLanding(page: Page, surveyOnRetry: boolean) {
  test.setTimeout(450_000)
  const storage = () => flightStorage(page, 'sandbox')
  const choose = (name: string) => button(page, name).click()
  const deck = page.locator('.landingDeck:visible')
  const launch = button(page, 'Launch')
  const ended = page.getByRole('dialog', { name: 'Flight ended' })
  // The released v4 Moon fixture starts on the ground at 15° N, 112° E.
  await resume(
    page,
    JSON.parse(readFileSync('tests/fixtures/archive/flight-v4.txt', 'utf8')).record,
  )
  await expect(launch).toBeVisible(ready)
  async function survey() {
    await choose('Close surface flight')
    await button(page, /^Scan/).click()
    await expect(button(page, /^Collect/)).toBeEnabled(ready)
    const scan = (await storage())!.slot.revision!
    await button(page, /^Collect/).click()
    await expect.poll(async () => (await storage())?.slot.revision, ready).toBeGreaterThan(scan)
  }
  if (!surveyOnRetry) await survey()
  await page.goto('/play')
  await active(page)
  await expect(launch).toBeVisible(ready)
  const original = (await storage())!.slot
  expect(original.surveys).toBe(surveyOnRetry ? 0 : 1)
  let earnedFuel: number | undefined
  for (const attempt of [1, 2]) {
    await choose('Launch')
    await expect
      .poll(async () => parseFloat(await deck.locator('.ldMotion b').first().innerText()), ready)
      .toBeGreaterThan(6)
    await choose('Cut thrust')
    await expect(ended).toBeVisible(ready)
    await expect(button(page, 'Load save')).toHaveClass(/primary/, ready)
    await expect(button(page, 'Try again')).toHaveAccessibleDescription(
      /fresh ship and journal.*Restore saved retry/,
    )
    if (process.env.RESUME_CAPTURE)
      await page.screenshot({
        path:
          process.env.RESUME_CAPTURE + (surveyOnRetry ? '/earned-' : '/retry-') + attempt + '.png',
      })
    await choose('Try again')
    await expect(deck.locator('.ldBody')).toHaveText('Moon', ready)
    const before = (await storage())!.slot.revision!
    await deck.locator('.ldSettle').click()
    await deck.locator('.ldPace').click()
    await expect(launch).toBeVisible({ timeout: 135_000 })
    // The previous slot was also landed. Wait for this attempt's commit.
    await expect.poll(async () => (await storage())?.slot.revision, ready).toBeGreaterThan(before)
    expect(await storage()).toMatchObject({
      slot: { landed: true, surveys: 0 },
      backup: original.digest,
    })
    if (attempt === 1) {
      if (surveyOnRetry) {
        await survey()
        earnedFuel = (await storage())!.slot.fuel
      }
      await page.goto('/play')
      await active(page)
      await expect(launch).toBeVisible(ready)
      expect((await storage())!.slot.surveys).toBe(surveyOnRetry ? 1 : 0)
    }
  }
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Import & restore')
  await expect(button(page, 'Restore previous local save')).toBeEnabled(ready)
  if (surveyOnRetry) {
    await expect(button(page, 'Restore saved retry')).toBeEnabled(ready)
    if (process.env.RESUME_CAPTURE)
      await page.screenshot({ path: process.env.RESUME_CAPTURE + '/saved-retry.png' })
    await choose('Restore saved retry')
    await expect(page.locator('.transfer-review')).toContainText('1 world surveyed', ready)
    await choose('Cancel')
    expect((await storage())!.slot.surveys).toBe(0)
    await choose('Restore saved retry')
  } else {
    await expect(button(page, 'Restore saved retry')).toHaveCount(0)
    await choose('Restore previous local save')
  }
  await expect(page.locator('.transfer-review')).toContainText('1 world surveyed', ready)
  await choose('Replace local save')
  await expect
    .poll(async () => (await storage())?.slot, ready)
    .toMatchObject({
      frame: 'moon',
      landed: true,
      surveys: 1,
      fuel: surveyOnRetry ? earnedFuel : original.fuel,
    })
  await page.goto('/play')
  await active(page)
  await expect(launch).toBeVisible(ready)
  await choose('Close surface flight')
  await expect(button(page, /^Inspect/)).toBeEnabled(ready)
  if (surveyOnRetry) {
    expect((await storage())!.backup).toBe(original.digest)
    await choose('Flights')
    await choose('New & saved flights')
    await choose('Import & restore')
    await choose('Restore previous local save')
    await expect(page.locator('.transfer-review')).toContainText('0 worlds surveyed', ready)
    await choose('Replace local save')
    await expect.poll(storage, ready).toMatchObject({
      slot: { landed: true, surveys: 0, fuel: original.fuel },
    })
  }
}

test('two committed retries keep the original landing available through Restore previous local save', async ({
  page,
}) => {
  await retryLanding(page, false)
})

test('a survey earned on a retry and the original landing both survive another retry and reload', async ({
  page,
}) => {
  await retryLanding(page, true)
})
