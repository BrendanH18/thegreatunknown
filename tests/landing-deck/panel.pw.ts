import { expect, test, type Locator, type Page } from '@playwright/test'
import type { GearPhase, LandingDisplay, LandingMode, Session } from '../../src/core/contracts'
import { driftRequired } from '../../src/core/landing'
import { bearingSteps } from '../../src/core/missions'
import { reachable } from '../m6-onboarding/view'
import { button, last, mount, publish } from './fixture'

test.beforeEach(mount)

test('tiny hover corrections remain distinct from a cut engine', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  // The deck samples live telemetry at 10 Hz. Keep feeding it each
  // reading until the actual display reflects that sample.
  async function check(throttle: number, expected: string, fuel = 15000) {
    await expect
      .poll(async () => {
        await publish(page, { mode: 'rate', throttle, hover: 0.0004, fuel })
        return page.locator('.ldPower').textContent()
      })
      .toBe(expected)
  }
  await check(0.0003, '<0.1%')
  await expect(page.locator('.ldHover')).toHaveText('<0.1%')
  await check(0.0019, '0.2%')
  await check(0, '0.0%')
  await check(0.0003, '<0.1%')
  await check(0.0003, '0.0%', 0)
})

// Locator.tap() can silently scroll a clipped command into reach.
async function tap(control: Locator) {
  const { x, y, width, height } = (await control.boundingBox())!
  await control.page().touchscreen.tap(x + width / 2, y + height / 2)
}

for (const [program, name] of [
  ['approach', 'Approach'],
  ['ascent', 'To orbit'],
] as const) {
  test('repeated taps cannot replace ' + name + ' with a direct mode', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 })
    await publish(page, { mode: 'manual' })
    await tap(page.locator('.ldAuto'))
    const choice = button(page, name)
    await reachable(choice)
    const { x, y, width, height } = (await choice.boundingBox())!
    const repeat = () => page.touchscreen.tap(x + width / 2, y + height / 2)
    await repeat()
    await publish(page, { mode: program })
    await repeat()
    await repeat()
    expect(await page.evaluate(() => window.commands)).toEqual([{ type: 'mode', mode: program }])
    await tap(button(page, 'Cut thrust'))
    expect(await last(page)).toEqual({ type: 'cut' })
  })
}

for (const takeover of ['distinct tap', 'keyboard', 'later tap'] as const) {
  test('slow Approach ignores repeats but allows Manual by ' + takeover, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 })
    await page.clock.install({ time: new Date(0) })
    await page.clock.pauseAt(new Date(10_000))
    const reading = await page.evaluate(() => window.display.reading)
    await publish(page, {
      mode: 'manual',
      reading: { ...reading, gap: 107_000, vertical: 0, east: 1625 },
      fuel: 14_000,
      throttle: 0,
    })
    await tap(page.locator('.ldAuto'))
    const { x, y, width, height } = (await button(page, 'Approach').boundingBox())!
    const point = { x: x + width / 2, y: y + height / 2 }
    const repeat = () => page.touchscreen.tap(point.x, point.y)
    await repeat()
    await publish(page, { approachNotice: true, message: 'Checking fuel' })
    await page.clock.fastForward(500)
    await publish(page, { mode: 'approach', approachNotice: false, message: '' })
    const manual = button(page, 'Manual')
    expect(
      await manual.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point),
    ).toBe(true)
    // Tap at 900 ms and 1100 ms. The third tap is still part of the burst
    // even though Manual has now been under the finger for 600 ms.
    await page.clock.fastForward(400)
    await repeat()
    await page.clock.fastForward(200)
    await repeat()
    expect(await page.evaluate(() => window.commands)).toEqual([{ type: 'mode', mode: 'approach' }])
    if (takeover === 'keyboard') await manual.press('Enter')
    else if (takeover === 'distinct tap') {
      // The centres are only 10 px apart. Aim for the left half of Manual.
      const box = (await manual.boundingBox())!
      await page.touchscreen.tap(box.x + box.width / 4, box.y + box.height / 2)
    } else {
      await page.clock.fastForward(600)
      await publish(page, { pace: 2 })
      await repeat()
    }
    expect(await last(page)).toEqual({ type: 'mode', mode: 'manual' })
  })
}

test('a repeated tap on Modes cannot start a descent on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  await publish(page, { mode: 'rate', vertical: 0 })
  const auto = page.locator('.ldAuto')
  const settle = page.locator('.ldSettle')
  const { x, y, width, height } = (await settle.boundingBox())!
  const point = { x: x + width / 2, y: y + height / 2 }
  await tap(auto)
  await expect(auto).toContainText('Modes')
  const sameSpot = () => page.touchscreen.tap(point.x, point.y)
  await sameSpot()
  await expect(settle).toBeVisible()
  await sameSpot()
  await sameSpot()
  expect(await page.evaluate(() => window.commands)).toHaveLength(0)
  await settle.press('Enter')
  expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
})

test('a short phone has room for the mission and both choices after touchdown', async ({
  page,
}) => {
  for (const [width, height] of [
    [320, 480],
    [375, 553],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const fuel of [13, 0, 7200]) {
      const mission = !fuel
        ? 'Flights → Missions → File report'
        : fuel > 13
          ? 'Launch · Auto → To orbit'
          : 'Too little fuel to reach orbit'
      await publish(page, { phase: 'supported', fuel, mode: 'manual', throttle: 0 }, true, mission)
      await expect(page.locator('.ldFuel')).toBeInViewport({ ratio: 0.99 })
      await expect(page.locator('.ldMission')).toContainText(mission)
      await expect(page.locator('.ldMission')).toBeInViewport({ ratio: 0.99 })
      if (!fuel) {
        await expect(page.locator('.ldWarn')).toHaveText('Fuel exhausted')
        await expect(page.locator('.ldWarn')).toBeInViewport({ ratio: 0.99 })
        await publish(page, {}, true, 'Step outside')
        await expect(page.locator('.ldMission')).toContainText('Step outside')
      }
      await reachable(button(page, 'Step outside'))
      await reachable(button(page, 'Launch'))
      await expect(button(page, 'Launch')).toBeEnabled({ enabled: fuel > 0 })
      if (!fuel) {
        const action = 'Out of fuel · Close panel → Scan'
        await publish(page, {}, true, action)
        await expect(page.locator('.ldWarn')).toHaveText(action)
        await expect(page.locator('.ldMission')).toBeHidden()
        await expect(page.locator('.ldWarn')).toBeInViewport({ ratio: 0.99 })
        await expect(button(page, 'Launch')).toHaveAccessibleDescription('No fuel for liftoff')
        await reachable(button(page, 'Step outside'))
        await publish(page, { phase: 'free' }, true, action)
        await expect(page.locator('.ldWarn')).toHaveText('Fuel exhausted')
        await expect(page.locator('.ldMission')).toBeHidden()
      }
    }
  }
})

test('the edge of Modes cannot hand control to Rate on a repeated tap', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 })
  await publish(page, { mode: 'manual' })
  const auto = page.locator('.ldAuto')
  await tap(auto)
  const { x, y, height } = (await auto.boundingBox())!
  const repeat = () => page.touchscreen.tap(x + 8, y + height / 2)
  await repeat()
  await repeat()
  expect(await page.evaluate(() => window.commands)).toHaveLength(0)
  await tap(button(page, 'Rate'))
  expect(await last(page)).toEqual({ type: 'mode', mode: 'rate' })
})

test('a two-line orbital refusal fits between the readings and both rows of keys', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 })
  const reading = await page.evaluate(() => window.display.reading)
  await publish(page, {
    reading: { ...reading, gap: 106_600, vertical: 0, east: 1625 },
    mode: 'manual',
    refused: true,
    fuel: 7900,
    message: 'Autopilot off · Needs more Δv than the 3,707 m/s left to hover and return',
  })
  await expect(page.locator('.ldPilot')).toBeInViewport({ ratio: 0.99, timeout: 1500 })
  await reachable(page.locator('.ldAuto'))
})

const moon = { id: 'moon', name: 'Moon', radius: 1_737_400, mu: 4.9e12 }
const mercury = { id: 'mercury', name: 'Mercury', radius: 2_439_700, mu: 2.2032e13 }

function surfaceSample(page: Page, paused = true) {
  return async (
    vertical: number,
    program: 'descend' | 'ascend' | 'coast' | 'circularize' | null,
    {
      mode = 'manual' as LandingMode,
      fuel = 15000,
      gap = 492,
      tilt = 0,
      message = '',
      throttle = 0,
      dryMass = 6000,
      east = 0,
      eastTarget = 0,
      north = 0,
      northTarget = 0,
      body = moon,
      rate = -10,
      phase = 'free' as GearPhase,
    } = {},
  ) => {
    await page.clock.fastForward(120)
    const controls = {
      mode,
      phase,
      message,
      fuel,
      throttle,
      east: eastTarget,
      north: northTarget,
      vertical: mode === 'rate' ? rate : 0,
    }
    await page.evaluate(
      ({ vertical, program, gap, tilt, dryMass, east, north, body, controls, paused }) => {
        const { fuel } = controls
        const altitude = gap + 8
        const radius = body.radius + altitude
        const gravity = body.mu / (radius * radius)
        const session = {
          flight: {
            time: 1,
            paused,
            altitude,
            primary: { body },
            orbit: { energy: -1, periapsis: 0 },
            ship: {
              attitude: { x: 0, y: 0, z: 0, w: 1 },
              angularVelocity: { x: 0, y: 0, z: 0 },
              frameId: body.id,
              position: { x: radius, y: 0, z: 0 },
              velocity: { x: vertical, y: east, z: north },
              dryMass,
              fuel,
              deltaV: 495 * 9.80665 * Math.log1p(fuel / dryMass),
              integrity: 1,
            },
          },
          autopilot: {
            engaged: !!program,
            request: { program },
            phase: program === 'coast' || program === 'circularize' ? 'coasting' : 'steering',
          },
        } as Session
        const reading = {
          ...window.display.reading,
          bodyId: body.id,
          name: body.name,
          gap,
          tilt,
          vertical,
          east,
          north,
          gravity,
        }
        const display = {
          ...window.display,
          ...controls,
          reading,
          hover: ((dryMass + fuel) * gravity) / 240_000,
        }
        window.deck.update(display, true, '', paused, '', session)
      },
      { vertical, program, gap, tilt, dryMass, east, north, body, controls, paused },
    )
  }
}

test('paused surface guidance distinguishes a coast forecast from loss of braking', async ({
  page,
}) => {
  await page.clock.install()
  const forecast = page.locator('.ldForecast')
  const warning = page.locator('.ldWarn')
  const show = surfaceSample(page)
  for (const vertical of [-25, 0, 10]) {
    await show(vertical, vertical > 0 ? 'ascend' : 'descend')
    await expect(page.locator('.ldStatus')).toHaveText('Autopilot')
    await expect(page.locator('.ldPower')).toHaveText('0.0%')
    await expect(forecast).toHaveText('Impact risk without thrust')
    await expect(forecast).not.toHaveClass(/ldCaution/)
    await expect(warning).toBeEmpty()
  }
  await show(-150, 'descend')
  await expect(warning).toHaveText('Impact risk · Check thrust')
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(0, 'descend', { fuel: 0 })
  await expect(warning).toContainText('Fuel exhausted')
  await expect(forecast).toHaveText('Impact risk · Thrust off')
  await show(0, 'coast')
  await expect(forecast).toHaveText('Impact risk · Thrust off')
  await show(0, null)
  await expect(page.locator('.ldStatus')).toHaveText('Manual')
  await expect(forecast).toHaveText('Impact risk · Thrust off')
  await expect(forecast).toHaveClass(/ldCaution/)
})

test('Manual can take over external guidance even at zero thrust', async ({ page }) => {
  const manual = button(page, 'Manual')
  const status = page.locator('.ldStatus')
  const show = (owner: 'auto' | 'burn' | 'approach' | 'manual') =>
    page.evaluate((owner) => {
      // Keep the same control sample through a change of owner.
      const session = {
        flight: {
          paused: false,
          primary: { body: { id: 'earth', atmosphere: { top: 100_000 } } },
          orbit: { energy: -1, periapsis: 0 },
        },
        autopilot: { engaged: owner === 'auto' || owner === 'approach' },
        planner: { guidance: owner === 'burn' ? { phase: 'waiting' } : null },
      } as Session
      const mode = owner === 'approach' ? 'approach' : 'manual'
      window.deck.update({ ...window.display, mode, throttle: 0 }, true, '', false, '', session)
    }, owner)
  await page.evaluate(() => {
    const now = performance.now()
    performance.now = () => now
  })
  await show('manual')
  await manual.tap()
  expect(await last(page)).toBeUndefined()
  for (const owner of ['auto', 'burn'] as const) {
    await show(owner)
    await expect(status).toHaveText(owner === 'auto' ? 'Autopilot' : 'Guidance')
    await expect(manual).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.ldPower')).toHaveText('0.0%')
    await manual.tap()
  }
  expect(await page.evaluate(() => window.commands)).toEqual([
    { type: 'mode', mode: 'manual' },
    { type: 'mode', mode: 'manual' },
  ])
  await show('approach')
  await expect(status).toHaveText('Approach')
  await expect(button(page, 'Approach')).toHaveAttribute('aria-pressed', 'true')
  await show('manual')
  await expect(manual).toHaveAttribute('aria-pressed', 'true')
})

test('keeps impact risk and a refused Rate visible together on a heavy world', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const ground = await page.evaluate(() => window.display.reading)
  const reading = { ...ground, name: 'World 2', gravity: 10.3, gap: 3009, vertical: -5.8, tilt: 0 }
  await publish(page, { mode: 'level', reading, throttle: 1, hover: 1.026 })
  const warning = page.locator('.ldCritical .ldWarn')
  await expect(warning).toHaveText('Impact risk · Check thrust')
  await button(page, 'Rate').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'rate' })
  await publish(page, { refused: true, message: 'Too heavy to hover' })
  await expect(warning).toHaveText('Impact risk · Too heavy to hover')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await expect(page.locator('.ldNote')).toBeEmpty()
  await expect(page.locator('.ldPower')).toHaveText('100.0%')
  await expect(button(page, 'Level')).toHaveAttribute('aria-pressed', 'true')
  await publish(page, {
    reading: { ...reading, gap: 25, hazard: 'Uneven ground' },
    hover: 1,
    refused: false,
    message: 'Level · you control thrust',
  })
  await expect(warning).toHaveText('Impact risk · Check thrust')
  await expect(page.locator('.ldSite')).toHaveText('Check site')
})

for (const [width, height] of [
  [320, 480],
  [375, 553],
] as const) {
  test(`Auto reveals both choices in one tap at ${width} × ${height}`, async ({ page }) => {
    await page.clock.install()
    await page.setViewportSize({ width, height })
    const auto = page.locator('.ldAuto')
    const approach = button(page, 'Approach')
    const orbit = button(page, 'To orbit')
    const cut = button(page, 'Cut thrust')
    const reading = await page.evaluate(() => window.display.reading)
    await publish(page, {
      mode: 'manual',
      throttle: 0,
      reading: { ...reading, gap: 107000, vertical: 0 },
    })
    await tap(auto)
    for (const key of [approach, orbit, auto, cut]) await reachable(key)
    await expect(auto).toHaveAccessibleName(/Modes/)
    expect(await last(page)).toBeUndefined()
    await tap(approach)
    expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
    const message = 'Not enough fuel to hover and return'
    await page.clock.fastForward(120)
    await publish(page, { message, refused: true })
    const reason = page.locator('.ldPilot')
    await expect(reason).toHaveText(message)
    await expect(reason).toBeInViewport({ ratio: 0.99 })
    await expect(page.locator('.ldFuel')).toBeInViewport({ ratio: 0.99 })
    for (const key of [approach, orbit, auto, cut]) await reachable(key)
    await tap(auto)
    await expect(approach).toBeHidden()
    for (const name of ['Manual', 'Level', 'Rate']) await reachable(button(page, name))
    expect(await page.evaluate(() => window.commands)).toHaveLength(1)
  })
}

for (const [width, height] of [
  [320, 480],
  [375, 553],
  [412, 732],
] as const) {
  test(`Auto explains both refusals over water at ${width} × ${height}`, async ({ page }) => {
    await page.clock.install()
    await page.setViewportSize({ width, height })
    const auto = page.locator('.ldAuto')
    const approach = button(page, 'Approach')
    const orbit = button(page, 'To orbit')
    const cut = button(page, 'Cut thrust')
    const warning = page.locator('.ldWarn')
    const reason = page.locator('.ldPilot')
    const hazard = 'Water or shoreline'
    const ground = await page.evaluate(() => window.display.reading)
    const reading = { ...ground, gap: 399992, vertical: 0, east: 7190, hazard }
    const mission = 'Inspect all four surface locations and return to the station'
    const target = { latitude: 0, longitude: 0 }
    await publish(page, { mode: 'manual', throttle: 0, reading, target }, true, mission)
    await expect(warning).toHaveText(hazard)
    await reachable(auto)
    await tap(auto)
    for (const key of [approach, orbit, auto, cut]) await reachable(key)
    for (const [key, mode, message] of [
      [approach, 'approach', 'Approach needs a pad gap of 5 km or less'],
      [orbit, 'ascent', 'Start ascent from rest or a low hover'],
    ] as const) {
      // The pilot can read the mark and still see the next command's result.
      await page.locator('.ldReadings').evaluate((el) => (el.scrollTop = el.scrollHeight))
      await expect(page.locator('.ldBearing')).toBeInViewport({ ratio: 0.95 })
      await tap(key)
      expect(await last(page)).toEqual({ type: 'mode', mode })
      await publish(page, { refused: true, message }, true, mission)
      await expect(reason).toHaveText(message)
      await expect(reason).toBeInViewport({ ratio: 0.99 })
      await expect(warning).toBeEmpty()
      await expect(page.locator('.ldNote')).toBeEmpty()
      await expect(page.locator('.ldSite')).toHaveText('Check site')
      await expect(page.locator('.ldFuel')).toBeInViewport({ ratio: 0.99 })
      await expect(page.locator('.ldGauge')).toBeVisible()
      for (const choice of [approach, orbit, auto, cut]) await reachable(choice)
    }
    await tap(auto)
    for (const name of ['Manual', 'Level', 'Rate']) await reachable(button(page, name))
    await page.clock.fastForward(5100)
    await publish(page, { refused: false, message: '' }, true, mission)
    await expect(reason).toBeEmpty()
    await expect(warning).toHaveText(hazard)
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await reachable(auto)
    expect(await page.evaluate(() => window.commands)).toHaveLength(2)
  })
}

// Readings from an Enceladus survey turn aborted halfway through the burn.
// Rate starts with zero targets, so the first update can already say Slowing.
for (const [width, height] of [
  [320, 480],
  [390, 844],
] as const) {
  test(`interrupted survey keeps the next braking control in reach at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.clock.install()
    await page.setViewportSize({ width, height })
    const auto = page.locator('.ldAuto')
    const approach = button(page, 'Approach')
    const rate = button(page, 'Rate')
    const zero = button(page, 'Zero rates')
    const pace = button(page, 'Pace 1×')
    const mission = page.locator('.ldMission')
    const pilot = page.locator('.ldPilot')
    const status = page.locator('.ldStatus')
    const drift = page.locator('.ldMotion div:last-child b')
    const sample = (assignment: string, change: Partial<LandingDisplay>) =>
      publish(page, change, true, assignment)
    const reading = {
      ...(await page.evaluate(() => window.display.reading)),
      bodyId: 'enceladus',
      name: 'Enceladus',
      gravity: 0.11,
      gap: 4065,
      vertical: -80.6,
      east: 0,
      north: 94.8,
      tilt: 68.3,
    }
    async function check(line: Locator, text: string, speed: string) {
      await expect(line).toHaveText(text)
      await expect(drift).toHaveText(speed)
      for (const row of [page.locator('.ldMotion'), line, page.locator('.ldFuel')]) {
        await expect(row).toBeInViewport({ ratio: 0.99 })
        const clear = await row.evaluate((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return [0.05, 0.5, 0.95].every((part) =>
            node.contains(document.elementFromPoint(x + width * part, y + height / 2)),
          )
        })
        expect(clear, String(row)).toBe(true)
      }
      await reachable(button(page, 'Cut thrust'))
    }

    await sample(bearingSteps.zero, {
      mode: 'manual',
      reading,
      fuel: 17050,
      hover: 0.011,
      throttle: 0,
    })
    await check(mission, 'Mission · Rate → Zero rates', '94.8')
    await reachable(rate)
    await reachable(auto)
    await tap(auto)
    await reachable(approach)
    await tap(approach)
    expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
    await sample(bearingSteps.zero, { refused: true, message: driftRequired })
    const back = height < 700 ? 'Modes → ' : ''
    await check(pilot, 'Drift > 80 m/s · ' + back + 'Rate → Zero rates', '94.8')
    await expect(status).toHaveText('Manual')
    await reachable(auto)
    await page.screenshot({ path: test.info().outputPath('refused.png') })
    if (back) {
      await expect(auto).toHaveAccessibleName(/Modes/)
      await tap(auto)
      await page.clock.fastForward(120)
      await sample(bearingSteps.zero, {})
      await check(pilot, 'Drift > 80 m/s · Rate → Zero rates', '94.8')
    }
    await reachable(rate)
    await tap(rate)
    expect(await last(page)).toEqual({ type: 'mode', mode: 'rate' })
    await sample(bearingSteps.slowing, {
      mode: 'rate',
      refused: false,
      message: 'Turning upright · thrust off',
    })
    await expect(status).toHaveText('Rate assist')
    await check(mission, 'Mission · Drift goal ≤75 m/s · Pace 4×', '94.8')
    await reachable(zero)
    await reachable(pace)
    await page.screenshot({ path: test.info().outputPath('brake.png') })
    await tap(zero)
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
    await tap(pace)
    expect(await last(page)).toEqual({ type: 'pace' })
    const braking = { ...reading, gap: 3520, vertical: 0, tilt: 26.6, north: 105.9 }
    await sample(bearingSteps.slowing, {
      pace: 4,
      reading: braking,
      throttle: 0.007,
      fuel: 16605,
      message: 'Rate · tracking surface speeds',
    })
    await check(mission, 'Mission · Drift goal ≤75 m/s', '105.9')
    await reachable(button(page, 'Pace 4×'))
    await page.screenshot({ path: test.info().outputPath('slowing.png') })

    // The pilot can read the progress below the 80 m/s hard limit while
    // waiting for the safer handover. Updated readings leave Pace in reach.
    await page.clock.fastForward(120)
    await sample(bearingSteps.slowing, { reading: { ...braking, north: 79 } })
    await check(mission, 'Mission · Drift goal ≤75 m/s', '79.0')
    await reachable(button(page, 'Pace 4×'))
    await sample(bearingSteps.approach, { reading: { ...braking, north: 75 } })
    await check(mission, 'Mission · Auto → Approach', '75.0')
    await reachable(auto)
    await page.screenshot({ path: test.info().outputPath('ready.png') })
    await tap(auto)
    await reachable(approach)
    await tap(approach)
    expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
    await sample(bearingSteps.approaching, {
      mode: 'approach',
      pace: 1,
      reading: { ...braking, north: 75.4 },
      message: 'Approach · slowing drift',
    })
    await expect(status).toHaveText('Approach')
    await expect(drift).toHaveText('75.4')
    await expect(approach).toHaveAttribute('aria-pressed', 'true')
    await expect(mission).toBeHidden()
    await expect(pilot).toBeEmpty()
    await expect(page.locator('.ldWarn')).toBeEmpty()
    await reachable(button(page, 'Cut thrust'))

    // While the deck is still open, the pilot may need Cut, then
    // the close button to reach the next scan.
    await sample(bearingSteps.coastDown, {
      mode: 'rate',
      reading: { ...braking, gap: 6560, north: 122.7 },
    })
    await check(mission, 'Mission · Cut · Coast to 4.5 km', '122.7')
    await reachable(button(page, 'Cut thrust'))
    await page.screenshot({ path: test.info().outputPath('high.png') })
    await sample(bearingSteps.coastFree, { reading: { ...braking, gap: 4233, north: 170.5 } })
    await check(mission, 'Mission · Cut · Keep orbit', '170.5')
    await reachable(button(page, 'Cut thrust'))
    await page.screenshot({ path: test.info().outputPath('coast.png') })
    await sample('65.8° · Close panel → Scan at 1×', { mode: 'manual', throttle: 0 })
    await check(mission, 'Mission · 65.8° · Close panel → Scan at 1×', '170.5')
    await reachable(button(page, 'Close surface flight'))
    await page.screenshot({ path: test.info().outputPath('clear-orbit.png') })
  })
}

test('a refusal never replaces local terrain, fuel or gear warnings', async ({ page }) => {
  const reading = await page.evaluate(() => window.display.reading)
  const hazard = 'Water or shoreline'
  const warning = page.locator('.ldWarn')
  await publish(page, {
    mode: 'manual',
    reading: { ...reading, gap: 5000, hazard },
    refused: true,
    message: 'Start ascent from rest or a low hover',
  })
  await expect(warning).toHaveText(hazard)
  await publish(page, { reading: { ...reading, gap: 400000, hazard }, fuel: 0, throttle: 0 })
  await expect(warning).toHaveText(hazard + ' · Fuel exhausted')
  await publish(page, { phase: 'offline', fuel: 15000 })
  await expect(warning).toContainText('Landing gear offline')
})

test('an impact forecast outranks a refusal even over distant water', async ({ page }) => {
  await page.evaluate(() => {
    const reading = {
      ...window.display.reading,
      gap: 399992,
      vertical: -10,
      hazard: 'Water or shoreline',
    }
    const session = {
      flight: {
        time: 60,
        altitude: 400000,
        primary: { body: { id: 'earth', radius: 6371000 } },
        orbit: { periapsis: 6000000 },
        ship: {
          frameId: 'earth',
          position: { x: 6771000, y: 0, z: 0 },
          velocity: { x: -10, y: 7300, z: 0 },
          fuel: 15000,
          dryMass: 6000,
        },
      },
    } as Session
    const message = 'Approach needs a pad gap of 5 km or less'
    window.deck.update(
      { ...window.display, mode: 'manual', reading, throttle: 0, refused: true, message },
      true,
      '',
      false,
      '',
      session,
    )
  })
  await expect(page.locator('.ldWarn')).toHaveText('Impact risk · Check periapsis')
  await expect(page.locator('.ldPilot')).toBeEmpty()
  await expect(page.locator('.ldNote')).toContainText('Approach needs')
})

test('opening Auto keeps keyboard focus and the warning until a pilot chooses', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 480 })
  const reading = await page.evaluate(() => window.display.reading)
  await publish(page, { mode: 'manual', reading: { ...reading, hazard: 'Uneven ground' } })
  const auto = page.locator('.ldAuto')
  await auto.focus()
  await page.keyboard.press('Enter')
  await expect(auto).toBeFocused()
  await expect(page.locator('.ldWarn')).toBeInViewport({ ratio: 0.99 })
  await reachable(button(page, 'To orbit'))
  await page.keyboard.press('Tab')
  await expect(button(page, 'Approach')).toBeFocused()
  expect(await last(page)).toBeUndefined()
})

test('shows a refusal once above the Auto buttons without displacing a braking warning', async ({
  page,
}) => {
  await page.clock.install()
  const pilot = page.locator('.ldPilot')
  const note = page.locator('.ldNote')
  const message = 'Orbit needs ≥3397 m/s Δv · 2923 left'
  await page.setViewportSize({ width: 320, height: 568 })
  await button(page, /Auto/).tap()
  await button(page, 'To orbit').tap()
  await page.clock.fastForward(120)
  await publish(page, { refused: true, message })
  await expect(pilot).toHaveText(message)
  await expect(pilot).toBeInViewport({ ratio: 0.99 })
  await expect(note).toBeEmpty()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(pilot).toBeInViewport({ ratio: 0.99 })
  await expect(page.getByText(message, { exact: true })).toHaveCount(1)
  const ground = await page.evaluate(() => window.display.reading)
  await publish(page, { mode: 'level', reading: { ...ground, vertical: -20 } })
  await expect(page.locator('.ldWarn')).toHaveText('Fast descent · Rate to brake')
  await expect(pilot).toBeEmpty()
  await expect(note).toHaveText(message)
})

test('steering out of a fast Approach warns while Rate can still brake', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const warning = page.locator('.ldWarn')
  const ground = await page.evaluate(() => window.display.reading)
  const reading = {
    ...ground,
    bodyId: 'mars',
    name: 'Mars',
    gravity: 3.71,
    gap: 100,
    vertical: -25.3,
  }
  await publish(page, { mode: 'approach', reading, hover: 0.37 })
  await expect(warning).toBeEmpty()
  await publish(page, { mode: 'manual', throttle: 0.37 })
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await expect(button(page, 'Rate')).toBeEnabled()
  await publish(page, { mode: 'level', reading: { ...reading, gap: 200, vertical: -26.5 } })
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  await publish(page, { reading: { ...reading, hazard: 'Uneven ground' } })
  await expect(warning).toHaveText('Fast descent · Rate to brake', { timeout: 2000 })
  await expect(page.locator('.ldSite')).toHaveText('Check site')
  await expect(button(page, 'Rate')).toBeEnabled()
  await publish(page, { mode: 'rate' })
  await expect(warning).toHaveText('Uneven ground')
  await publish(page, { reading })
  await expect(warning).toBeEmpty()
  await publish(page, { mode: 'level', reading: { ...reading, gap: 100, vertical: -1 } })
  await expect(warning).toBeEmpty()
})

test('Cut and tilt warn earlier than a steady descent at hover power', async ({ page }) => {
  await page.clock.install()
  const warning = page.locator('.ldWarn')
  const ground = await page.evaluate(() => window.display.reading)
  const reading = { ...ground, gravity: 3.71, gap: 300, vertical: -1, tilt: 0 }
  await publish(page, { mode: 'manual', reading, hover: 0.37, throttle: 0.37 })
  await expect(warning).toBeEmpty()
  await publish(page, { throttle: 0 })
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  await page.clock.fastForward(100) // The next telemetry sample.
  await publish(page, { reading: { ...reading, gap: 450 } })
  await expect(warning).toBeEmpty()
  await publish(page, { reading: { ...reading, gap: 140, tilt: 65 }, throttle: 0.37 })
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  await page.clock.fastForward(100)
  await publish(page, { reading: { ...reading, vertical: 1 } })
  await expect(warning).toBeEmpty()
})

test('Rate follows the full footprint across falling and rising ground', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  const warning = page.locator('.ldWarn')
  const pilot = page.locator('.ldPilot')
  const site = page.locator('.ldSite')
  const reading = await page.evaluate(() => ({
    ...window.display.reading,
    gap: 8,
    slope: 3.1,
    vertical: 0,
    tilt: 0,
    east: 0,
    north: 0,
  }))
  await page.clock.install()
  await publish(page, { reading, mode: 'approach', message: 'Hover · use Rate to move sideways' })
  // The centre looks clear. One of the neighbouring footprints is rough.
  await publish(page, { siteHazard: 'Uneven ground' })
  await expect(site).toHaveText('Check site')
  await expect(warning).toHaveText('Uneven ground · Rate to move')
  await expect(page.locator('.ldHelp')).toContainText('find a clear site')
  await expect(pilot).toBeEmpty()
  await page.screenshot({ path: test.info().outputPath('uneven.png') })
  await publish(page, { mode: 'rate', message: 'Rate · tracking surface speeds' })
  await expect(warning).toHaveText('Uneven ground · Adjust East or North')
  await expect(page.locator('.ldHelp')).toContainText('try another direction')
  await page.clock.fastForward(120)
  await publish(page, { reading: { ...reading, gap: 15.9 }, east: 0.3 })
  await expect(warning).toHaveText('Zero rates once clear')
  await publish(page, { siteHazard: '', east: 0 })
  await expect(site).toHaveText('✓ Clear site')
  await expect(pilot).toContainText('Settle −0.5 below')
  await expect(pilot).toBeInViewport({ ratio: 0.99 })

  await publish(page, { reading: { ...reading, east: 1.3, hazard: 'Uneven ground' }, east: 0.3 })
  await expect(warning).toHaveText('Uneven ground · Zero rates to stop')
  await publish(page, { reading: { ...reading, east: 0.3, slope: 6, hazard: 'Slope too steep' } })
  await expect(warning).toHaveText('Zero rates once clear')
  await publish(page, { reading: { ...reading, gap: 2.9, east: 0.3, hazard: 'Uneven ground' } })
  await expect(warning).toHaveText('Low gap · Zero rates, then climb')
  await publish(page, {
    reading: { ...reading, gap: 4, east: 0.3, hazard: 'Slope too steep' },
    east: 0.3,
  })
  await expect(warning).toHaveText('Low gap · Zero rates, then climb')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: test.info().outputPath('low-gap.png') })
  await expect(site).toHaveText('Check site')
  await page.clock.fastForward(120)
  // Positive radial speed alone cannot keep the ship off a rising slope.
  await publish(page, {
    reading: { ...reading, gap: 3.95, east: 3, vertical: 0.1, hazard: 'Slope too steep' },
    east: 3,
    vertical: 0.1,
  })
  await expect(warning).toHaveText('Low gap · Zero rates, then climb')
  await page.clock.fastForward(120)
  await publish(page, {
    reading: { ...reading, gap: 3.9, hazard: 'Slope too steep' },
    east: 0,
    vertical: 0,
  })
  await expect(warning).toHaveText('Low gap · Set Vertical to +1 m/s')
  await expect(pilot).toBeEmpty()
  await publish(page, { phase: 'offline' })
  await expect(warning).toContainText('Landing gear offline')
})

function hoverReading(page: Page) {
  return page.evaluate(() => ({
    ...window.display.reading,
    gap: 8,
    vertical: 0,
    tilt: 0,
    east: 0,
    north: 0,
  }))
}

test('a low hover shows how to land only at a clear site', async ({ page }) => {
  const pilot = page.locator('.ldPilot')
  const reading = await hoverReading(page)
  await page.clock.install()
  for (const [width, height] of [
    [375, 553],
    [320, 480],
    [390, 700],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await publish(
      page,
      { mode: 'approach', reading, message: 'Hover · take control to land' },
      true,
      'Scan this world',
    )
    await expect(pilot).toContainText('Rate → Settle −0.5')
    await expect(pilot).toBeInViewport({ ratio: 0.99, timeout: 1500 })
    await reachable(button(page, 'Rate'))
    await publish(page, { mode: 'rate', message: 'Rate · tracking surface speeds' })
    await expect(pilot).toContainText('Settle −0.5 below')
    await expect(pilot).toBeInViewport({ ratio: 0.99, timeout: 1500 })
    await page.clock.fastForward(120)
    await publish(page, { reading: { ...reading, hazard: 'Uneven ground' } })
    await expect(pilot).toBeEmpty()
    const warning = page.locator('.ldWarn')
    await expect(warning).toHaveText('Uneven ground · Adjust East or North')
    await expect(warning).toBeInViewport({ ratio: 0.99, timeout: 1500 })
    await publish(page, { mode: 'approach', message: 'Hover · use Rate to move sideways' })
    await expect(warning).toHaveText('Uneven ground · Rate to move')
    await expect(pilot).toBeEmpty()
    await publish(page, { mode: 'rate', east: 0.3 })
    await expect(warning).toHaveText('Zero rates once clear')
    await page.clock.fastForward(120)
    await publish(page, { reading })
    await expect(pilot).toHaveText('Zero rates to stop drift')
    await publish(page, { mode: 'manual', east: 0 })
  }
})

for (const [width, height] of [
  [320, 480],
  [375, 553],
  [390, 844],
] as const) {
  test(`a slow sidestep at 8 m stops only after the site clears at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.clock.install()
    await page.setViewportSize({ width, height })
    const reading = await hoverReading(page)
    const warning = page.locator('.ldWarn')
    const pilot = page.locator('.ldPilot')
    const rate = button(page, 'Rate')
    await publish(page, {
      mode: 'approach',
      message: 'Hover · use Rate to move sideways',
      siteHazard: 'Uneven ground',
      throttle: 0.413,
      reading,
    })
    await expect(warning).toHaveText('Uneven ground · Rate to move')
    await reachable(rate)
    await tap(rate)
    expect(await last(page)).toEqual({ type: 'mode', mode: 'rate' })
    await publish(page, { mode: 'rate', message: 'Rate · tracking surface speeds' })
    await expect(warning).toHaveText('Uneven ground · Adjust East or North')
    const east = button(page, /^East/)
    await east.scrollIntoViewIfNeeded()
    await reachable(east)
    await tap(east)
    const more = button(page, 'Increase east velocity')
    await reachable(more)
    for (let i = 1; i <= 3; i++) {
      await tap(more)
      expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: i / 10, north: 0 })
      await publish(page, { east: i / 10, reading: { ...reading, east: (i - 1) / 10 } })
      await expect(warning).toHaveText('Zero rates once clear')
      await expect(warning).toBeInViewport({ ratio: 0.99 })
      await expect(pilot).toBeEmpty()
    }
    // Hold the same speed across the boundary so only the footprint changes.
    await page.clock.fastForward(120)
    await publish(page, { reading: { ...reading, east: 0.3 } })
    await expect(warning).toHaveText('Zero rates once clear')
    await expect(page.locator('.ldHelp')).not.toContainText('Zero rates to stop')
    const zero = button(page, 'Zero rates')
    await zero.scrollIntoViewIfNeeded()
    await reachable(zero)
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: test.info().outputPath('crossing.png') })
    await publish(page, { siteHazard: '' })
    await expect(warning).toBeEmpty()
    await expect(pilot).toHaveText('Zero rates to stop drift')
    await expect(pilot).toBeInViewport({ ratio: 0.99 })
    await reachable(zero)
    await page.screenshot({ path: test.info().outputPath('clear.png') })

    // At the recommended 1 m/s the drift caution takes the pilot's line.
    // Keep the action visible even as the hover bobs up and down.
    for (const [speed, vertical] of [
      [0.49, 0],
      [0.5, 0],
      [1, -0.01],
      [1, 0.01],
      [1, 0],
    ] as const) {
      await page.clock.fastForward(120)
      await publish(page, { east: 1, reading: { ...reading, east: speed, vertical } })
      const caution = speed >= 0.5 && vertical <= 0
      const cue = caution ? warning : pilot
      await expect(cue).toHaveText('Zero rates to stop drift')
      await expect(cue).toBeInViewport({ ratio: 0.99 })
      await expect(caution ? pilot : warning).toBeEmpty()
    }
    await reachable(zero)
    await page.screenshot({ path: test.info().outputPath('drift.png') })
    await tap(zero)
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
    await publish(page, { east: 0, reading })
    await expect(pilot).toContainText('Settle −0.5 below')
    const settle = button(page, /Settle/)
    await reachable(settle)
    await page.screenshot({ path: test.info().outputPath('settle-ready.png') })
    await tap(settle)
    expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  })
}

test('rate advice follows the requested motion as the ship lifts, hovers and settles', async ({
  page,
}) => {
  const help = page.locator('.ldHelp')
  await publish(page, { phase: 'supported', mode: 'manual' })
  await expect(help).toContainText('Launch sets a 3 m/s climb')
  await button(page, 'Launch').tap()
  await publish(page, { phase: 'lifting', mode: 'rate', vertical: 3 })
  await expect(help).toContainText('Zero rates to hover')
  await publish(page, { phase: 'free' })
  await expect(help).toContainText('Auto → To orbit')
  await expect(help).not.toContainText('down')
  await button(page, 'Zero rates').tap()
  await publish(page, { vertical: 0 })
  await expect(help).toContainText('Settle −0.5')
  await page.keyboard.press('ArrowLeft')
  await publish(page, { east: -0.1 })
  await expect(help).toContainText('drift')
  await button(page, /Settle/).tap()
  await publish(page, { vertical: -0.5, east: 0 })
  await expect(help).toContainText('0.5 m/s down')
  await expect(help).not.toContainText('To orbit')
  await publish(page, { phase: 'contact', settling: true })
  await expect(help).toContainText('stable support')
  await publish(page, { phase: 'supported', settling: false, fuel: 0, throttle: 0 })
  await expect(help).toBeHidden()
  await expect(page.locator('.ldWarn')).toHaveText('Fuel exhausted')
})

test('an empty tank shows the requested trim, zero thrust and the terrain warning', async ({
  page,
}) => {
  await publish(page, { mode: 'manual', fuel: 0, throttle: 0, throttleDemand: 0 })
  const rail = page.getByRole('slider', { name: 'Throttle' })
  await rail.press('End')
  expect(await last(page)).toEqual({ type: 'throttle', value: 1 })
  await publish(page, { throttleDemand: 1 })
  await expect(rail).toHaveValue('1')
  await expect(page.locator('.ldPower')).toHaveText('0.0%')
  await expect(page.locator('.ldGauge i')).toHaveCSS('width', '0px')
  await expect(page.locator('.ldWarn')).toHaveText('No fuel · Thrust off')
  await expect(page.locator('.ldHelp')).toBeHidden()
  await page.evaluate(() => {
    Object.assign(window.display.reading, { vertical: -2 })
    window.deck.update({ ...window.display, phase: 'contact' }, true)
  })
  await expect(page.locator('.ldWarn')).toHaveText('Slow descent to 0.5 m/s · No fuel · Thrust off')
  await button(page, 'Cut thrust').tap()
  await publish(page, { throttleDemand: 0 })
  await expect(rail).toHaveValue('0')
  await expect(page.locator('.ldWarn')).toContainText('Fuel exhausted')
})

test('a short phone keeps the chosen speed target beside its slider', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  const label = page.locator('.ldTrim')
  const slider = page.getByRole('slider')
  for (const [axis, key, value] of [
    ['East', 'End', '+5.0'],
    ['North', 'Home', '-5.0'],
    ['Vertical', 'End', '+10.0'],
  ] as const) {
    await button(page, new RegExp('^' + axis)).tap()
    await expect(slider).toHaveAccessibleName(axis + ' velocity')
    await slider.scrollIntoViewIfNeeded()
    await reachable(slider)
    await slider.press(key)
    await expect(label).toHaveText(axis + ' ' + value + ' m/s')
    await expect(label).toBeInViewport({ ratio: 0.99 })
    await expect(page.locator('.ldMotion')).toBeInViewport({ ratio: 0.99 })
  }
  await publish(page, { mode: 'manual' })
  await expect(label).toBeHidden()
  await expect(slider).toHaveAccessibleName('Throttle')
})

test('fine adjustments keep the other axes and use real downward and lateral speeds', async ({
  page,
}) => {
  await expect(page.locator('.ldMotion')).toContainText('Down0.51 m/s')
  await expect(page.locator('.ldMotion')).toContainText('Drift0.05 m/s')
  await button(page, /Settle/).tap()
  expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await publish(page, { vertical: -0.5 })
  await button(page, 'Decrease vertical velocity').tap()
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('ArrowLeft')
  expect(await last(page)).toEqual({ type: 'rate', vertical: -0.6, east: -0.1, north: 0.1 })
  const slider = page.getByRole('slider')
  await slider.press('End')
  await button(page, /^North/).tap()
  await slider.press('Home')
  await button(page, /^Vertical/).tap()
  await slider.press('End')
  expect(await last(page)).toEqual({ type: 'rate', vertical: 10, east: 5, north: -5 })
  await slider.press('Home')
  expect(await last(page)).toMatchObject({ vertical: -10 })
  await button(page, 'Zero rates').press('Enter')
  expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
})

test('manual and level use fractional throttle, guidance requires an explicit selection', async ({
  page,
}) => {
  await button(page, 'Manual').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'manual' })
  await publish(page, { mode: 'manual' })
  await button(page, 'Set hover throttle').tap()
  expect(await last(page)).toEqual({ type: 'throttle', value: 0.413 })
  await page.keyboard.press('ArrowDown')
  expect(await last(page)).toEqual({ type: 'throttle', value: 0.412 })
  await button(page, 'Level').press('Enter')
  expect(await last(page)).toEqual({ type: 'mode', mode: 'level' })
  await publish(page, { mode: 'level' })
  const throttle = page.getByRole('slider', { name: 'Throttle' })
  await throttle.press('End')
  expect(await last(page)).toEqual({ type: 'throttle', value: 1 })
  await throttle.press('Home')
  expect(await last(page)).toEqual({ type: 'throttle', value: 0 })
  const sent = await page.evaluate(() => window.commands.length)
  await button(page, /Auto/).tap()
  expect(await page.evaluate(() => window.commands.length)).toBe(sent)
  await button(page, 'Approach').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
  await publish(page, { mode: 'approach' })
  await button(page, 'To orbit').press('Enter')
  expect(await last(page)).toEqual({ type: 'mode', mode: 'ascent' })
  await publish(page, { mode: 'ascent' })
  await expect(throttle).toBeHidden()
  await button(page, 'Cut thrust').tap()
  expect(await last(page)).toEqual({ type: 'cut' })
})

test('pace resumes only once the gear is loaded and launch needs support', async ({ page }) => {
  await page.evaluate(() => {
    Object.assign(window.display.reading, { gap: 3 })
    window.deck.update(window.display, true)
  })
  await expect(button(page, /Pace/)).toBeDisabled()
  await publish(page, { phase: 'contact', mode: 'manual' })
  await expect(button(page, /Pace/)).toBeHidden()
  for (const mode of ['manual', 'rate', 'level'] as const) {
    await publish(page, { phase: 'contact', mode, settling: true })
    await expect(button(page, 'Launch')).toBeHidden()
    await button(page, /Pace/).tap()
  }
  expect(await page.evaluate(() => window.commands)).toEqual(Array(3).fill({ type: 'pace' }))
  await publish(page, { phase: 'supported', settling: false })
  await expect(button(page, 'Manual')).toBeHidden()
  await button(page, 'Launch').tap()
  expect(await last(page)).toEqual({ type: 'launch' })
})

test('a failed download keeps powered flight available and offers a retry', async ({ page }) => {
  await publish(page, { phase: 'offline', mode: 'manual' })
  await expect(page.locator('.ldWarn')).toHaveText(/climb or retry/i)
  await expect(page.locator('.ldHelp')).toContainText('Keep clear')
  await expect(page.getByRole('slider')).toBeEnabled()
  await button(page, 'Retry gear').tap()
  expect(await last(page)).toEqual({ type: 'retry' })
  await publish(page, { phase: 'free' })
  await expect(button(page, 'Retry gear')).toBeHidden()
})

test('validates signed marks, keeps drafts while reading changes, and removes the mark', async ({
  page,
}) => {
  await button(page, 'Surface mark').tap()
  const lat = page.getByLabel('Latitude °N')
  const lon = page.getByLabel('Longitude °E')
  await lat.fill(' ')
  await button(page, 'Set mark').tap()
  await expect(page.getByRole('alert')).toContainText('90')
  await lat.fill('-90')
  await lon.fill('181')
  await lon.press('Enter')
  await expect(lon).toBeFocused()
  await lon.fill('-180')
  await lon.press('ArrowUp')
  await publish(page, { pace: 4 })
  expect(await last(page)).toBeUndefined()
  await button(page, 'Set mark').tap()
  const site = { latitude: -90, longitude: -180 }
  expect(await last(page)).toEqual({ type: 'mark', site })
  await publish(page, { target: site })
  await expect(page.locator('.ldBearing')).toContainText('000° · 43.0 m')
  await button(page, 'Surface mark').tap()
  await button(page, 'Use here').tap()
  await expect(lon).toHaveValue('-123.1000000')
  await button(page, 'Remove').tap()
  expect(await last(page)).toEqual({ type: 'mark', site: null })
})

test('the mark form says how to get the flight controls back and yields to danger', async ({
  page,
}) => {
  const lat = page.getByLabel('Latitude °N')
  const pilot = page.locator('.ldPilot')
  const warning = page.locator('.ldWarn')
  const rate = button(page, 'Rate')
  // Readings are sampled every 100 ms.
  const read = async (change: Parameters<typeof publish>[1]) => {
    await page.waitForTimeout(120)
    await publish(page, change)
  }
  const ground = await page.evaluate(() => window.display.reading)
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [844, 390],
    [320, 568],
  ] as const) {
    await page.setViewportSize({ width, height })
    const hover = { ...ground, gap: 25, vertical: 0, east: 0, north: 0 }
    await read({ mode: 'rate', throttle: 0.4, reading: hover })
    await expect(pilot).toHaveText('To land · choose Settle −0.5 below')
    await button(page, 'Surface mark').tap()
    await read({})
    await expect(pilot).toHaveText('Close ⚑ Mark for flight controls')
    await expect(pilot).toBeInViewport({ ratio: 0.99 })
    await expect(rate).toBeHidden()

    // Cut hands the ship back at once.
    await button(page, 'Cut thrust').tap()
    expect(await last(page)).toEqual({ type: 'cut' })
    await expect(lat).toBeHidden()
    await expect(rate).toBeVisible()

    // A fall that starts while the pilot types does the same.
    await read({ mode: 'manual', throttle: 0.16 })
    await button(page, 'Surface mark').tap()
    await lat.fill('12.5')
    const fall = { ...hover, vertical: -1.4 }
    await read({ throttle: 0, reading: fall })
    await expect(warning).toHaveText('Fast descent · Rate to brake')
    await expect(lat).toBeHidden()
    await expect(rate).toBeInViewport({ ratio: 0.99 })
    await expect(page.locator('#space')).toBeFocused()

    // The pilot can insist while the same danger lasts.
    await button(page, 'Surface mark').tap()
    await read({ reading: { ...fall, vertical: -1.5 } })
    await expect(warning).toHaveText('Fast descent · Rate to brake')
    await expect(pilot).toHaveText('Close ⚑ Mark for flight controls')
    await expect(lat).toBeVisible()
    await button(page, 'Surface mark').tap()
    await read({ reading: hover, throttle: 0.4 })
  }
})

test('a form that closes by itself never passes its tap or Enter to the flight', async ({
  page,
}) => {
  const lat = page.getByLabel('Latitude °N')
  const warning = page.locator('.ldWarn')
  const tools = page.locator('.ldTools')
  const ground = await page.evaluate(() => window.display.reading)
  const hover = { ...ground, gap: 25, vertical: 0, east: 0, north: 0 }
  const fall = { ...hover, vertical: -1.4 }
  await page.evaluate(() =>
    window.addEventListener('keydown', (event) => {
      document.body.dataset.keys = (document.body.dataset.keys ?? '') + event.key
    }),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await publish(page, { mode: 'manual', throttle: 0.4, reading: hover })
  await button(page, 'Surface mark').tap()
  await lat.fill('12.5')
  const set = (await button(page, 'Set mark').boundingBox())!
  await page.waitForTimeout(120)
  await publish(page, { throttle: 0, reading: fall })
  await page.touchscreen.tap(set.x + set.width / 2, set.y + set.height / 2)
  await page.keyboard.press('Enter')
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  await expect(lat).toBeHidden()
  expect(await last(page)).toBeUndefined()
  expect(await page.evaluate(() => document.body.dataset.keys)).toBeUndefined()
  await expect(tools).toHaveJSProperty('inert', false)
  await button(page, 'Rate').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'rate' })
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => document.body.dataset.keys)).toBe('Enter')

  // Pausing during the same danger keeps a form the pilot opened again.
  await button(page, 'Surface mark').tap()
  await lat.fill('12.5')
  for (const paused of [true, false])
    await page.evaluate((paused) => window.deck.update(window.display, true, '', paused), paused)
  await expect(lat).toBeVisible()
  await expect(lat).toHaveValue('12.5')

  // Enter on Cut still works as the form closes.
  await page.waitForTimeout(120)
  await publish(page, { throttle: 0.4, reading: hover })
  await button(page, 'Cut thrust').focus()
  await page.waitForTimeout(120)
  await publish(page, { throttle: 0.2, reading: fall })
  await page.keyboard.press('Enter')
  await expect(lat).toBeHidden()
  expect(await last(page)).toEqual({ type: 'cut' })
})

test('pausing, covering, crashing, closing and disposal leave no active steering', async ({
  page,
}) => {
  const deck = page.locator('.landingDeck')
  await publish(page, { canFly: false })
  await expect(deck.getByRole('slider')).toBeHidden()
  await page.keyboard.press('ArrowUp')
  await publish(page, { canFly: true }, false)
  await expect(deck).toBeHidden()
  await page.keyboard.press('ArrowUp')
  await publish(page, { active: false })
  await expect(deck).toBeHidden()
  await publish(page, { active: true, phase: 'crashed', message: 'Hard impact' })
  await expect(deck).toContainText('Hard impact')
  await expect(button(page, 'Cut thrust')).toBeHidden()
  await page.keyboard.press('ArrowUp')
  await button(page, 'Close surface flight').tap()
  await publish(page, { phase: 'free' })
  await page.evaluate(() => window.deck.dispose())
  await page.keyboard.press('ArrowUp')
  await expect(deck).toHaveCount(0)
  expect(await page.evaluate(() => window.commands)).toEqual([{ type: 'close' }])
})

test('an active mission stays beside the flight instruments without replacing warnings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const hint = page.locator('.ldMission')
  await expect(hint).toBeHidden()
  await page.evaluate(() => {
    window.deck.update(
      { ...window.display, mode: 'level' },
      true,
      'Level · Full throttle past 120 km',
    )
  })
  await expect(hint).toHaveText('Mission · Level · Full throttle past 120 km')
  await expect(hint).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => {
    window.deck.update(
      { ...window.display, reading: { ...window.display.reading, hazard: 'Water' } },
      true,
      'Cut thrust · Coast above the air',
    )
  })
  await expect(page.locator('.ldWarn')).toHaveText('Water')
  await expect(hint).toContainText('Cut thrust')
  await button(page, 'Cut thrust').tap()
  expect(await last(page)).toEqual({ type: 'cut' })
  await page.evaluate(() =>
    window.deck.update({ ...window.display, phase: 'offline' }, true, 'Launch'),
  )
  await expect(hint).toBeHidden()
  await expect(page.locator('.ldWarn')).toContainText('offline')
  await publish(page, { phase: 'free' }, true, 'Level · Full throttle past 120 km')
  await expect(hint).toHaveText('Mission · Level · Full throttle past 120 km')
  await expect(hint).toBeInViewport({ ratio: 1 })
  await publish(page, {})
  await expect(hint).toBeHidden()
})

test('recovery keeps the landing cues below mean radius through gear contact', async ({ page }) => {
  const hint = page.locator('.ldMission')
  const climb = 'Climb above the mean surface'
  await publish(page, { mode: 'approach' }, true, climb)
  await expect(hint).toBeHidden()
  await publish(page, { phase: 'contact', settling: true, mode: 'manual' }, true, climb)
  await expect(hint).toBeHidden()
  await publish(page, { phase: 'supported', settling: false }, true, 'Launch → Rate')
  await expect(hint).toContainText('Launch → Rate')
})

test('compact screens keep throttle and touchdown actions reachable with a finger', async ({
  page,
}) => {
  const deck = page.locator('.landingDeck')
  const blocked = () =>
    deck.evaluate((root) =>
      Array.from(root.querySelectorAll('button,input'))
        .filter((node) => node.getClientRects().length)
        .filter((node) => {
          node.scrollIntoView({ block: 'center' })
          const { left, top, width, height } = node.getBoundingClientRect()
          if (width < 44 || height < 44) return true
          return [5, width - 5].some((x) =>
            [5, height - 5].some(
              (y) => !node.contains(document.elementFromPoint(left + x, top + y)),
            ),
          )
        })
        .map((node) => node.className || node.ariaLabel || node.textContent),
    )
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 568],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await publish(page, { mode: 'rate' })
    await button(page, /Settle/).tap()
    await button(page, 'Zero rates').tap()
    expect(await blocked(), 'Rate ' + width).toEqual([])
    await button(page, 'Surface flight controls').tap()
    await expect(page.getByRole('slider')).toBeHidden()
    await expect(deck.locator('.ldMotion')).toBeVisible()
    await button(page, 'Surface flight controls').tap()
    await button(page, 'Level').tap()
    await publish(page, { mode: 'level' })
    await expect(page.getByRole('slider', { name: 'Throttle' })).toBeVisible()
    await button(page, 'Set hover throttle').tap()
    await button(page, 'Increase throttle').tap()
    await button(page, 'Cut thrust').tap()
    expect(await blocked(), 'Level ' + width).toEqual([])
    await button(page, 'Surface mark').tap()
    expect(await blocked(), 'Mark ' + width).toEqual([])
    await button(page, 'Surface mark').tap()
  }
})

test('a pointer can set thrust from the rail and return straight to flight keys', async ({
  page,
}) => {
  await publish(page, { mode: 'manual' })
  const rail = page.getByRole('slider')
  const box = (await rail.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2)
  const command = await last(page)
  if (command?.type !== 'throttle') throw Error('Throttle did not respond to a pointer')
  expect(command.value).toBeGreaterThan(0.7)
  expect(command.value).toBeLessThan(0.8)
  await page.keyboard.press('ArrowUp')
  expect(await last(page)).toEqual({
    type: 'throttle',
    value: Math.round(command.value * 1000 + 1) / 1000,
  })
  await page.evaluate(() => {
    const dialog = document.createElement('dialog')
    document.body.append(dialog)
    dialog.showModal()
  })
  const previous = await page.evaluate(() => window.commands.length)
  await page.keyboard.press('ArrowDown')
  expect(await page.evaluate(() => window.commands.length)).toBe(previous)
})

test('the instrument samples at 10 Hz and surfaces mode changes and hazards immediately', async ({
  page,
}) => {
  const stats = await page.evaluate(() => {
    const clock = performance.now
    let now = clock.call(performance) + 1000
    performance.now = () => now
    const { deck, display } = window
    const count = () => deck.stats().samples
    try {
      deck.update(display, true)
      const start = count()
      now += 99
      deck.update(display, true)
      const waiting = count()
      now++
      deck.update(display, true)
      const sampled = count()
      Object.assign(display.reading, {
        hazard: 'Ocean · Move to land',
        name: '<input>',
        tilt: 8,
        east: 1,
      })
      deck.update(display, true)
      const hazard = count()
      deck.update({ ...display, mode: 'level' }, true)
      return [waiting - start, sampled - start, hazard - start, count() - start]
    } finally {
      performance.now = clock
    }
  })
  expect(stats).toEqual([0, 1, 2, 3])
  await expect(page.locator('.ldBody')).toHaveText('<input>')
  await expect(page.locator('.ldWarn')).toHaveText('Ocean · Move to land')
  await expect(page.locator('.ldMotion')).toContainText('Drift E')
  await publish(page, { phase: 'contact', fuel: 0, throttle: 0 })
  await expect(page.locator('.ldWarn')).toHaveText('Ocean · Move to land · Fuel exhausted')
  await publish(page, { phase: 'fault', message: 'Gear unavailable' })
  await expect(page.locator('.ldWarn')).toHaveText('Gear unavailable')
  await expect(page.getByRole('slider')).toBeHidden()
})

test('paused local coasts require guidance and room to brake', async ({ page }) => {
  await page.clock.install()
  const forecast = page.locator('.ldForecast')
  const show = surfaceSample(page)
  for (const [mode, gap, vertical, tilt] of [
    ['approach', 1618, -97, 0],
    ['ascent', 34000, 110, 90],
    ['rate', 4500, -3, 0],
  ] as const) {
    await show(vertical, null, { mode, gap, tilt, fuel: 18000 })
    await expect(page.locator('.ldPower')).toHaveText('0.0%')
    await expect(forecast).toHaveText('Impact risk without thrust')
    await expect(forecast).not.toHaveClass(/ldCaution/)
    await show(vertical, null, { mode, gap, tilt, fuel: 0 })
    await expect(forecast).toHaveText('Impact risk · Thrust off')
    await expect(forecast).toHaveClass(/ldCaution/)
  }
  await show(-97, null, { mode: 'approach' })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-25, null, { mode: 'approach', message: 'Impact risk · little room to brake' })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-3, null, { mode: 'rate', message: 'Low fuel · under 15 s of hover', fuel: 1 })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-3, null, { mode: 'rate', tilt: 60 })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-3, null, { mode: 'rate', dryMass: 150000 })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-97, null, { mode: 'rate', gap: 1600, fuel: 100 })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-3, null, { mode: 'rate', gap: 25 })
  await expect(forecast).toHaveClass(/ldCaution/)
  for (const mode of ['manual', 'level'] as const) {
    await show(-3, null, { mode })
    await expect(forecast).toHaveText('Impact risk · Thrust off')
    await expect(forecast).toHaveClass(/ldCaution/)
  }
})

test('paused Settle and liftoff need no turn at a clear site with the gear down', async ({
  page,
}) => {
  await page.clock.install()
  const show = surfaceSample(page)
  const forecast = page.locator('.ldForecast')
  const settle = {
    mode: 'rate',
    phase: 'contact',
    rate: -0.5,
    throttle: 0.16,
    gap: 0.2,
    fuel: 17600,
  } as const
  for (const gap of [1.5, 1, 0.2]) {
    await show(-0.5, null, { ...settle, gap })
    await expect(forecast).toHaveText('Impact risk without thrust')
    await expect(forecast).not.toHaveClass(/ldCaution/)
  }
  await show(0.08, null, {
    ...settle,
    body: mercury,
    phase: 'lifting',
    gap: -0.01,
    rate: 3,
    throttle: 0.79,
  })
  await expect(forecast).toHaveText('Impact risk without thrust')
  await expect(forecast).not.toHaveClass(/ldCaution/)
  for (const change of [{ tilt: 6 }, { east: 0.6 }, { rate: -2 }, { fuel: 1 }, { throttle: 0 }]) {
    await show(-0.5, null, { ...settle, ...change })
    await expect(forecast).toHaveClass(/ldCaution/)
  }
  await show(-2, null, settle)
  await expect(forecast).toHaveText('Impact risk · Check thrust')
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(-0.5, null, { ...settle, message: 'Impact risk · little room to brake' })
  await expect(forecast).toHaveClass(/ldCaution/)
})

test('live fuel advice offers Approach while there is time and fuel to use it', async ({
  page,
}) => {
  await page.clock.install()
  await page.setViewportSize({ width: 320, height: 480 })
  const show = surfaceSample(page, false)
  const warning = page.locator('.ldWarn')
  const low = { gap: 3500, fuel: 100, throttle: 0.041, rate: 0 }
  for (const mode of ['approach', 'rate', 'level', 'manual'] as const) {
    const sample = { ...low, mode, throttle: mode === 'approach' ? 0 : low.throttle }
    await show(0, null, sample)
    await expect(warning).toHaveText('Low fuel · Impact risk')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await show(0, null, { ...sample, fuel: 300 })
    await expect(warning).toBeEmpty()
  }
  await show(-97, null, { ...low, gap: 1600, mode: 'level', throttle: 1 })
  await expect(warning).toHaveText('Low fuel · Impact risk')
  await show(0, null, { ...low, mode: 'rate', rate: -10, fuel: 300 })
  await expect(warning).toHaveText('Low fuel · Try Auto → Approach')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: test.info().outputPath('fuel-approach.png') })
  const auto = page.locator('.ldAuto')
  await reachable(auto)
  await tap(auto)
  const approach = button(page, 'Approach')
  await reachable(approach)
  await tap(approach)
  expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
  await show(0, null, { ...low, mode: 'rate', rate: -10, fuel: 300, tilt: 12 })
  await expect(warning).toHaveText('Low fuel · Impact risk')
  for (const mode of ['rate', 'level', 'manual'] as const) {
    await show(3, null, { ...low, mode, rate: 3 })
    await expect(warning).toHaveText('Low fuel · Impact risk')
    await show(3, null, { ...low, mode, rate: 3, fuel: 300 })
    await expect(warning).toBeEmpty()
  }
  await show(0, null, { ...low, mode: 'ascent' })
  await expect(warning).toBeEmpty()
  await show(0, 'descend', low)
  await expect(warning).toBeEmpty()
})

test('the last fuel warning keeps the landing step and both taps in reach', async ({ page }) => {
  await page.clock.install()
  const show = surfaceSample(page, false)
  const warning = page.locator('.ldWarn')
  const hover = { gap: 8, throttle: 0.041, fuel: 44, mode: 'approach' } as const
  const low = { ...hover, fuel: 37 }
  const rate = button(page, 'Rate')
  const settle = button(page, /Settle/)
  for (const [width, height] of [
    [320, 480],
    [375, 553],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await show(0, null, { ...hover, message: 'Hover · take control to land' })
    await expect(warning).toHaveText('Low fuel · Rate → Settle −0.5')
    await show(0, null, low)
    await expect(warning).toHaveText('Low fuel · Rate → Settle −0.5')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await reachable(rate)
    await page.screenshot({ path: test.info().outputPath('reserve-' + width + '.png') })
    await tap(rate)
    expect(await last(page)).toEqual({ type: 'mode', mode: 'rate' })
    await show(0, null, { ...low, mode: 'rate', rate: 0 })
    await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await reachable(settle)
    await reachable(button(page, 'Cut thrust'))
    await page.screenshot({ path: test.info().outputPath('settle-' + width + '.png') })
    await tap(settle)
    expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    await show(-0.5, null, { ...low, mode: 'rate', rate: -0.5 })
    await expect(warning).toHaveText('Low fuel · Settle −0.5 active')
    await show(-0.5, null, { ...low, mode: 'rate', rate: -0.5, fuel: 20 })
    await expect(warning).toHaveText('Low fuel · Impact risk')
  }
  const late = { ...hover, fuel: 29, message: 'Low fuel · under 15 s of hover' }
  // The pilot's generic warning must not send a ship to an unaffordable finish.
  await show(0, null, late)
  await expect(warning).toHaveText('Low fuel · Impact risk')
  await show(0, null, { ...late, gap: 6, mode: 'rate', rate: 0 })
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
  await tap(page.locator('.ldAuto'))
  await show(0, null, { ...late, gap: 6, mode: 'rate', rate: 0 })
  await expect(warning).toHaveText('Low fuel · Close Auto')
  await page.setViewportSize({ width: 320, height: 480 })
  // This isolated panel receives one frame per show(). Wait for the
  // short layout before sending its next flight reading after a resize.
  await expect(page.locator('.ldAuto span:last-child')).toBeVisible()
  await show(0, null, { ...late, gap: 6, mode: 'rate', rate: 0 })
  await expect(warning).toHaveText('Low fuel · Back to Modes')
  await expect(page.locator('.ldAuto')).toContainText('Modes')
  await show(0, null, { ...late, phase: 'supported' })
  await expect(warning).toBeEmpty()
})

test('low fuel keeps a safe way to stop sideways movement and land with the gear down', async ({
  page,
}) => {
  await page.clock.install()
  await page.setViewportSize({ width: 320, height: 480 })
  const show = surfaceSample(page, false)
  const warning = page.locator('.ldWarn')
  const hover = { mode: 'rate', rate: 0, throttle: 0.041, fuel: 56, gap: 8 } as const
  const moving = { ...hover, eastTarget: 1, east: 0.67, tilt: 7.15 }
  await show(0, null, moving)
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
  await reachable(button(page, /Settle/))
  await tap(button(page, /Settle/))
  expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await show(-0.2, null, { ...moving, eastTarget: 0, rate: -0.5 })
  await expect(warning).toHaveText('Low fuel · Settle −0.5 active')
  await button(page, 'Surface mark').tap()
  await show(0, null, { ...moving, fuel: 31 })
  await expect(warning).toHaveText('Impact risk · Try Settle −0.5')
  await expect(page.getByLabel('Latitude °N')).toBeHidden()
  await page.clock.fastForward(600)
  await expect(page.locator('.ldHelp')).toContainText('Settle slows drift as you descend')
  await reachable(button(page, /Settle/))
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: test.info().outputPath('last-traverse.png') })
  await show(0, null, { ...moving, fuel: 20 })
  await expect(warning).toHaveText('Low fuel · Impact risk')

  for (const change of [{ eastTarget: 3 }, { east: 2.4 }, { tilt: 11 }]) {
    await show(0, null, { ...moving, ...change })
    await expect(warning).toHaveText('Low fuel · Zero rates to stop')
  }
  const near = { ...hover, phase: 'contact', gap: 3, fuel: 38 } as const
  await show(0, null, { ...near, eastTarget: 1, east: 0.6 })
  await expect(warning).toHaveText('Low fuel · Zero rates to stop')
  const zero = button(page, 'Zero rates')
  await zero.scrollIntoViewIfNeeded()
  await reachable(zero)
  const before = (await zero.boundingBox())!
  await tap(zero)
  expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
  await show(0, null, near)
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await reachable(button(page, /Settle/))
  await page.touchscreen.tap(before.x + before.width / 2, before.y + before.height / 2)
  expect(await page.evaluate(() => window.commands)).toHaveLength(2)
  await page.screenshot({ path: test.info().outputPath('gear-hover.png') })
  await show(0, null, { ...near, east: 2.4, tilt: 5.14 })
  await expect(warning).toHaveText('Low fuel · Stopping drift')
  await show(0, null, { ...near, east: 1.45, tilt: 5.14 })
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
  await show(-0.5, null, { ...near, gap: 1.3, east: 0.94, tilt: 5.14, rate: -0.5, fuel: 20 })
  await expect(warning).toHaveText('Low fuel · Settle −0.5 active')
})

test('low fuel keeps the instructions to leave a rough site', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 320, height: 480 })
  const show = surfaceSample(page, false)
  const warning = page.locator('.ldWarn')
  await page.evaluate(() => {
    window.display = { ...window.display, siteHazard: 'Uneven ground' }
  })
  const hover = { gap: 8, throttle: 0.041, fuel: 44, rate: 0, mode: 'rate' } as const
  await show(0, null, { ...hover, mode: 'approach' })
  await expect(warning).toHaveText('Low fuel · Rough · Rate to move')
  await show(0, null, hover)
  await expect(warning).toHaveText('Low fuel · Rough · Adjust East or North')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: test.info().outputPath('rough-hover.png') })
  await show(0, null, { ...hover, eastTarget: 0.3, east: 0.3 })
  await expect(warning).toHaveText('Low fuel · Zero rates once clear')
  await show(0, null, { ...hover, eastTarget: 0.3, east: 0.3, fuel: 34 })
  await expect(warning).toHaveText('Low fuel · Move until clear')
  await expect(warning).toBeInViewport({ ratio: 0.99 })

  const low = { ...hover, gap: 4, fuel: 52 }
  await show(0, null, low)
  await expect(warning).toHaveText('Low fuel · Rough · East or North ±1 m/s')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: test.info().outputPath('rough-sidestep.png') })
  const moving = { ...low, eastTarget: 1, east: 0.7 }
  await show(0, null, moving)
  await expect(warning).toHaveText('Low fuel · Zero rates once clear')
  await page.evaluate(() => {
    window.display = { ...window.display, siteHazard: '' }
  })
  await show(0, null, moving)
  await expect(warning).toHaveText('Low fuel · Zero rates to stop')
  const zero = button(page, 'Zero rates')
  await zero.scrollIntoViewIfNeeded()
  await reachable(zero)
  await tap(zero)
  expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
  await show(0, null, { ...low, east: 0.7 })
  await expect(warning).toHaveText('Low fuel · Stopping drift')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: test.info().outputPath('rough-braking.png') })
  await show(0, null, { ...low, fuel: 40, east: 0.02 })
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
  await reachable(button(page, /Settle/))
})

test('low fuel preserves a pending stop only on the same clear patch with time to brake', async ({
  page,
}) => {
  await page.clock.install()
  await page.setViewportSize({ width: 320, height: 480 })
  const show = surfaceSample(page, false)
  const warning = page.locator('.ldWarn')
  const crossing = {
    mode: 'rate',
    rate: 0,
    eastTarget: -1,
    east: -1,
    throttle: 0.095,
    gap: 8,
    body: { id: 'mercury', name: 'Mercury', radius: 2_439_700, mu: 2.20318685514e13 },
  } as const
  const pass = (fuel: number) => show(0, null, { ...crossing, fuel })
  await pass(150)
  await expect(warning).toHaveText('Zero rates to stop drift')
  const zero = button(page, 'Zero rates')
  await zero.scrollIntoViewIfNeeded()
  await pass(141)
  await expect(warning).toHaveText('Low fuel · Zero rates to stop')
  await pass(120)
  await expect(warning).toHaveText('Low fuel · Zero rates to stop')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await reachable(zero)
  await page.screenshot({ path: test.info().outputPath('pending-stop.png') })

  // A new slope ends this opportunity. When the next patch clears,
  // a pilot already low on fuel can descend and brake with one tap.
  await page.evaluate(() => {
    window.display = { ...window.display, siteHazard: 'Slope too steep' }
  })
  await pass(118)
  await expect(warning).toHaveText('Low fuel · Zero rates once clear')
  await page.evaluate(() => {
    window.display = { ...window.display, siteHazard: '' }
  })
  await pass(117)
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')

  await pass(150)
  await expect(warning).toHaveText('Zero rates to stop drift')
  await pass(96)
  await expect(warning).toHaveText('Low fuel · Settle −0.5 now')
})

// Rounded readings from seed 1, going east from an 8 m hover. Io's
// centre clears before its footprint. Dione leans into the move.
for (const [width, height] of [
  [320, 480],
  [375, 667],
] as const) {
  test(`a short climb over rough ground returns to hover at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.clock.install()
    await page.setViewportSize({ width, height })
    const show = surfaceSample(page, false)
    const warning = page.locator('.ldWarn')
    const zero = button(page, 'Zero rates')
    const body = {
      id: 'io',
      name: 'Io',
      radius: 1_821_490,
      mu: 5.959915466e12,
      atmosphere: { top: 100_000 },
    }
    const climb = { mode: 'rate', rate: 1, throttle: 0.046, body, fuel: 100 } as const
    await publish(page, { siteHazard: 'Slope too steep', reading: await hoverReading(page) })
    await show(0, null, { ...climb, gap: 4.5, rate: 0 })
    await expect(warning).toHaveText('Low gap · Set Vertical to +1 m/s')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    const more = button(page, 'Increase vertical velocity')
    await more.scrollIntoViewIfNeeded()
    await reachable(more)
    // During a real climb the panel refreshes between taps. The requested
    // speed can turn positive before the ship stops sinking.
    for (let i = 1; i <= 10; i++) {
      await tap(more)
      const rate = i / 10
      await show(rate - 0.2, null, { ...climb, gap: 4.5 + rate, rate })
      if (i < 8) {
        await expect(warning).toHaveText('Low gap · Set Vertical to +1 m/s')
        await expect(warning).toBeInViewport({ ratio: 0.99 })
      }
    }
    expect(await last(page)).toEqual({ type: 'rate', vertical: 1, east: 0, north: 0 })
    await show(0.8, null, { ...climb, gap: 5.1 })
    await expect(warning).toHaveText('Rough · Zero rates at 7 m')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await zero.scrollIntoViewIfNeeded()
    await show(1, null, { ...climb, gap: 7.1 })
    await expect(warning).toHaveText('Rough · Zero rates to hover')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await reachable(zero)
    await page.screenshot({ path: test.info().outputPath('climb.png') })
    // The same spot can turn into the minus key when the row changes.
    const { x, y, height: h } = (await zero.boundingBox())!
    const stop = () => page.touchscreen.tap(x + 12, y + h / 2)
    await stop()
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
    await show(0, null, { ...climb, gap: 8.2, rate: 0 })
    await stop()
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
    await expect(warning).toContainText('Adjust East or North')
    await reachable(button(page, /^East/))
    await reachable(button(page, /^North/))
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: test.info().outputPath('move-again.png') })
    await page.clock.fastForward(600)
    await tap(button(page, /^East/))
    await tap(button(page, 'Increase east velocity'))
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0.1, north: 0 })

    // Stop earlier on a short reserve. Even before the 15 s pilot
    // warning the slow descent can cost more fuel than remains.
    await show(1, null, { ...climb, gap: 5.1, fuel: 46 })
    await expect(warning).toHaveText('Low fuel · Zero rates to hover')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await show(1, null, { ...climb, gap: 7.1, fuel: 34.16 })
    await expect(warning).toHaveText('Low fuel · Slope too steep')
    await show(1, null, { ...climb, gap: 7.1, rate: 3 })
    await expect(warning).not.toContainText('Zero rates')
  })

  for (const [body, hazard, crossing] of [
    [
      { id: 'io', name: 'Io', radius: 1_821_490, mu: 5.959915466e12 },
      'Slope too steep',
      { gap: 7.83, fuel: 44.29, throttle: 0.0451, east: 1, tilt: 0.54, slope: 4.99 },
    ],
    [
      { id: 'dione', name: 'Dione', radius: 561_400, mu: 7.311607172e10 },
      'Uneven ground',
      { gap: 8.03, fuel: 8.03, throttle: 0.0065, east: 0.62, tilt: 26.52, slope: 0.52 },
    ],
  ] as const) {
    test(`low fuel on ${body.name} keeps the 1 m/s crossing at ${width} × ${height}`, async ({
      page,
    }) => {
      await page.clock.install()
      await page.setViewportSize({ width, height })
      const show = surfaceSample(page, false)
      const warning = page.locator('.ldWarn')
      const site = page.locator('.ldSite')
      const zero = button(page, 'Zero rates')
      const settle = button(page, /Settle/)
      async function cue(text: string) {
        await expect(warning).toHaveText('Low fuel · ' + text)
        await expect(warning).toBeInViewport({ ratio: 0.99 })
        await expect(page.locator('.ldPilot')).toBeEmpty()
      }
      const rate = { mode: 'rate', rate: 0, body, ...crossing } as const
      const moving = { ...rate, eastTarget: 1 }
      await publish(page, {
        siteHazard: hazard,
        reading: { ...(await hoverReading(page)), slope: crossing.slope },
      })
      await show(0, null, { ...rate, tilt: 0, east: 0 })
      await cue('Rough · Adjust East or North')
      const east = button(page, /^East/)
      await east.scrollIntoViewIfNeeded()
      await reachable(east)
      await tap(east)
      const more = button(page, 'Increase east velocity')
      await reachable(more)
      for (let i = 0; i < 10; i++) await tap(more)
      expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 1, north: 0 })
      await show(0, null, moving)
      await zero.scrollIntoViewIfNeeded()
      await reachable(zero)
      await expect(site).toHaveText('Check site')
      await page.screenshot({ path: test.info().outputPath(body.id + '-crossing.png') })
      await cue('Zero rates once clear')

      if (body.id === 'io') {
        // A steep site still offers a move just above the 5 m climb warning.
        await show(0, null, { ...moving, gap: 5.1 })
        await cue('Zero rates once clear')
        await show(0, null, { ...moving, gap: 5 })
        await cue('Zero rates to stop')
      } else {
        // Check the same powered lean against a steep footprint too.
        await page.evaluate(() => {
          window.display = { ...window.display, siteHazard: 'Slope too steep' }
        })
        await show(0, null, moving)
        await cue('Zero rates once clear')
        await show(0, null, { ...moving, tilt: 27 })
        await cue('Zero rates to stop')
      }
      await show(0, null, { ...moving, gap: 8, throttle: 0 })
      await cue('Zero rates to stop')
      await show(0, null, { ...moving, gap: 8 })
      await cue('Zero rates once clear')
      await page.evaluate(() => {
        window.display = { ...window.display, siteHazard: '' }
      })
      if (body.id === 'dione') {
        // The site clears while still leaning. Stop and let Rate turn back.
        await show(0, null, { ...moving, east: 0.89, tilt: 17.7, fuel: 6.71 })
        await cue('Zero rates to stop')
        await reachable(zero)
        await tap(zero)
        expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
        await show(0, null, { ...rate, east: 0.95, tilt: 10.94, fuel: 6.26 })
        await cue('Stopping drift')
      } else {
        // With little fuel and a level ship, Settle brakes as it descends.
        await show(0, null, { ...moving, gap: 7.82, fuel: 44.06 })
        await settle.scrollIntoViewIfNeeded()
        await cue('Settle −0.5 now')
        await reachable(settle)
        await tap(settle)
        expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
      }
      await expect(site).toHaveText('✓ Clear site')
    })
  }
}

// Rounded kg from the Io approach in roughRecovery.test.ts. The first two
// starts have 57 s and 53.6 s of hover at 8 m. The third stays above reserve.
const lowFuel = 'Low fuel · '
for (const [start, prefix, late, fuel] of [
  [
    127.9,
    '',
    lowFuel,
    { descent: 85.16, braking: 77.89, hover: 71.75, moving: 64.45, clear: 38.5 },
  ],
  [
    120.2,
    lowFuel,
    lowFuel,
    { descent: 77.51, braking: 70.24, hover: 64.12, moving: 56.83, clear: 30.91 },
  ],
  [200, '', '', { descent: 156.8, braking: 149.43, hover: 143.23, moving: 135.86, clear: 109.61 }],
] as const) {
  test(`Io keeps the sidestep on a short phone after a late stop starting with ${start} kg`, async ({
    page,
  }) => {
    await page.clock.install()
    await page.setViewportSize({ width: 320, height: 480 })
    const show = surfaceSample(page, false)
    const rate = {
      body: { id: 'io', name: 'Io', radius: 1_821_490, mu: 5.959915466e12 },
      mode: 'rate',
      rate: 0,
      throttle: 0.0457,
      east: 0.01,
    } as const
    const warning = page.locator('.ldWarn')
    const zero = button(page, 'Zero rates')
    const north = button(page, /^North/)
    async function cue(text: string, control: Locator, shot: string) {
      await control.scrollIntoViewIfNeeded()
      await reachable(control)
      await expect(warning).toHaveText(text)
      await expect(warning).toBeInViewport({ ratio: 0.99 })
      await expect(page.locator('.ldPilot')).toBeEmpty()
      let bottom = 0
      for (const row of [page.locator('.ldMotion'), warning, page.locator('.ldFuel'), control]) {
        const { y, height } = (await row.boundingBox())!
        expect(Math.round(y), String(row)).toBeGreaterThanOrEqual(Math.round(bottom))
        bottom = y + height
      }
      await page.screenshot({ path: test.info().outputPath(shot + '.png') })
    }

    await page.evaluate(() => {
      window.display = { ...window.display, siteHazard: 'Uneven ground' }
    })
    await show(-0.498, null, { ...rate, rate: -0.5, gap: 4.96, fuel: fuel.descent })
    await cue(prefix + 'Rough · Zero rates', zero, 'stop')
    await tap(zero)
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
    // Sample the first reading after a late tap at 3.42 m, then the powered hover.
    await show(-0.428, null, { ...rate, throttle: 0.062, gap: 3.37, fuel: fuel.braking })
    await expect(warning).toHaveText(prefix + 'Rough · East or North ±1 m/s')

    await show(-0.008, null, { ...rate, gap: 3.1, fuel: fuel.hover })
    await cue(late + 'Rough · East or North ±1 m/s', north, 'sidestep')
    await reachable(button(page, /^East/))
    await tap(north)
    const more = button(page, 'Increase north velocity')
    await reachable(more)
    for (let i = 0; i < 10; i++) await tap(more)
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 1 })
    await expect(north).toContainText('+1.0 m/s')
    const traverse = { ...rate, northTarget: 1 }
    await show(0, null, { ...traverse, gap: 3.12, fuel: fuel.moving, north: 0.47, tilt: 8.07 })
    await cue(late + 'Zero rates once clear', zero, 'moving')
    await page.evaluate(() => {
      window.display = { ...window.display, siteHazard: '' }
    })
    await show(0, null, { ...traverse, gap: 3.53, fuel: fuel.clear, north: 1 })
    await cue(late + 'Zero rates to stop', zero, 'clear')
    await tap(zero)
    expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
  })
}

test('low fuel never sends the pilot to Settle on rough or fast approaches', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 320, height: 480 })
  const show = surfaceSample(page, false)
  const warning = page.locator('.ldWarn')
  const low = { gap: 8, throttle: 0.041, fuel: 22, mode: 'approach' } as const
  await show(-3, null, { ...low, gap: 39, mode: 'rate', rate: -3 })
  await expect(warning).toHaveText('Low fuel · Impact risk')
  await show(-3, null, { ...low, mode: 'manual' })
  await expect(warning).toContainText('Rate to brake')
  await show(0.04, null, { ...low, mode: 'level', gap: 15, fuel: 80 })
  await expect(warning).toHaveText('Low fuel · Rate → Settle −0.5')
  await show(0, null, { ...low, east: 1 })
  await expect(warning).toHaveText('Low fuel · Impact risk')
  await page.evaluate(() => {
    window.display = { ...window.display, siteHazard: 'Uneven ground' }
  })
  await show(0, null, { ...low, message: 'Low fuel · under 15 s of hover' })
  await expect(warning).toHaveText('Low fuel · Uneven ground')
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await expect(page.locator('.ldSite')).toHaveText('Check site')
  await expect(page.locator('.ldPilot')).toBeEmpty()
})

test('paused Rate budgets the drop from hover and the time holding a descent rate', async ({
  page,
}) => {
  await page.clock.install()
  const show = surfaceSample(page)
  const forecast = page.locator('.ldForecast')
  for (const [body, gap, vertical, rate, fuel] of [
    [moon, 3500, 0, 0, 100],
    [moon, 3500, 0, -10, 100],
    [moon, 3500, 0, -10, 300],
    [moon, 3500, 0, -10, 600],
    [moon, 1600, -97, -10, 175],
    [mercury, 3500, 0, -10, 200],
  ] as const) {
    const sample = { body, gap, rate, fuel, mode: 'rate' } as const
    await show(vertical, null, { ...sample, throttle: 0.13 })
    await expect(forecast).toHaveText('Impact risk · Check thrust')
    await expect(forecast).toHaveClass(/ldCaution/)
    await show(vertical, null, { ...sample, fuel: 18000 })
    await expect(forecast).toHaveText('Impact risk without thrust')
    await expect(forecast).not.toHaveClass(/ldCaution/)
  }
  await show(-3, null, { mode: 'rate', gap: 3497, fuel: 100 })
  await expect(forecast).toHaveText('Impact risk · Thrust off')
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(0, null, { mode: 'rate', rate: 0, gap: 3500, fuel: 300, throttle: 0.042 })
  await expect(forecast).toHaveText('Impact risk without thrust')
  await expect(forecast).not.toHaveClass(/ldCaution/)
  await show(3, null, { mode: 'rate', rate: 3, gap: 3500, fuel: 100, throttle: 0.05 })
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(3, null, { mode: 'rate', rate: 3, gap: 3500, fuel: 300, throttle: 0.05 })
  await expect(forecast).not.toHaveClass(/ldCaution/)
})

test('paused Level and Manual distinguish a fuel shortfall from a powered climb', async ({
  page,
}) => {
  await page.clock.install()
  const show = surfaceSample(page)
  const forecast = page.locator('.ldForecast')
  for (const mode of ['level', 'manual'] as const) {
    for (const throttle of [0.13, 1]) {
      const sample = { mode, throttle, gap: 1600, fuel: 100 }
      await show(-97, null, sample)
      await expect(forecast).toHaveText('Impact risk · Check thrust')
      await expect(forecast).toHaveClass(/ldCaution/)
      await show(-97, null, { ...sample, fuel: 300 })
      await expect(forecast).toHaveText('Impact risk without thrust')
      await expect(forecast).not.toHaveClass(/ldCaution/)
      await show(3, null, sample)
      await expect(forecast).toHaveClass(/ldCaution/)
      await show(3, null, { ...sample, fuel: 300 })
      if (throttle === 1) {
        // Three more seconds of full thrust puts the peak beyond Approach's
        // 5 km limit. At 13% the same fuel still covers the return.
        await expect(forecast).toHaveText('Impact risk · Check thrust')
        await expect(forecast).toHaveClass(/ldCaution/)
        await expect(page.locator('.ldWarn')).toHaveText('Low fuel · Cut · Approach on descent')
        await show(3, null, { ...sample, fuel: 900 })
      }
      await expect(forecast).not.toHaveClass(/ldCaution/)
      await expect(page.locator('.ldWarn')).toBeEmpty()
    }
  }
})

test('paused Approach budgets the fall, braking burn and drift before trusting the pilot', async ({
  page,
}) => {
  await page.clock.install()
  const forecast = page.locator('.ldForecast')
  const show = surfaceSample(page)
  for (const [gap, vertical, fuel, east] of [
    [3500, 0, 150, 0],
    [1251, -85.8, 100, 0],
    [1600, -97, 175, 0],
    [3500, 0, 220, 70],
  ] as const) {
    await show(vertical, null, { mode: 'approach', gap, fuel, east })
    await expect(forecast).toHaveText('Impact risk · Thrust off')
    await expect(forecast).toHaveClass(/ldCaution/)
    // From 1,600 m at 97 m/s down, 250 kg covers the stop but leaves
    // too little for the hover, reaction time and 0.5 m/s finish.
    if (gap === 1600) {
      await show(vertical, null, { mode: 'approach', gap, fuel: 250, east })
      await expect(forecast).toHaveText('Impact risk · Thrust off')
      await expect(page.locator('.ldWarn')).toHaveText('Low fuel · Impact risk')
    }
    await show(vertical, null, {
      mode: 'approach',
      gap,
      fuel: east ? 18000 : gap === 1600 ? 275 : 250,
      east,
    })
    await expect(forecast).toHaveText('Impact risk without thrust')
    await expect(forecast).not.toHaveClass(/ldCaution/)
  }
  await show(-86, null, { mode: 'approach', gap: 1128, fuel: 100, throttle: 0.13 })
  await expect(page.locator('.ldPower')).toHaveText('13.0%')
  await expect(forecast).toHaveText('Impact risk · Check thrust')
  await expect(forecast).toHaveClass(/ldCaution/)
})

test('paused Mars ascent coasts above the air while Cut and scheduled burns keep the warning', async ({
  page,
}) => {
  await page.clock.install()
  const forecast = page.locator('.ldForecast')
  const show = surfaceSample(page)
  const body = {
    id: 'mars',
    name: 'Mars',
    radius: 3_389_500,
    mu: 4.283e13,
    atmosphere: { top: 130_000 },
  }
  const coast = { body, gap: 150000, tilt: 90, east: 1800, fuel: 7800 }
  await show(410, null, { ...coast, mode: 'ascent' })
  await expect(forecast).toHaveText('Impact risk without thrust')
  await expect(forecast).not.toHaveClass(/ldCaution/)
  await show(410, null, { ...coast, mode: 'ascent', gap: 129990 })
  await expect(forecast).toHaveText('In atmosphere · Check altitude')
  await expect(forecast).toHaveClass(/ldCaution/)
  await show(410, null, { ...coast, mode: 'ascent', fuel: 100 })
  await expect(forecast).toHaveText('Impact risk · Thrust off')
  for (const program of [null, 'circularize'] as const) {
    await show(410, program, coast)
    await expect(forecast).toHaveText('Impact risk · Thrust off')
    await expect(forecast).toHaveClass(/ldCaution/)
  }
})
