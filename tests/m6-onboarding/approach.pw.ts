import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { circularStart } from '../../src/flight/arrival'
import { engineExhaust } from '../../src/ship/burn'
import { solarSystem } from '../../src/universe'
import { flightStorage } from '../e2e/flightStorage'
import { lowDetail } from '../e2e/lowDetail'
import { resume } from '../e2e/resumeGuest'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { reachable, snap } from './view'

test.use(touchViewport(375, 553))

async function descentMenu(page: Page, fuel: number, fromWarp = false) {
  // Same lunar epoch and upgrades for both loads. Enter through the real
  // guest recovery flow and use only the pilot's controls from there.
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  const state = record.voyage.snapshot
  const moon = solarSystem().bodies.find((body) => body.id === 'moon')!
  const orbit = circularStart(moon, state.time, 107_000, 0, 0, 90)
  Object.assign(state.ship, orbit, {
    fuel,
    deltaV: engineExhaust(0) * Math.log1p(fuel / orbit.dryMass),
  })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, record)
  await advance(page, 12)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  if (fromWarp) {
    const controls = page.locator('.controls')
    await controls.tap()
    const tray = page.getByRole('region', { name: 'Flight controls' })
    await tray.getByRole('button', { name: /Pitch ↑/ }).tap()
    const stop = tray.getByRole('button', { name: /Stop rotation/ })
    await stop.tap()
    await advance(page, 5 * 60)
    await expect(stop).toHaveAttribute('aria-pressed', 'true')
    await controls.tap()
    for (let i = 0; i < 4; i++) {
      await button('Increase time warp').tap()
      await advance(page, 8)
    }
    await expect(page.locator('.warp .factor')).toHaveText('100×')
  }
  await button('Flights').tap()
  await button('Landing controls').tap()
  const deck = page.locator('.landingDeck:visible')
  await deck.locator('.ldAuto').tap()
  await advance(page, 8)
  const approach = button('Approach')
  await reachable(approach)
  return { deck, approach, button, guidance: page.locator('.guidance') }
}

test('Approach from Damp at 100× shows how to land from the lunar hover', async ({ page }) => {
  const { deck, approach, guidance } = await descentMenu(page, 14_000, true)
  await expect(page.locator('.warp .factor')).toHaveText('100×')
  await snap(page, 'before-warp-check')
  await approach.tap()
  await advance(page, 120)
  await expect(guidance).toBeVisible()
  await expect(deck.locator('.ldStatus')).toHaveText('Approach')
  await snap(page, 'after-warp-check')
  await advance(page, 150_000, '.guidance[hidden]')
  await expect(guidance).toBeHidden()
  await advance(page, 120 * 60, '.ldNote', 'Hover ·')
  await expect(deck.locator('.ldNote')).toContainText('Hover ·')
  await expect(deck.locator('.ldMotion > div').first()).toHaveText(/Pad gap[78]\.\d+\s*m/)
  const hint = deck.locator('.ldPilot')
  const warning = deck.locator('.ldWarn')
  // A change of only a few metres along the orbit can put the pads over
  // a rough patch. Follow the displayed instructions in either case.
  const rough = (await deck.locator('.ldSite').textContent()) === 'Check site'
  if (rough) {
    await expect(warning).toContainText('Rate to move')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await expect(hint).toBeEmpty()
  } else {
    await expect(hint).toContainText('Rate → Settle −0.5')
    await expect(hint).toBeInViewport({ ratio: 0.99 })
  }
  await reachable(deck.locator('.ldRate'))
  await snap(page, 'warp-hover')
  await deck.locator('.ldRate').tap()
  await advance(page, 60)
  if (rough) {
    await expect(warning).toContainText('Adjust East or North')
    await snap(page, 'warp-move')
    const east = deck.locator('.ldAxes button').filter({ hasText: 'East' })
    const more = deck.locator('.ldMore')
    const zero = deck.locator('.ldZero')
    for (let attempts = 0; attempts < 3 && (await warning.textContent()); attempts++) {
      await east.tap()
      for (let i = 0; i < 3; i++) await more.tap()
      await advance(page, 60)
      const site = deck.locator('.ldSite')
      // At 0.3 m/s the first 45 seconds cover just 13.5 m. A rough patch
      // can be wider. Follow the cue and stop at the first clear footprint.
      for (let leg = 0; leg < 4 && (await site.textContent()) === 'Check site'; leg++) {
        await expect(warning).toHaveText('Zero rates once clear')
        await expect(warning).toBeInViewport({ ratio: 0.99 })
        await advance(page, 45 * 60, '.ldSite', 'Clear site')
      }
      await expect(site).toContainText('Clear site')
      await expect(deck.locator('.ldReadings')).toContainText('Zero rates to stop')
      await zero.tap()
      await advance(page, 10 * 60)
    }
  }
  await expect(deck.locator('.ldSite')).toContainText('Clear site')
  await expect(hint).toContainText('Settle −0.5 below')
  await expect(hint).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'warp-rate')
  const settle = deck.locator('.ldSettle')
  // Short phones have one row for the entire handover, including Settle.
  await reachable(settle)
  await settle.tap()
  await advance(page, 90 * 60, '.ldStatus', 'Landed')
  await advance(page, 6 * 60)
  await expect(deck.locator('.ldStatus')).toHaveText('Landed')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
  await snap(page, 'warp-landed')
})

for (const input of ['X', 'Cut'] as const) {
  test(`${input} withdraws Approach before the fuel check can light the engines`, async ({
    page,
  }) => {
    const { deck, approach, guidance } = await descentMenu(page, 12_000, true)
    await approach.tap()
    await advance(page, 2)
    const status = deck.locator('.ldPilot')
    await expect(status).toContainText('Checking fuel')
    await expect(status).toBeInViewport({ ratio: 0.99 })
    await snap(page, 'approach-pending')
    if (input === 'X') await page.keyboard.press('x')
    else {
      await page.locator('.controls').tap()
      const tray = page.getByRole('region', { name: 'Flight controls' })
      const cut = tray.getByRole('button', { name: /Cut/ })
      await reachable(cut)
      await cut.tap()
      await page.locator('.controls').tap()
    }
    await advance(page, 16)
    await expect(status).toContainText('Approach check cancelled')
    await expect(status).toBeInViewport({ ratio: 0.99 })
    await snap(page, 'approach-stopped')
    await advance(page, 65 * 60)
    await expect(guidance).toBeHidden()
    await expect(deck.locator('.ldStatus')).not.toHaveText('Approach')
    await expect(deck.locator('.ldPower')).toHaveText('0.0%')
    await expect(deck.locator('.ldFuel')).toHaveText('12000 kg')
    await snap(page, 'after-ignition-time')
  })
}

test('a second tap on Approach keeps guidance until an intentional takeover', async ({ page }) => {
  const { deck, approach, button, guidance } = await descentMenu(page, 18_000)
  const { x, y, width, height } = (await approach.boundingBox())!
  const tap = () => page.touchscreen.tap(x + width / 2, y + height / 2)
  await tap()
  await tap()
  await advance(page, 120)
  await expect(guidance).toBeVisible()
  await expect(deck.locator('.ldStatus')).toHaveText('Approach')
  await reachable(button('Manual'))
  await snap(page, 'second-tap')
  await button('Manual').tap()
  await advance(page, 12)
  await expect(guidance).toBeHidden()
  await expect(deck.locator('.ldStatus')).toHaveText('Manual')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
})

test('the lunar fuel check refuses before spending the return reserve', async ({ page }) => {
  const { deck, approach, guidance } = await descentMenu(page, 7900)
  await approach.tap()
  await advance(page, 120)
  const reason = deck.locator('.ldPilot')
  await expect(reason).toContainText('hover and return')
  await expect(reason).toBeInViewport({ ratio: 0.99 })
  await expect(guidance).toBeHidden()
  await snap(page, 'reserve')
  await page.setViewportSize({ width: 390, height: 700 })
  await advance(page, 8)
  await expect(reason).toBeInViewport({ ratio: 0.99 })
  await reachable(deck.locator('.ldAuto'))
  await snap(page, 'reserve-taller')
  await advance(page, 65 * 60)
  await expect(guidance).toBeHidden()
  await expect(deck.locator('.ldFuel')).toHaveText('7900 kg')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
})

test('a pilot can follow the low fuel warning to touchdown on a short phone', async ({ page }) => {
  // Start above the save boundary. The seed 1 automatic site rotated to
  // the archive epoch, 17 km above the pads, co-rotating and falling at
  // 72 m/s. Retain the active survey and the stock Exploration engine.
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  const { ship } = record.voyage.snapshot
  const fuel = 635
  Object.assign(ship, {
    position: { x: -1679503.3118829231, y: 288241.2301101549, z: 420949.07340700226 },
    velocity: { x: 68.10738854075959, y: -16.266708928357215, z: -17.3534864816251 },
    attitude: {
      x: 0.6069662867382213,
      y: 0.5014989699463295,
      z: 0.4020021098935373,
      w: 0.46742380507108366,
    },
    angularVelocity: { x: 0, y: 0.0000025710042479472957, z: -6.888985119744647e-7 },
    fuel,
    deltaV: engineExhaust(0) * Math.log1p(fuel / ship.dryMass),
  })
  await page.setViewportSize({ width: 320, height: 480 })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, record)
  await advance(page, 90 * 60)
  await page.getByRole('button', { name: 'Flights', exact: true }).tap()
  await page.getByRole('button', { name: 'Landing controls', exact: true }).tap()
  const deck = page.locator('.landingDeck:visible')
  async function press(key: string) {
    const target = deck.locator('.ld' + key)
    await reachable(target)
    const { x, y, width, height } = (await target.boundingBox())!
    await page.touchscreen.tap(x + width / 2, y + height / 2)
  }
  await press('Rate')
  await advance(page, 11 * 60)
  await press('Auto')
  await advance(page, 30)
  await press('Approach')
  await advance(page, 150 * 60, '.ldNote', 'Hover ·')
  await expect(deck.locator('.ldNote')).toContainText('Hover ·')
  await advance(page, 150 * 60, '.ldWarn', 'Rate → Settle')
  const warning = deck.locator('.ldWarn')
  await expect(warning).toHaveText('Low fuel · Rate → Settle −0.5')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'short-warning')
  await advance(page, 2 * 60)
  await press('Rate')
  await advance(page, 30)
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
  await snap(page, 'short-rate')
  await press('Settle')
  await advance(page, 4 * 60)
  await expect(warning).toHaveText('Low fuel · Settle −0.5 active')
  await snap(page, 'short-active')
  await advance(page, 60 * 60, '.ldStatus', 'Landed')
  await advance(page, 6 * 60)
  await expect(deck.locator('.ldStatus')).toHaveText('Landed')
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot)
    .toMatchObject({ frame: 'moon', landed: true })
  const landed = (await flightStorage(page, 'sol'))!.slot
  const remaining = landed.fuel!
  expect(remaining).toBeGreaterThan(0)
  expect(remaining).toBeLessThan(25)
  await expect(deck.locator('.ldFuel')).toHaveText(Math.round(remaining) + ' kg')
  await expect(deck.locator('.ldMission')).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'short-landed')
  await expect(deck.locator('.ldMission')).toContainText('Low fuel · Close panel → Scan')
  await reachable(deck.locator('.ldLaunch'))
  await surfaceSurvey(page, 'short')
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot)
    .toMatchObject({
      frame: 'moon',
      landed: true,
      fuel: remaining,
      surveys: landed.surveys! + 1,
      samples: landed.samples! + 1,
    })
  await page.getByRole('button', { name: 'Flights', exact: true }).tap()
  await page.getByRole('button', { name: 'Landing controls', exact: true }).tap()
  await press('Step')
  await advance(page, 12)
  await expect(deck).toHaveClass(/onFoot/)
})

// Seed 1 landings from surfaceSurvey.test.ts, with fuel set on the
// pads before verification. Keep every later control and save live.
async function resumeSurvey(page: Page, file: string, fuel?: number) {
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/' + file + '.txt', 'utf8'),
  ) as FlightRecord
  if (fuel !== undefined) {
    const ship = record.voyage.snapshot.ship
    ship.fuel = fuel
    ship.deltaV = engineExhaust(0) * Math.log1p(fuel / ship.dryMass)
  }
  await page.setViewportSize({ width: 320, height: 480 })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, record)
  await advance(page, 120)
  const deck = page.locator('.landingDeck:visible')
  await expect(deck.locator('.ldStatus')).toHaveText('Landed')
  return deck
}

async function surfaceSurvey(page: Page, name: string) {
  const close = page.getByRole('button', { name: 'Close surface flight' })
  await reachable(close)
  await close.tap()
  await advance(page, 12)
  const scan = page.locator('.scan')
  await snap(page, name + '-scan')
  await expect(scan).toHaveAccessibleName(/^Scan/)
  await reachable(scan)
  await scan.tap()
  await advance(page, 300)
  await snap(page, name + '-collect')
  await expect(scan).toHaveAccessibleName(/^Collect/)
  await reachable(scan)
  await scan.tap()
  await advance(page, 60)
  await snap(page, name + '-survey')
}

test('a dry Mars ship can still save both survey proofs without launching', async ({ page }) => {
  const deck = await resumeSurvey(page, 'dry-mars')
  const warning = deck.locator('.ldWarn')
  await snap(page, 'dry-mars')
  await expect(warning).toHaveText('Out of fuel · Close panel → Scan')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await expect(deck.locator('.ldLaunch')).toBeDisabled()
  await reachable(deck.locator('.ldStep'))
  await surfaceSurvey(page, 'dry')
  const saved = { frame: 'mars', landed: true, fuel: 0, surveys: 1, samples: 1 }
  await expect.poll(async () => (await flightStorage(page, 'sol'))?.slot).toMatchObject(saved)
  const checkReport = async () => {
    await expect(deck.locator('.ldLaunch')).toBeDisabled()
    await expect(warning).toHaveText('Fuel exhausted')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    const mission = deck.locator('.ldMission')
    await expect(mission).toContainText('Flights → Missions → File report')
    await expect(mission).toBeInViewport({ ratio: 0.99 })
    await expect(deck.locator('.ldMotion')).toBeInViewport({ ratio: 0.99 })
    await reachable(deck.locator('.ldStep'))
  }
  const tap = async (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('Flights')
  await tap('Landing controls')
  await advance(page, 30)
  await checkReport()
  await page.reload()
  await expect(deck.locator('.ldStatus')).toHaveText('Landed')
  await advance(page, 90)
  await checkReport()
  await snap(page, 'dry-report')
  expect((await flightStorage(page, 'sol'))?.slot).toMatchObject(saved)
  await tap('Flights')
  await tap('Missions')
  await tap('File report')
  await expect(page.getByRole('dialog', { name: 'Missions' })).toContainText('Surveyor · 2 merit')
  await snap(page, 'dry-filed')
})

test('a survey in a lunar valley needs only a short climb and a landing', async ({ page }) => {
  const deck = await resumeSurvey(page, 'moon-valley')
  const mission = deck.locator('.ldMission')
  const motion = deck.locator('.ldMotion')
  const checkGuidance = async (label: string, instruction: string) => {
    await expect(mission).toHaveText('Mission · ' + instruction)
    await expect(mission).toBeInViewport({ ratio: 0.99 })
    await expect(motion).toBeInViewport({ ratio: 0.99 })
    await expect(deck.locator('.ldFuel')).toBeInViewport({ ratio: 0.99 })
    await snap(page, 'valley-' + label)
  }
  await checkGuidance('start', 'Low fuel · Launch · Rate to 233 m Pad gap')
  await reachable(deck.locator('.ldLaunch'))
  await deck.locator('.ldLaunch').tap()
  await advance(page, 3 * 60)
  await checkGuidance('climb', 'Rate · Raise Vertical to +10 m/s')
  const vertical = deck.getByRole('slider', { name: 'Vertical velocity' })
  await vertical.scrollIntoViewIfNeeded()
  await reachable(vertical)
  const { x, y, width, height } = (await vertical.boundingBox())!
  await page.touchscreen.tap(x + width - 2, y + height / 2)
  await advance(page, 24 * 60)
  await expect(vertical).toHaveValue('10')
  await expect(deck.locator('.ldAxes b').first()).toHaveText('+10.0')
  await expect(deck.locator('.ldTrim')).toHaveText('Vertical +10.0 m/s')
  await expect(deck.locator('.ldTrim')).toBeInViewport({ ratio: 0.99 })
  await checkGuidance('up', 'Zero rates → Close panel → Scan')
  const zero = deck.locator('.ldZero')
  await zero.scrollIntoViewIfNeeded()
  await reachable(zero)
  await zero.tap()
  await advance(page, 9 * 60)
  await checkGuidance('hover', 'Close panel → Scan')
  await surfaceSurvey(page, 'valley')
  await page.getByRole('button', { name: 'Flights', exact: true }).tap()
  await page.getByRole('button', { name: 'Landing controls', exact: true }).tap()
  await advance(page, 30)
  await expect(mission).toContainText('Flights → Missions → File report')
  await deck.locator('.ldAuto').tap()
  await deck.locator('.ldApproach').tap()
  await advance(page, 60 * 60, '.ldNote', 'Hover ·')
  await snap(page, 'valley-settle')
  await expect(deck.locator('.ldNote')).toContainText('Hover ·')
  await deck.locator('.ldRate').tap()
  await advance(page, 60)
  await deck.locator('.ldSettle').tap()
  await advance(page, 60 * 60, '.ldStatus', 'Landed')
  await advance(page, 6 * 60)
  await expect(deck.locator('.ldStatus')).toHaveText('Landed')
  await snap(page, 'valley-landed')
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot)
    .toMatchObject({ frame: 'moon', landed: true, surveys: 1, samples: 1 })
  expect((await flightStorage(page, 'sol'))!.slot.fuel).toBeGreaterThan(700)
})

test('a parked crew can buy the drive for the journey home after its first Mars survey', async ({
  page,
}) => {
  const deck = await resumeSurvey(page, 'dry-mars', 5000)
  const mission = deck.locator('.ldMission')
  const tap = async (name: string) => {
    const target = page.getByRole('button', { name, exact: true })
    await target.tap()
    // The mission strip samples the ship every 0.2 s. Waiting on a
    // locator alone cannot advance the paused test clock.
    await advance(page, 24)
  }
  const checkGuidance = async (name: string, action: string) => {
    await expect(mission).toContainText(action)
    await expect(mission).toBeInViewport({ ratio: 0.99 })
    await snap(page, 'drive-' + name)
  }
  await surfaceSurvey(page, 'stock')
  await tap('Flights')
  await tap('Missions')
  await tap('File report')
  await tap('Board')
  await tap('Sea trials')
  await tap('Accept mission')
  const purchase = 'Flights → Upgrades → Jump drive 1'
  const office = page.getByRole('dialog', { name: 'Missions' })
  await expect(office).toContainText(purchase)
  await snap(page, 'drive-trial')
  await tap('Back to flight')
  await tap('Flights')
  await tap('Landing controls')
  await checkGuidance('funds', purchase)
  await tap('Flights')
  await tap('Upgrades')
  await expect(page.locator('.funds')).toHaveText('4 data · 2 resources')
  await tap('Review jump drive')
  await expect(page.getByRole('dialog', { name: 'Jump drive · Level 1' })).toContainText(
    'Spend 2 data · 1 resource',
  )
  await snap(page, 'drive-review')
  await tap('Buy upgrade')
  await expect(page.locator('.funds')).toHaveText('2 data · 1 resource')
  await expect(page.locator('.flight-journal .notice')).toHaveText(
    'Jump drive 1 · Spent 2 data and 1 resource',
  )
  await snap(page, 'drive-paid')
  await tap('Return to flight')
  if (!(await deck.isVisible())) {
    await tap('Flights')
    await tap('Landing controls')
  }
  await checkGuidance('ready', 'Launch → Level → Full throttle · Jump')
  await reachable(deck.locator('.ldLaunch'))
  await deck.locator('.ldLaunch').tap()
  await advance(page, 3 * 60)
  await checkGuidance('up', 'Level · Full throttle to Up 1.000 km/s')
  await reachable(deck.locator('.ldLevel'))
  await deck.locator('.ldLevel').tap()
  await advance(page, 20)
  const trim = deck.getByRole('slider', { name: 'Throttle' })
  await trim.scrollIntoViewIfNeeded()
  await reachable(trim)
  const { x, y, width, height } = (await trim.boundingBox())!
  await page.touchscreen.tap(x + width - 2, y + height / 2)
  await advance(page, 240)
  await expect(trim).toHaveValue('1')
  await checkGuidance('full', 'Level · Full throttle to Up 1.000 km/s')
  await advance(page, 60 * 70, '.ldMission', 'Cut thrust')
  await checkGuidance('cut', 'Cut thrust · Coast clear')
  await reachable(deck.locator('.ldCut'))
  await deck.locator('.ldCut').tap()
  await advance(page, 120)
  await checkGuidance('coast', 'Coast clear · Check jump fares')
  await deck.locator('.ldClose').tap()
  await advance(page, 60)
  await tap('Flights')
  await tap('Missions')
  await expect(office).toContainText('Coast clear · Check jump fares')
  await snap(page, 'drive-closed')
})
