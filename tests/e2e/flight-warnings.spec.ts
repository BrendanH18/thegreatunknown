import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const log = (page: Page) => page.locator('.mission:visible')
const ready = { timeout: 60_000 }

test.describe.configure({ timeout: 120_000 })
test.beforeEach(async ({ page }) => {
  await lowDetail(page)
  await page.addInitScript(installClock)
})

async function trim(page: Page) {
  const deck = page.locator('.landingDeck:visible')
  await deck.getByRole('button', { name: 'Manual', exact: true }).click()
  await deck.getByRole('slider').fill('0.03')
  await expect(deck.locator('.ldPower')).toHaveText('3.0%')
  await button(page, 'Close surface flight').click()
  await expect(deck).toHaveCount(0)
}

async function warning(page: Page, text: string, shot: string) {
  const mission = log(page)
  await expect(mission.locator('.objectiveText')).toHaveText(text)
  await expect(mission.locator('small')).toHaveText('Flight warning')
  await expect(mission).toHaveClass(/critical/)
  await expect(mission).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath(shot + '.png') })
}

async function burnLastFuel(page: Page, orbit: boolean) {
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  // Remain above the save boundary. A 3% burn exhausts the tank in 1.23 s.
  record.voyage.snapshot.ship.fuel = 2
  if (orbit) Object.assign(record.voyage.snapshot.ship.velocity, { x: 0, y: 1600 })
  await resume(page, record)
  await advance(page, 252) // Let “Flight recovered” expire before setting trim.
  await button(page, 'Flights').click()
  await button(page, 'Landing controls').click()
  await trim(page)
  await advance(page, 48)
  await expect(page.locator('.thrust')).toHaveText('3%')
  await expect(page.locator('.mass')).toHaveText('<1 kg')
  if (orbit) await expect(log(page)).toContainText('Low fuel')
  else await warning(page, 'Impact risk · Check thrust', 'low')
  await advance(page, 48)
  await expect(page.locator('.thrust')).toHaveText('0%')
  await expect(page.locator('.dial small')).toHaveText('No fuel')
}

test('a closed deck warns about insufficient manual trim and actual burnout', async ({ page }) => {
  await burnLastFuel(page, false)
  await warning(page, 'Impact risk · Thrust off', 'empty')
  await page.keyboard.press('z')
  await advance(page, 8)
  await warning(page, 'Impact risk · Thrust off', 'dry-refusal')
})

test('a closed deck reports dry trim in safe orbit even after Cut', async ({ page }) => {
  await burnLastFuel(page, true)
  await warning(page, 'Fuel empty · Flights → Space stations', 'orbit')
  await page.keyboard.press('x')
  await advance(page, 8)
  await warning(page, 'Fuel empty · Flights → Space stations', 'after-cut')
  await page.keyboard.press('z')
  await advance(page, 8)
  await expect(log(page)).toContainText('Attitude · damp')
  await advance(page, 252)
  await warning(page, 'Fuel empty · Flights → Space stations', 'after-damp')
})

async function lunarHover(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/play?seed=1&body=moon&lat=15&lon=112')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await advance(page, 16)
  await expect(page.locator('.ldPower')).toHaveText(/1[56]\.\d%/, ready)
}

for (const takeover of ['Cut', 'Space']) {
  test(`${takeover} releases trim but repeated commands cannot hide an imminent impact`, async ({
    page,
  }) => {
    await lunarHover(page)
    await trim(page)
    if (takeover === 'Cut') await page.keyboard.press('x')
    await advance(page, 30)
    if (takeover === 'Space') {
      await page.keyboard.down('Space')
      // The set throttle carries the ship, so a press has to outlast a tap.
      await page.waitForTimeout(150)
      await advance(page, 8)
      await expect(page.locator('.thrust')).toHaveText('100%')
      await page.keyboard.up('Space')
      await advance(page, 22)
    }
    await expect(page.locator('.thrust')).toHaveText('0%')
    await expect(page.locator('.altLabel')).toHaveText('AGL')
    const alert = 'Impact risk · Thrust off'
    await page.keyboard.press('z')
    await advance(page, 8)
    await warning(page, alert, takeover + '-0')
    await advance(page, 112)
    await page.keyboard.press('f')
    await advance(page, 8)
    await warning(page, alert, takeover + '-1')
    await advance(page, 112)
    await expect(page.locator('.scan')).toHaveAccessibleName(/^Collect/)
    await expect(page.locator('.saveWait')).toHaveText('Land to save rewards')
    await expect(page.locator('.saveWait')).toBeInViewport({ ratio: 1 })
    await warning(page, alert, takeover + '-survey')
    await page.keyboard.press('z')
    await advance(page, 8)
    await warning(page, alert, takeover + '-2')
    await page.keyboard.press('Escape')
    await expect(page.locator('.factor')).toHaveText('Paused')
    await page.keyboard.press('z')
    await expect(log(page)).toContainText('while paused')
    await page.keyboard.press('Escape')
    await advance(page, 8)
    await warning(page, alert, takeover + '-resumed')
    await advance(page, 180)
    await expect(page.getByRole('dialog', { name: 'Flight ended' })).toContainText('Hard landing')
  })
}

test('a closed deck says why warp was refused without hiding the impact risk', async ({ page }) => {
  await lunarHover(page)
  await trim(page)
  await page.keyboard.press('x')
  await advance(page, 30)
  await warning(page, 'Impact risk · Thrust off', 'falling')
  await page.keyboard.press(']')
  await advance(page, 8)
  await expect(page.locator('.factor')).toHaveText('1×')
  await warning(page, 'Impact risk · Press again to warp', 'refused')
  await page.keyboard.press(']')
  await advance(page, 8)
  await expect(page.locator('.factor')).not.toHaveText('1×')
  await expect(log(page)).toContainText('Impact risk')
})

test('a refused warp leaves the impact warning on the landing deck', async ({ page }) => {
  await lunarHover(page)
  const deck = page.locator('.landingDeck:visible')
  await page.keyboard.down('w')
  await advance(page, 105)
  await page.keyboard.up('w')
  // The deck asks for braking about now, while the ship still tips over.
  await advance(page, 88)
  await deck.getByRole('button', { name: 'Rate', exact: true }).click()
  await advance(page, 8)
  await expect(deck.locator('.ldWarn')).toHaveText('Impact risk · Turning upright')
  for (const shot of ['turning', 'braking']) {
    await page.keyboard.press(']')
    await advance(page, 8)
    await expect(deck.locator('.ldWarn')).toHaveText(/^Impact risk/)
    const pilot = deck.locator('.ldPilot')
    await expect(pilot).toHaveText('Landing controls · Warp locked at 1×')
    await expect(pilot).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: test.info().outputPath(shot + '.png') })
    if (shot === 'turning') await advance(page, 200)
  }
})

test('a climb at less than hover trim leaves the survey receipt visible', async ({ page }) => {
  await lunarHover(page)
  await button(page, 'Manual').click()
  const slider = page.locator('.landingDeck:visible').getByRole('slider')
  await slider.fill('1')
  await advance(page, 44)
  await slider.fill('0.148')
  await advance(page, 52)
  await expect(page.locator('.ldPower')).toHaveText('14.8%')
  await expect(page.locator('.ldMotion b').first()).toHaveText(/^3[12]\./)
  await expect(page.locator('.ldMotion b').nth(1)).toHaveText(/^[+]?[56]\./)
  await button(page, 'Close surface flight').click()
  await expect(log(page)).toContainText('Throttle set')
  await page.keyboard.press('f')
  await advance(page, 90)
  await expect(log(page)).toContainText(/Unsaved.*data/)
  await expect(log(page)).not.toHaveClass(/critical/)
  await expect(page.locator('.saveWait')).toHaveText('Land to save rewards')
  await page.screenshot({ path: test.info().outputPath('climb.png') })
})

test('safe trim keeps its reminder but levelling cannot mask an impact warning', async ({
  page,
}) => {
  await lunarHover(page)
  await button(page, 'Close surface flight').click()
  await expect(log(page)).toContainText('Surface assist on')
  await expect(log(page)).not.toHaveClass(/warning/)
  await button(page, 'Flights').click()
  await button(page, 'Landing controls').click()
  await page.locator('.ldSettle').click()
  await advance(page, 120)
  await button(page, 'Close surface flight').click()
  await expect(log(page)).toContainText('Surface assist on')
  await expect(log(page)).not.toHaveClass(/critical/)
  await page.screenshot({ path: test.info().outputPath('settle.png') })
  // Switching to Manual inherits hover trim during the gentle descent.
  await button(page, 'Flights').click()
  await button(page, 'Landing controls').click()
  await button(page, 'Manual').click()
  await button(page, 'Close surface flight').click()
  await expect(log(page)).toContainText('Throttle set')
  await expect(log(page)).not.toHaveClass(/critical/)
  await button(page, 'Flights').click()
  await button(page, 'Landing controls').click()
  await trim(page)
  await advance(page, 48)
  await expect(page.locator('.thrust')).toHaveText('3%')
  await warning(page, 'Impact risk · Check thrust', 'moon')
  await page.keyboard.press('r')
  await advance(page, 8)
  await warning(page, 'Impact risk · Check thrust', 'retrograde-refused')
  await page.keyboard.press('z')
  await advance(page, 8)
  await expect(page.locator('.state small:last-child')).toHaveText('level')
  await expect(page.locator('.thrust')).toHaveText('3%')
  await warning(page, 'Impact risk · Check thrust', 'level-now')
  await advance(page, 166)
  await page.keyboard.press('z')
  await advance(page, 8)
  await warning(page, 'Impact risk · Check thrust', 'level-refused')
  await page.keyboard.press('f')
  await advance(page, 72)
  await warning(page, 'Impact risk · Check thrust', 'level')
})

test('empty fuel stays ahead of drag and cooling even after releasing thrust', async ({ page }) => {
  const { record } = JSON.parse(readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')) as {
    record: FlightRecord
  }
  const ship = record.voyage.snapshot.ship
  ship.fuel = 0
  Object.assign(record, { temperatureK: 600 })
  ship.heat = 0.25
  for (const status of ['Cooling', 'Drag']) {
    if (status === 'Drag') {
      // Resume just above the atmosphere and fly through the boundary.
      Object.assign(ship.position, { x: 6_491_100, y: 0, z: 0 })
      Object.assign(ship.velocity, { x: -500, y: 7800, z: 0 })
    }
    await resume(page, record)
    await advance(page, 252)
    const empty =
      status === 'Drag'
        ? 'Fuel empty · New & saved flights'
        : 'Fuel empty · Flights → Space stations'
    await expect(log(page)).toContainText(empty, ready)
    await page.keyboard.down('Space')
    await advance(page, 8)
    await warning(page, empty, status)
    await page.keyboard.up('Space')
    await advance(page, 8)
    await warning(page, empty, status + '-released')
  }
})
