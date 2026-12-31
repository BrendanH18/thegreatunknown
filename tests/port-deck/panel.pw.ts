import { expect, test, type Page } from '@playwright/test'
import type { PortCommand, PortDisplay, PortPanel } from '../../src/core/contracts'
import { dockReading } from '../../src/core/ports'
import type * as Panel from '../../src/ui/portPanel'
import { bundle } from '../fixtures/bundle'

declare global {
  interface Window {
    Deck: typeof Panel
    portConsole: PortPanel
    telemetry: PortDisplay
    actions: PortCommand[]
  }
}

let script: string
test.beforeAll(async () => {
  script = await bundle('src/ui/portPanel.ts', 'Deck')
})
const start = {
  ...dockReading(),
  range: 160,
  gap: 151.6,
  angle: 179.9,
  warning: 'Aim within 5° of the port axis',
}
const ready = { ...dockReading(), gap: 0.4, range: 8.8, ready: true, aligned: true }
const aboard = {
  berth: true,
  canPilot: false,
  canSupply: false,
  canService: true,
  canDepart: true,
  calls: [{ bodyId: 'earth', first: 6, last: 9, count: 2 }],
} as const
const neutral = { type: 'move', forward: 0, right: 0, up: 0 }
const longTrip = {
  departure: 124,
  arrival: 124 + 18 * 86400 + 3687.5,
  deltaV: 15362,
  fuel: 500,
  periapsis: 75e6,
  position: { x: 6.07e9, y: 0, z: 0 },
  velocity: { x: 0, y: 0, z: 4568 },
} as const
const highOrbit = { ...longTrip, highOrbit: true } as const
const atStormwatch = (page: Page) =>
  page.evaluate(() => {
    window.telemetry = {
      ...window.telemetry,
      port: { ...window.telemetry.port!, bodyId: 'jupiter', name: 'Stormwatch', world: 'Jupiter' },
    }
  })
const present = (page: Page, patch: Partial<PortDisplay>, visible = true, reportReady = false) =>
  page.evaluate(
    ({ patch, visible, reportReady }) => {
      window.telemetry = { ...window.telemetry, ...patch }
      window.portConsole.update(window.telemetry, visible, reportReady)
    },
    { patch, visible, reportReady },
  )
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const last = (page: Page) => page.evaluate(() => window.actions.at(-1))
const capture = async (page: Page, name: string) => {
  if (process.env.DECK_CAPTURE)
    await page.screenshot({
      path: 'artifacts/expansion/stations/deck/' + test.info().project.name + '-' + name + '.png',
    })
}

test.beforeEach(async ({ page }) => {
  await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:0;background:#030910}canvas{width:100vw;height:100dvh;display:block;outline:none}
    main{position:absolute;inset:0;pointer-events:none}</style>
    <canvas id="space" tabindex="0"></canvas><main></main>`)
  await page.addScriptTag({ content: script })
  await page.evaluate((reading) => {
    const focus = () => document.getElementById('space')!.focus()
    window.telemetry = {
      port: {
        bodyId: 'earth',
        name: 'Meridian',
        world: 'Earth',
        radius: 6.8e6,
        period: 5600,
        mu: 3.986e14,
        sample() {},
      },
      reading,
      mode: 'manual',
      align: false,
      canPilot: true,
      canSupply: false,
      canTransfer: false,
      canService: false,
      canDepart: false,
      berth: false,
      outfit: { finish: 'ivory', payload: 'standard' },
      calls: [],
      pace: 1,
      fuel: 14981,
      quote: null,
      message: '',
    }
    window.actions = []
    window.portConsole = window.Deck.createPortPanel(
      document.querySelector('main')!,
      (c) => {
        window.actions.push(c)
        // The host can present immediately, even during a controller poll.
        window.portConsole.update(window.telemetry, true)
      },
      focus,
    )
    focus()
    window.portConsole.update(window.telemetry, true)
  }, start)
})

test('guided close, actual capture gate, safe retreat and explicit berth', async ({ page }) => {
  const guidance = page.locator('.dpGuidance')
  await capture(page, 'manual')
  await expect(page.getByRole('region', { name: 'Station controls' })).toContainText('Meridian')
  await expect(page.locator('.dpMode')).toHaveText('Manual')
  await expect(guidance).toContainText('You control braking')
  await expect(button(page, 'Capture')).toBeDisabled()
  await expect(button(page, 'Saves')).toBeHidden()
  await expect(button(page, 'Missions')).toBeHidden()
  expect(await last(page)).toBeUndefined()
  await button(page, 'Guided approach').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
  await present(page, {
    mode: 'approach',
    message: 'Approach · closing',
    pace: 8,
    reading: {
      ...start,
      angle: 0.4,
      gap: 14.14,
      range: 22.6,
      closing: 1.65,
      right: 0.86,
      up: -0.6,
      offset: 1.05,
      drift: 0.04,
      across: -0.04,
      warning: 'Brake to 0.30 m/s or less',
    },
  })
  await expect(button(page, 'Guided approach')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.dpMode')).toHaveText('Guided')
  await expect(button(page, 'Align')).toBeDisabled()
  await expect(guidance).toContainText('Guidance brakes for you. Press Capture when ready.')
  await expect(guidance).toContainText('Closing · Target gap 0.4 m')
  await expect(guidance).not.toContainText(/pilot handles braking|Brake to|Brake now/)
  await expect(button(page, 'Capture')).toHaveAccessibleDescription(
    'Capture limit · 0.30 m/s closing speed',
  )
  await expect(button(page, 'Move in')).toBeHidden()
  await capture(page, 'guided')
  await button(page, 'Pace').press('Enter')
  expect(await last(page)).toEqual({ type: 'pace' })
  await present(page, {
    mode: 'manual',
    message: '',
    reading: { ...ready, ready: false, closing: 0.96, warning: 'Brake to 0.30 m/s or less' },
  })
  await expect(page.getByText('Brake now', { exact: false })).toBeVisible()
  await button(page, 'Abort').click()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'retreat' })
  await present(page, { mode: 'retreat', reading: { ...start, closing: -1.7 } })
  await expect(page.getByText('Opening')).toBeVisible()
  await present(page, { reading: ready, mode: 'approach', message: 'Approach · closing' })
  await expect(guidance).toHaveText('Ready to dock. Press Capture.')
  await present(page, { message: 'Ready · choose Capture' })
  await expect(button(page, 'Capture')).toBeEnabled()
  await expect(page.getByRole('status').filter({ hasText: 'Ready' })).toHaveCount(1)
  await capture(page, 'ready')
  await button(page, 'Capture').press('Enter')
  expect(await last(page)).toEqual({ type: 'capture' })
})

test('switching control keeps the current gate and urgent warnings ahead of routine advice', async ({
  page,
}) => {
  const guidance = page.locator('.dpGuidance')
  const fast = { ...start, gap: 2, closing: 1, warning: 'Brake to 0.30 m/s or less' }
  await present(page, { mode: 'approach', message: 'Approach · lining up' })
  await expect(guidance).toContainText('Lining up')
  await button(page, 'Manual').press('Enter')
  expect(await last(page)).toEqual({ type: 'mode', mode: 'manual' })
  await present(page, { mode: 'manual', align: true, message: 'Manual · release to coast' })
  await expect(page.locator('.dpMode')).toHaveText('Manual')
  await expect(button(page, 'Align')).toHaveAttribute('aria-pressed', 'true')
  await expect(guidance).toContainText('You control braking')
  await expect(guidance).not.toContainText('Guidance')
  await present(page, { reading: fast, message: 'Too fast · brake now' })
  await expect(guidance).toContainText('Too fast · brake now')
  await expect(guidance).toContainText('0.30 m/s')
  await button(page, 'Guided approach').tap()
  await present(page, {
    mode: 'approach',
    message: 'Too fast · braking',
    reading: { ...fast, gap: 0.7 },
  })
  await expect(guidance).toContainText('Too fast · braking')
  await expect(guidance).toContainText('0.30 m/s')
  await expect(guidance).not.toContainText('Brake to')
  await present(page, { message: fast.warning })
  await expect(guidance).toHaveText('Capture limit · 0.30 m/s closing speed')
  await present(page, { message: 'Ready · choose Capture' })
  await expect(button(page, 'Capture')).toBeDisabled()
  await expect(guidance).not.toContainText(/Ready ·|Ready to dock/)
  await present(page, { fuel: 0, message: 'Out of propellant' })
  await expect(guidance).toHaveText('Out of propellant · Jets unavailable.')
  await present(page, {
    mode: 'manual',
    fuel: 100,
    rebounds: 1,
    message: 'Safety fender · clear the port and approach again',
  })
  await expect(guidance).toContainText('Safety fender')
  await present(page, { message: 'Safety fender · choose Move clear again' })
  await expect(guidance.locator('.dpAdvice')).toHaveText('Safety fender · choose Move clear again')
  await expect(guidance.locator('.dpLimit')).toHaveText('Capture limit · 0.30 m/s closing speed')
  await expect(button(page, 'Move clear')).toBeEnabled()
  await present(page, { message: fast.warning })
  await expect(guidance).toHaveText(fast.warning)
  await present(page, { reading: ready, message: 'Visit log full' })
  await expect(guidance).toHaveText('Visit log full')
  await present(page, { mode: 'brake', message: 'Port speed matched' })
  await expect(guidance).toHaveText('Ready to dock. Press Capture.')
})

test('Move clear releases held jets and gives the departure pilot priority over capture cues', async ({
  page,
}) => {
  const clear = button(page, 'Move clear')
  await expect(clear).toHaveAccessibleDescription(/fuel.*125\s*m sideways.*brake/)
  await page.keyboard.down('d')
  await button(page, 'Brake').focus()
  await page.keyboard.press('Tab')
  await expect(clear).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.up('d')
  expect(await page.evaluate(() => window.actions)).toEqual([
    { ...neutral, right: 1 },
    neutral,
    { type: 'mode', mode: 'clear' },
  ])
  await present(page, { mode: 'clear', reading: ready, message: 'Moving clear of the arrays' })
  await expect(clear).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Move in')).toBeHidden()
  await expect(page.getByText(/Ready ·|Within capture limits/)).toHaveCount(0)
  await expect(button(page, 'Capture')).toBeEnabled()
  await present(page, { reading: start, fuel: 0, message: 'Out of propellant' })
  await expect(page.getByRole('status').filter({ hasText: 'Out of propellant' })).toHaveCount(1)
  await expect(button(page, 'Capture')).toBeDisabled()
  await button(page, 'Abort').click()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'retreat' })
  await present(page, { mode: 'retreat', message: 'Backing away', fuel: 50 })
  await expect(clear).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('Backing away')).toBeVisible()
})

test('after release the pilot can move clear, change pace and explicitly return to flight', async ({
  page,
}) => {
  const clear = button(page, 'Move clear')
  const complete = 'Clear of arrays · speed matched'
  const status = page.getByRole('status')
  const outbound = { ...dockReading(), gap: 10, warning: 'Reduce drift to 0.16 m/s' }
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    if (width !== 1280)
      await page
        .locator('.portPanel')
        .evaluate((el: HTMLElement) => el.style.setProperty('--base', '34px'))
    await present(page, { ...aboard, mode: 'manual', message: 'Berth secured' })
    await expect(clear).toBeHidden()
    await button(page, 'Depart').tap()
    expect(await last(page)).toEqual({ type: 'depart' })
    await present(page, {
      berth: false,
      canPilot: true,
      reading: { ...ready, ready: false, closing: -0.55, warning: 'Moving away · match speed' },
      message: 'Released · 0.55 m/s out. Move clear before a retrograde burn.',
      pace: 1,
    })
    await expect(status.filter({ hasText: 'Released' })).toHaveText(
      'Released · 0.55 m/s out. Move clear before a retrograde burn.',
    )
    await expect(page.getByText(/Leaving\?|Moving away · match speed/)).toHaveCount(0)
    await expect(page.locator('.dpHint')).toContainText('clear of the arrays')
    await expect(page.locator('.dpHint')).not.toContainText('centre the diamond')
    await expect(clear).toHaveAttribute('aria-pressed', 'false')
    if (width !== 568) await expect(clear).toBeInViewport({ ratio: 0.95 })
    await capture(page, 'release-' + width)
    await clear.tap()
    expect(await last(page)).toEqual({ type: 'mode', mode: 'clear' })
    await present(page, {
      mode: 'clear',
      message: 'Moving clear of the arrays',
      reading: { ...outbound, range: 60.85, offset: 58, right: 58, drift: 1.4, across: 1.4 },
    })
    await expect(status.filter({ hasText: 'Moving clear of the arrays' })).toHaveCount(1)
    await expect(page.getByText(/Capture check|Use Guided approach/)).toHaveCount(0)
    await expect(button(page, 'Abort')).toBeInViewport()
    await button(page, 'Pace').tap()
    expect(await last(page)).toEqual({ type: 'pace' })
    await present(page, { pace: 4 })
    await expect(button(page, 'Pace')).toHaveText('Pace 4×')
    await capture(page, 'clearing-' + width)
    await present(page, {
      message: complete,
      reading: {
        ...outbound,
        range: 126.35,
        offset: 125,
        right: 125,
        warning: 'Centre within 0.65 m',
      },
    })
    await capture(page, 'complete-' + width)
    const feedback = status.filter({ hasText: complete })
    await expect(feedback).toHaveText(complete)
    await expect(button(page, 'Close station').locator('span')).toBeVisible()
    await expect(page.locator('.dpHint')).toHaveText('Close station controls to return to flight.')
    expect(
      await feedback.evaluate((node) => {
        const { x, y, width, height } = node.getBoundingClientRect()
        return [y + 2, y + height - 2].every((py) =>
          node.contains(document.elementFromPoint(x + width / 2, py)),
        )
      }),
    ).toBe(true)
    expect(await last(page)).toEqual({ type: 'pace' })
    await button(page, 'Close station').tap()
    expect(await last(page)).toEqual({ type: 'close' })
  }
})

test('quoted time and fuel, refusal and no confirmation on presentation', async ({ page }) => {
  const far = {
    canPilot: false,
    canTransfer: true,
    reading: { ...start, range: 26344, rangeRate: -1.1, closing: -1.1 },
  }
  await present(page, far)
  await expect(page.locator('.dpState')).toHaveText('Fuel 14,981 kg')
  await expect(page.locator('.dpOrbit')).toHaveText('Range 26.3 km · Closing 1.10 m/s')
  await present(page, { ...far, reading: { ...far.reading, rangeRate: 25.2, warning: '' } })
  await expect(page.locator('.dpOrbit')).toHaveText('Range 26.3 km · Opening 25.2 m/s')
  await present(page, { ...far, reading: { ...far.reading, rangeRate: -0.0003 } })
  await expect(page.locator('.dpOrbit')).toHaveText('Range 26.3 km · Steady')
  await present(page, far)
  await expect(button(page, 'Move clear')).toBeHidden()
  await button(page, 'Quote transfer').click()
  const v = { x: 0, y: 0, z: 0 }
  const quote = {
    departure: 124,
    arrival: 3812,
    deltaV: 265.1,
    fuel: 2049.249,
    periapsis: 6.6e6,
    position: v,
    velocity: v,
  }
  await present(page, { quote, canTransfer: false })
  expect(await last(page)).toEqual({ type: 'quote' })
  await expect(page.getByText('01:01:28')).toBeVisible()
  await expect(page.getByText('2,049.25 kg')).toBeVisible()
  await expect(page.locator('.dpRemaining')).toHaveText('Fuel left12,931.75 kg')
  await expect(button(page, 'Abort')).toBeHidden()
  await expect(button(page, 'Move clear')).toBeHidden()
  await capture(page, 'quote')
  await button(page, 'Cancel transfer').tap()
  expect(await last(page)).toEqual({ type: 'cancel' })
  await present(page, { ...far, quote: null })
  await button(page, 'Quote transfer').tap()
  await present(page, { quote: { ...quote, fuel: 0.002 }, canTransfer: false })
  await expect(page.getByText('<0.01 kg')).toBeVisible()
  await button(page, 'Confirm transfer').click()
  expect(await last(page)).toEqual({ type: 'confirm' })
  await present(page, { quote: null, message: 'Insufficient fuel <button>' })
  await expect(page.getByText('Insufficient fuel <button>')).toBeVisible()
  await expect(button(page, 'Confirm transfer')).toBeHidden()
  await expect(button(page, 'Quote transfer')).toBeDisabled()
})

test('local emergency fuel needs an explicit request and releases held jets', async ({ page }) => {
  const supply = button(page, 'Request 40 kg of emergency fuel')
  await expect(supply).toBeHidden()
  await present(page, { fuel: 0.001, message: 'Manual · release to coast' })
  await expect(page.locator('.dpState')).toHaveText('Fuel <1 kg')
  await expect(supply).toBeHidden()
  await page.keyboard.down('d')
  await present(page, { fuel: 0, canSupply: true, message: 'Out of propellant' })
  await expect(supply).toHaveAccessibleDescription(/Free station supply.*Dock for full service/)
  await expect(button(page, 'Service ship')).toBeHidden()
  await expect(button(page, 'Capture')).toBeDisabled()
  expect(await last(page)).toEqual({ ...neutral, right: 1 })
  await supply.press('Enter')
  await page.keyboard.up('d')
  expect(await page.evaluate(() => window.actions.slice(-2))).toEqual([neutral, { type: 'supply' }])
  await present(page, { fuel: 40, canSupply: false, message: 'Station supplied 40 kg' })
  await expect(supply).toBeHidden()
  await expect(page.locator('.dpState')).toHaveText('Fuel 40 kg')
  await expect(page.locator('.dpAdvice')).toHaveText('Station supplied 40 kg')
  await page.setViewportSize({ width: 390, height: 844 })
  await present(page, { fuel: 0, canSupply: true, mode: 'approach', message: 'Out of propellant' })
  await expect(supply).toBeInViewport({ ratio: 1 })
  await supply.tap()
  expect(await last(page)).toEqual({ type: 'supply' })
  await present(page, aboard)
  await expect(supply).toBeHidden()
  await expect(button(page, 'Service ship')).toBeEnabled()
})

for (const tow of [false, true]) {
  test(
    'a second tap on Quote cannot confirm ' + (tow ? 'a tow' : 'a paid transfer'),
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.clock.install({ time: new Date('2026-12-28T00:00:00Z') })
      await page.clock.pauseAt(new Date('2026-12-28T00:01:00Z'))
      await present(page, { canPilot: false, canTransfer: true, fuel: tow ? 32 : 18_000 })
      const quote = button(page, 'Quote transfer')
      const box = (await quote.boundingBox())!
      const tap = () => page.touchscreen.tap(box.x + 0.65 * box.width, box.y + box.height / 2)
      await tap()
      expect(await last(page)).toEqual({ type: 'quote' })
      await present(page, {
        canTransfer: false,
        quote: tow
          ? { ...longTrip, fuel: 0, tow: { required: 4851, available: 23, supply: 8 } }
          : longTrip,
      })
      const confirm = button(page, tow ? 'Confirm tow' : 'Confirm transfer')
      await page.clock.fastForward(200)
      await tap()
      expect(await last(page)).toEqual({ type: 'quote' })
      await expect(confirm).toBeVisible()
      await page.clock.fastForward(500)
      await confirm.tap()
      expect(await last(page)).toEqual({ type: tow ? 'confirmTow' : 'confirm' })
    },
  )
}

test('station tow discloses jet fuel and requires its own confirmation', async ({ page }) => {
  const far = {
    canPilot: false,
    canTransfer: true,
    fuel: 32,
    reading: { ...start, range: 10350542, rangeRate: -5264 },
    quote: null,
    message: 'Get a transfer quote. Low fuel? Check for a free tow.',
  }
  const v = { x: 0, y: 0, z: 0 }
  const held = {
    quote: {
      departure: 124,
      arrival: 14563.144,
      deltaV: 4826.792,
      fuel: 0,
      tow: { required: 4851.792, available: 23.47, supply: 8 },
      periapsis: 6.6e6,
      position: v,
      velocity: v,
    },
    message: 'Flight held · Ship has 23 of 4,852 m/s',
  }
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [320, 568],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await present(page, far)
    await expect(page.locator('.dpMessage')).toContainText('free tow')
    await expect(page.locator('.dpOrbit')).toHaveText('Range 10,351 km · Closing 5.264 km/s')
    await button(page, 'Quote transfer').tap()
    await present(page, held)
    expect(await last(page)).toEqual({ type: 'quote' })
    await expect(button(page, 'Confirm transfer')).toBeHidden()
    await expect(page.getByText('Station tow', { exact: true })).toBeVisible()
    await expect(page.locator('.dpRoute')).toContainText('160 m')
    await expect(page.locator('.dpCost')).toContainText('Fuel added')
    await expect(page.locator('.dpCost')).toContainText('+8.00 kg')
    await expect(page.locator('.dpRemaining')).toHaveText('Fuel left40 kg')
    await expect(page.locator('.dpCost')).toContainText('04:00:40')
    await expect(page.locator('.dpCost')).toContainText('4.827 km/s')
    expect(
      await page.locator('.dpBody').evaluate((body) => body.scrollWidth <= body.clientWidth),
    ).toBe(true)
    await capture(page, 'tow-' + width)
    for (const name of ['Cancel tow', 'Confirm tow']) {
      const control = button(page, name)
      await expect(control).toBeInViewport({ ratio: 0.99, timeout: 1000 })
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await button(page, 'Cancel tow').tap()
    expect(await last(page)).toEqual({ type: 'cancel' })
    await present(page, far)
    await button(page, 'Quote transfer').click()
    await present(page, held)
    await button(page, 'Confirm tow').tap()
    expect(await last(page)).toEqual({ type: 'confirmTow' })
    await present(page, { ...far, fuel: 100 })
    await present(page, {
      quote: { ...held.quote, tow: { ...held.quote.tow, available: 72.94, supply: 0 } },
    })
    await expect(page.locator('.dpCost')).toContainText('Fuel cost')
    await expect(page.locator('.dpCost')).toContainText('0.00 kg')
  }
})

test('only a full tank at Stormwatch unlocks the tug, without replacing Depart', async ({
  page,
}) => {
  const quote = button(page, 'Quote high orbit')
  await present(page, { ...aboard, fuel: 18000 })
  await expect(quote).toBeHidden()
  await atStormwatch(page)
  await present(page, { berth: false, canPilot: true })
  await expect(quote).toBeHidden()
  await present(page, { ...aboard, fuel: 17999.9 })
  await expect(quote).toBeDisabled()
  await expect(page.locator('.dpState')).toHaveText('Fuel 17,999 kg')
  await expect(quote).toHaveAccessibleDescription(/long transfers.*500\s+kg.*Full tank required/)
  await expect(button(page, 'Depart')).toBeEnabled()
  await button(page, 'Service ship').tap()
  expect(await last(page)).toEqual({ type: 'service' })
  await present(page, { fuel: 18000 })
  await expect(quote).toBeEnabled()
  await present(page, { canDepart: false })
  await expect(quote).toBeDisabled()
  await present(page, { canDepart: true })
  await button(page, 'Depart').tap()
  expect(await last(page)).toEqual({ type: 'depart' })
})

test('a second tap at the edge of Quote high orbit cannot buy a departure', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.clock.install({ time: new Date('2026-12-28T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-28T00:01:00Z'))
  await atStormwatch(page)
  await present(page, { ...aboard, fuel: 18000, message: 'Berth restored at Stormwatch' })
  const quote = button(page, 'Quote high orbit')
  const confirm = button(page, 'Confirm departure')
  await quote.scrollIntoViewIfNeeded()
  const box = (await quote.boundingBox())!
  // WebKit can retarget this same touch to Confirm just below the original button.
  const tap = () => page.touchscreen.tap(box.x + box.width - 5, box.y + box.height - 3)
  await tap()
  expect(await last(page)).toEqual({ type: 'quoteHigh' })
  await present(page, { quote: highOrbit, canDepart: false, canService: false })
  await page.clock.fastForward(200)
  await tap()
  expect(await page.evaluate(() => window.actions)).toEqual([{ type: 'quoteHigh' }])
  await expect(confirm).toBeDisabled()
  await expect(button(page, 'Cancel')).toBeEnabled()
  await present(page, {})
  await page.clock.fastForward(250)
  await expect(confirm).toBeEnabled()
  await confirm.tap()
  expect(await last(page)).toEqual({ type: 'confirmHigh' })
})

test('Stormwatch keeps keyboard focus on Cancel and ignores held Enter', async ({ page }) => {
  await atStormwatch(page)
  await present(page, { ...aboard, fuel: 18000 })
  const quote = button(page, 'Quote high orbit')
  await quote.focus()
  // The host presents the new display synchronously inside the button handler.
  await page.evaluate((quote) => {
    window.telemetry = { ...window.telemetry, quote }
  }, highOrbit)
  await page.keyboard.down('Enter')
  await expect(button(page, 'Cancel')).toBeFocused()
  await expect(button(page, 'Cancel')).toHaveAccessibleDescription(
    /6,000,000 km.*18 d 01:01:28.*500 kg.*17,500 kg.*no station in high orbit/i,
  )
  await page.keyboard.down('Enter')
  await expect(button(page, 'Confirm departure')).toBeEnabled()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Confirm departure')).toBeFocused()
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  expect(await page.evaluate(() => window.actions)).toEqual([{ type: 'quoteHigh' }])
  await page.evaluate(() => {
    window.telemetry = { ...window.telemetry, quote: null }
  })
  await page.keyboard.press('Escape')
  expect(await last(page)).toEqual({ type: 'cancel' })
  await expect(quote).toBeFocused()
  await expect(button(page, 'Depart')).toBeEnabled()
})

test('Stormwatch reviews a paid high orbit separately from transfers and tows', async ({
  page,
}) => {
  await atStormwatch(page)
  const berth = {
    ...aboard,
    calls: [{ bodyId: 'jupiter', first: 6, last: 9, count: 2 }],
    quote: null,
    fuel: 18000,
    message: 'Service complete · full tank, hull and shield',
  } as const
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [320, 568],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await present(page, berth)
    await capture(page, 'stormwatch-' + width)
    await button(page, 'Quote high orbit').tap()
    await present(page, { quote: highOrbit, canDepart: false, canService: false })
    expect(await last(page)).toEqual({ type: 'quoteHigh' })
    await expect(page.getByRole('button')).toHaveText(['Cancel', 'Confirm departure'])
    await expect(page.locator('.dpHeader')).toContainText('Flight held · High orbit')
    await expect(page.locator('.dpTrip')).toHaveText('6,000,000 km above Jupiter')
    await expect(page.locator('.dpRoute')).toHaveText(
      'Two-body tug · Skip the coast, then use Maps → Autopilot → Fly to…',
    )
    await expect(page.locator('.dpMessage')).toHaveText('There is no station in high orbit.')
    await expect(page.locator('.dpCost > div')).toHaveText([
      'Elapsed time18 d 01:01:28',
      'Fuel cost500 kg',
      'Tug Δv15.4 km/s',
      'Fuel left17,500 kg',
    ])
    await capture(page, 'high-orbit-' + width)
    expect(
      await page.locator('.dpBody').evaluate((node) => ({
        x: node.scrollWidth - node.clientWidth,
        y: node.scrollHeight - node.clientHeight,
      })),
      String(width),
    ).toEqual({ x: 0, y: 0 })
    for (const name of ['Cancel', 'Confirm departure']) {
      const control = button(page, name)
      await expect(control).toBeInViewport({ ratio: 0.99 })
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await button(page, 'Cancel').tap()
    expect(await last(page)).toEqual({ type: 'cancel' })
    await present(page, berth)
    await button(page, 'Quote high orbit').tap()
    await present(page, { quote: highOrbit })
    await button(page, 'Confirm departure').tap()
    expect(await last(page)).toEqual({ type: 'confirmHigh' })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await present(page, { berth: false, quote: null, canTransfer: true })
  await expect(button(page, 'Quote high orbit')).toBeHidden()
  await button(page, 'Quote transfer').tap()
  await present(page, { quote: longTrip, canTransfer: false })
  await expect(page.getByRole('button')).toHaveText(['Cancel transfer', 'Confirm transfer'])
  await expect(page.locator('.dpRemaining')).toHaveText('Fuel left17,500 kg')
  await expect(page.locator('.dpOrbit')).toBeVisible()
  await button(page, 'Confirm transfer').tap()
  expect(await last(page)).toEqual({ type: 'confirm' })
})

test('service and one payload preserve the other fitting and respect departure lock', async ({
  page,
}) => {
  await present(page, aboard)
  await expect(button(page, 'Close station')).toBeHidden()
  await expect(button(page, 'Ivory')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Standard')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Service ship').tap()
  expect(await last(page)).toEqual({ type: 'service' })
  await present(page, {
    canService: false,
    canDepart: false,
    message: 'Service complete',
    fuel: 15000,
  })
  await expect(button(page, 'Service ship')).toBeDisabled()
  await expect(button(page, 'Depart')).toBeDisabled()
  await button(page, 'Spectrometer').tap()
  expect(await last(page)).toEqual({
    type: 'fit',
    outfit: { finish: 'ivory', payload: 'spectrometer' },
  })
  await present(page, { outfit: { finish: 'ivory', payload: 'spectrometer' } })
  await button(page, 'Cobalt').press('Enter')
  expect(await last(page)).toEqual({
    type: 'fit',
    outfit: { finish: 'cobalt', payload: 'spectrometer' },
  })
  await expect(page.locator('.dpMessage')).not.toContainText('Refit applied')
  await present(page, {
    outfit: { finish: 'cobalt', payload: 'spectrometer' },
    canDepart: true,
    message: 'Fitted · Cobalt · Spectrometer',
  })
  await expect(page.locator('.dpMessage')).toHaveText('Refit applied · Cobalt · Spectrometer')
  await expect(page.locator('.dpMessage')).not.toContainText(/saved/i)
  await expect(button(page, 'Saves')).toHaveAccessibleDescription(/Check autosave status/)
  await expect(button(page, 'Missions')).toHaveAccessibleDescription('Review')
  await expect(button(page, 'Depart')).toHaveAccessibleDescription(/0.55 m\/s.*Move clear/)
  await page.locator('#space').focus()
  await capture(page, 'berth')
  await button(page, 'Saves').press('Enter')
  expect(await last(page)).toEqual({ type: 'flights' })
  await page.keyboard.press('Tab')
  await expect(button(page, 'Missions')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await last(page)).toEqual({ type: 'missions' })
  await button(page, 'Relay').tap()
  expect(await last(page)).toEqual({ type: 'fit', outfit: { finish: 'cobalt', payload: 'relay' } })
  await button(page, 'Depart').tap()
  expect(await last(page)).toEqual({ type: 'depart' })
})

test('manual input mixes three axes and releases on interruption, mode change and disposal', async ({
  page,
}) => {
  await page.keyboard.down('w')
  await page.keyboard.down('a')
  await page.keyboard.down('e')
  expect(await last(page)).toEqual({ ...neutral, forward: 1, right: -1, up: 1 })
  await page.keyboard.down('s')
  expect(await last(page)).toEqual({ ...neutral, right: -1, up: 1 })
  await page.keyboard.up('w')
  expect(await last(page)).toEqual({ ...neutral, forward: -1, right: -1, up: 1 })
  await present(page, {}, false)
  expect(await last(page)).toEqual(neutral)
  await present(page, {})
  for (const key of ['a', 's', 'e']) await page.keyboard.up(key)
  await page.keyboard.down('q')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('q')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.keyboard.down('d')
  expect(await last(page)).toEqual({ ...neutral, right: 1 })
  await present(page, { mode: 'approach' })
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('d')
  await present(page, aboard)
  const count = await page.evaluate(() => window.actions.length)
  await page.keyboard.press('w')
  expect(await page.evaluate(() => window.actions.length)).toBe(count)
  await present(page, { berth: false, canPilot: true, mode: 'manual' })
  await page.keyboard.down('w')
  await page.evaluate(() => {
    const dialog = document.createElement('dialog')
    dialog.innerHTML = '<input>'
    document.body.append(dialog)
    dialog.showModal()
  })
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('w')
  await page.keyboard.type('wasd')
  await expect(page.getByRole('textbox')).toHaveValue('wasd')
  await page.keyboard.press('Escape')
  await page.keyboard.down('s')
  expect(await last(page)).toEqual({ ...neutral, forward: -1 })
  await page.evaluate(() => window.portConsole.dispose())
  expect(await last(page)).toEqual(neutral)
  await page.keyboard.up('s')
  await expect(page.locator('.portPanel')).toHaveCount(0)
})

test('touch, pointer capture off the button and assistive clicks release the jet', async ({
  page,
  browserName,
}) => {
  const inward = button(page, 'Move in')
  await inward.tap()
  expect(await page.evaluate(() => window.actions)).toEqual([{ ...neutral, forward: 1 }, neutral])
  const box = (await inward.boundingBox())!
  await page.mouse.move(box.x + 8, box.y + 10)
  await page.mouse.down()
  await page.keyboard.down('a')
  expect(await last(page)).toEqual({ ...neutral, forward: 1, right: -1 })
  await page.mouse.move(6, 6)
  await page.mouse.up()
  expect(await last(page)).toEqual({ ...neutral, right: -1 })
  await page.keyboard.up('a')
  await button(page, 'Move down').focus()
  await page.keyboard.down('Space')
  expect(await last(page)).toEqual({ ...neutral, up: -1 })
  await page.keyboard.up('Space')
  expect(await last(page)).toEqual(neutral)
  await button(page, 'Move up').evaluate((node: HTMLButtonElement) => node.click())
  await expect.poll(() => last(page)).toEqual(neutral)
  expect(await page.evaluate(() => window.actions.at(-2))).toEqual({ ...neutral, up: 1 })
  if (browserName === 'chromium') {
    const device = await page.context().newCDPSession(page)
    const other = (await button(page, 'Move right').boundingBox())!
    const touchPoints = [box, other].map(({ x, y }, id) => ({ x: x + 10, y: y + 10, id }))
    await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    expect(await last(page)).toEqual({ ...neutral, forward: 1, right: 1 })
    await device.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    expect(await last(page)).toEqual(neutral)
    await device.detach()
  }
})

test('standard controllers require neutral, navigate actions and release after brake', async ({
  page,
}) => {
  await page.evaluate(() => {
    const pad = {
      id: 'test',
      mapping: 'standard',
      connected: true,
      index: 0,
      axes: [1, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  const poll = (x = 0, y = 0, press = -1) =>
    page.evaluate(
      ({ x, y, press }) => {
        const pad = navigator.getGamepads()[0]!
        Object.assign(pad.axes, [x, y, 0, 0])
        pad.buttons.forEach((b, i) =>
          Object.assign(b, { pressed: i === press, value: Number(i === press) }),
        )
        window.portConsole.update(window.telemetry, true)
      },
      { x, y, press },
    )
  await poll(1, -1, 5)
  expect(await last(page)).toBeUndefined()
  await poll()
  for (const button of [6, 8, 10, 11, 14, 15]) {
    await poll(0, 0, button)
    await poll(1, 0, button)
    expect(await last(page), 'docking with button ' + button).toEqual({ ...neutral, right: 1 })
    await poll()
    expect(await last(page)).toEqual(neutral)
  }
  expect(await page.evaluate(() => window.actions.every((c) => c.type === 'move'))).toBe(true)
  await poll(0, 0, 9)
  expect(await last(page)).toEqual({ type: 'pause' })
  await poll()
  await poll(1, -1, 5)
  expect(await last(page)).toEqual({ ...neutral, forward: 1, up: 1, right: 1 })
  await poll(0.5, 0, 4)
  expect(await last(page)).toMatchObject({ forward: -1, up: 0, right: expect.closeTo(0.35 / 0.85) })
  await poll(0, 0, 1)
  expect(await page.evaluate(() => window.actions.slice(-2))).toEqual([
    neutral,
    { type: 'mode', mode: 'brake' },
  ])
  await poll(0, 0, 1)
  await poll()
  await present(page, aboard)
  await poll(0, 0, 13)
  await expect(button(page, 'Service ship')).toBeFocused()
  await poll()
  await poll(0, 0, 0)
  expect(await last(page)).toEqual({ type: 'service' })
  await poll(0, 0, 0)
  expect(
    await page.evaluate(() => window.actions.filter((c) => c.type === 'service')),
  ).toHaveLength(1)
  await present(page, {}, false)
  await present(page, { berth: false, canPilot: true })
  const count = await page.evaluate(() => window.actions.length)
  await poll(1)
  expect(await page.evaluate(() => window.actions.length)).toBe(count)
  await poll()
  await button(page, 'Brake').focus()
  await poll(0, 0, 13)
  await expect(button(page, 'Move clear')).toBeFocused()
  await poll()
  await poll(0, 0, 0)
  expect(await last(page)).toEqual({ type: 'mode', mode: 'clear' })
  await poll()
  await present(page, { canSupply: true, fuel: 0, message: 'Out of propellant' })
  await button(page, 'Close station').focus()
  await poll(0, 0, 13)
  await expect(button(page, 'Request 40 kg of emergency fuel')).toBeFocused()
  await poll()
  await poll(0, 0, 0)
  expect(await last(page)).toEqual({ type: 'supply' })
})

test('the deck stays in its camera strip with reachable 44 px controls', async ({ page }) => {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [844, 390],
    [320, 568],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const state of ['flight', 'clear', 'dry', 'bay'] as const) {
      await present(
        page,
        state === 'bay'
          ? { ...aboard, message: 'Berth secured' }
          : {
              berth: false,
              canPilot: true,
              canSupply: state === 'dry',
              fuel: state === 'dry' ? 0 : 40,
              mode: state === 'clear' ? 'clear' : 'manual',
              message: state === 'clear' ? 'Moving clear of the arrays' : '',
            },
        true,
        state === 'bay',
      )
      if (state === 'bay')
        await expect(button(page, 'Missions')).toHaveAccessibleDescription('File report')
      const label = state + '-' + width
      if (width !== 1280) await capture(page, label)
      const issues = await page.evaluate(() => {
        const panel = document.querySelector('.portPanel')!
        const body = panel.querySelector('.dpBody')!
        const issues: string[] = []
        const { top, left } = panel.getBoundingClientRect()
        if (
          top < 69 ||
          (innerHeight >= innerWidth
            ? top < innerHeight * 0.6 - 1
            : left < innerWidth - Math.min(340, innerWidth * 0.4) - 1)
        )
          issues.push('Outside camera strip')
        if (body.scrollWidth > body.clientWidth) issues.push('Horizontal scroll')
        const hint = panel.querySelector('.dpAdvice')!
        if (hint.getClientRects().length) {
          const text = document.createRange()
          text.selectNodeContents(hint)
          if (
            text.getBoundingClientRect().bottom >
            panel.querySelector('.dpTools')!.getBoundingClientRect().top
          )
            issues.push('The controls cover flight instructions')
        }
        for (const button of panel.querySelectorAll('button')) {
          if (!button.getClientRects().length) continue
          button.scrollIntoView({ block: 'nearest' })
          const { x, y, width, height } = button.getBoundingClientRect()
          if (button.closest('.dpLeave') && button.scrollWidth > button.clientWidth)
            issues.push('Clipped berth action · ' + button.ariaLabel)
          if (
            width < 44 ||
            height < 44 ||
            !button.contains(document.elementFromPoint(x + width / 2, y + 5)) ||
            !button.contains(document.elementFromPoint(x + width / 2, y + height - 5))
          )
            issues.push(button.ariaLabel || button.textContent || 'button')
        }
        return issues
      })
      expect.soft(issues, label).toEqual([])
    }
  }
})

test('a phone with a home indicator keeps the sight, jets, abort and exit reachable', async ({
  page,
}) => {
  const deck = page.locator('.portPanel')
  await deck.evaluate((element: HTMLElement) => element.style.setProperty('--base', '34px'))
  await expect(deck).toHaveCSS('bottom', '34px')
  for (const [width, height] of [
    [390, 844],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await present(page, {
      canPilot: true,
      berth: false,
      mode: 'manual',
      message: 'Manual · release to coast',
    })
    await button(page, 'Manual').tap()
    await capture(page, 'jets-inset-' + width)
    for (const name of ['Move in', 'Move up', 'Abort']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 0.95 })
      await button(page, name).tap({ trial: true })
    }
    await button(page, 'Move up').tap()
    expect(await page.evaluate(() => window.actions.slice(-2))).toEqual([
      { ...neutral, up: 1 },
      neutral,
    ])
    await expect(page.locator('.dpScope')).toBeInViewport({ ratio: 0.95 })
    if (width === 390) {
      await expect(page.locator('.dpAttitude')).toBeInViewport({ ratio: 0.99 })
      await expect(page.locator('.dpGuidance')).toBeInViewport({ ratio: 0.99 })
    }
    await button(page, 'Abort').tap()
    expect(await last(page)).toEqual({ type: 'mode', mode: 'retreat' })
    await present(page, { ...aboard, message: 'Berth secured' })
    await button(page, 'Relay').tap()
    await expect(button(page, 'Saves')).toBeInViewport({ ratio: 0.95 })
    await button(page, 'Saves').tap()
    expect(await last(page)).toEqual({ type: 'flights' })
    await expect(button(page, 'Missions')).toBeInViewport({ ratio: 0.95 })
    await button(page, 'Missions').tap()
    expect(await last(page)).toEqual({ type: 'missions' })
    await expect(button(page, 'Depart')).toBeInViewport({ ratio: 0.95 })
    await button(page, 'Depart').tap()
    expect(await last(page)).toEqual({ type: 'depart' })
  }
})
