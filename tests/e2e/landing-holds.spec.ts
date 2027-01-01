import { expect, test, type Page } from '@playwright/test'
import { open } from './lowDetail'

const approach = '/play?seed=1&body=moon&lat=15&lon=112'
const ready = { timeout: 60_000 }

// Feed the game's normal input loop. Wait for a real poll on each edge so
// even a slow renderer sees neutral, press and release in separate reads.
async function connectPad(page: Page) {
  await page.locator('#space').focus()
  const sample = await page.evaluateHandle(() => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }))
    const pad = {
      id: 'standard test pad',
      index: 0,
      mapping: 'standard',
      connected: true,
      axes: [0, 0, 0, 0],
      buttons,
    }
    let sampled: (() => void) | undefined
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => {
        sampled?.()
        sampled = undefined
        return [pad]
      },
    })
    return (index: number, pressed: boolean, pitch: number) =>
      new Promise<void>((resolve) => {
        buttons[index] = { pressed, value: Number(pressed) }
        pad.axes[1] = pitch
        sampled = resolve
      })
  })
  const set = (index: number, pressed: boolean, pitch = 0) =>
    sample.evaluate((poll, input) => poll(input.index, input.pressed, input.pitch), {
      index,
      pressed,
      pitch,
    })
  return async (index: number, pitch = 0) => {
    await set(index, false)
    await set(index, true, pitch)
    await set(index, false)
  }
}

test('Z restores Level after steering and keeps trim until direct thrust takes over', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  await open(page, approach)
  const deck = page.locator('.landingDeck:visible')
  const power = deck.locator('.ldPower')
  await expect(power).toHaveText(/1[56]\.\d%/, ready)
  await deck.getByRole('button', { name: 'Level' }).click()
  await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
  const trim = await power.innerText()
  await page.locator('#space').focus()
  await page.keyboard.press('w')
  // Read the notice first. It leaves after four seconds.
  await expect(deck.locator('.ldPilot')).toContainText('Cut')
  await expect(deck.locator('.ldStatus')).toHaveText('Manual')
  await expect(power).toHaveText(trim)
  await page.screenshot({ path: info.outputPath('keyboard-trim.png') })
  // Let the ship keep spinning after release until the pilot sees a tilt.
  await expect(deck.locator('.ldTilt')).toHaveText(/^[1-9]\d*\.\d°$/, ready)
  await page.keyboard.press('z')
  await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
  await expect(power).toHaveText(trim)
  await expect(deck.locator('.ldTilt')).toHaveText(/^0\.[0-2]°$/, ready)
  await expect(deck.locator('.ldMotion b').last()).toHaveText(/^0\.0[0-2]$/, ready)
  await expect(power).toHaveText(trim)
  await page.screenshot({ path: info.outputPath('keyboard-recovery.png') })
  await page.keyboard.down('Space')
  await expect(power).toHaveText('100.0%')
  await page.keyboard.up('Space')
  await expect(power).toHaveText('0.0%')
  await expect(deck.locator('.ldPilot')).toBeHidden()
})

test('a held thrust key cannot set permanent power when switching to Level', async ({ page }) => {
  // Wait for the real fall after the key release. On software rendering
  // it can take most of the default test timeout to reach the warning.
  test.setTimeout(120_000)
  await open(page, approach)
  const deck = page.locator('.landingDeck:visible')
  const power = deck.locator('.ldPower')
  await expect(power).toHaveText(/1[56]\.\d%/, ready)
  await page.locator('#space').focus()
  await page.keyboard.down('Space')
  await expect(power).toHaveText('100.0%')
  await deck.getByRole('button', { name: 'Level' }).click()
  await page.keyboard.up('Space')
  await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
  await expect(power).toHaveText('0.0%')
  await expect(deck.locator('.ldWarn')).toHaveText('Fast descent · Rate to brake', ready)
  await expect(power).toHaveText('0.0%')
})

test('pad holds and keyboard Damp leave a lunar Rate hover powered', async ({ page }, info) => {
  // Each of the five buttons needs three real polls and a fresh fuel reading.
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, approach)
  const deck = page.locator('.landingDeck:visible')
  const power = deck.locator('.ldPower')
  const fuel = deck.locator('.ldFuel')
  await expect(power).toHaveText(/1[56]\.\d%/, ready)
  await page.locator('.controls').click()
  await expect(page.locator('.axes')).toBeVisible()
  const tap = await connectPad(page)
  await page.keyboard.press('z')
  await expect(deck.locator('.ldPilot')).toContainText('Heading holds off')
  // WebKit rounds the deck's fractional line height at the scroll edge.
  await expect(deck.locator('.ldPilot')).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: info.outputPath('rate-controls.png') })
  for (const button of [6, 10, 15, 11, 14]) {
    await tap(button)
    // Wait for fresh telemetry and verify this is still a powered hover.
    await expect(fuel).not.toHaveText(await fuel.innerText(), ready)
    await expect(deck.locator('.ldStatus')).toHaveText('Rate assist')
    await expect(power).toHaveText(/1[56]\.\d%/)
    await expect(deck.locator('.ldMotion b')).toHaveText(['25.0', '0.00', '0.00'])
  }
  // Closing the deck exposes Stop rotation while Rate is still flying.
  await deck.getByRole('button', { name: 'Close surface flight' }).click()
  await expect(page.locator('.mission')).toContainText('Surface assist on', ready)
  await expect(page.locator('.state small:last-child')).toHaveText('rate')
  await expect(page.getByRole('button', { name: 'Heading holds' })).toBeDisabled()
  await page.getByRole('button', { name: 'Select target' }).click()
  await page.getByRole('button', { name: 'No target' }).click()
  await expect(page.locator('.state small:last-child')).toHaveText('rate')
  await page.locator('.controls').click()
  await expect(page.getByRole('button', { name: 'Heading holds' })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('rate-no-target.png') })
  await page.getByRole('button', { name: /Stop rotation/ }).click()
  await expect(page.locator('.mission')).toContainText('Heading holds off')
  await expect(page.locator('.thrust')).toHaveText('16%')
})

test.describe('touch landing controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('Level keeps thrust in a fast Approach and Rate stops the descent', async ({
    page,
  }, info) => {
    test.setTimeout(120_000)
    await open(page, approach)
    const deck = page.locator('.landingDeck:visible')
    const power = deck.locator('.ldPower')
    const gap = deck.locator('.ldMotion b').first()
    const vertical = deck.locator('.ldMotion b').nth(1)
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    await deck.locator('.ldAuto').tap()
    await deck.getByRole('button', { name: 'Approach' }).tap()
    await expect(gap).toHaveText(/^1[3-6]\./, ready)
    await deck.getByRole('button', { name: 'Level', exact: true }).tap()
    await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
    await expect(power).toHaveText(/1[56]\.\d%/)
    const warning = deck.locator('.ldWarn')
    await expect(warning).toHaveText('Fast descent · Rate to brake')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: info.outputPath('approach-braking.png') })
    await deck.getByRole('button', { name: 'Rate', exact: true }).tap()
    await expect(deck.locator('.ldStatus')).toContainText('Rate assist')
    await expect(vertical).toHaveText(/^[−-]?0\.0[0-4]$/, ready)
    await expect(warning).toBeEmpty()
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    expect(Number(await gap.innerText())).toBeGreaterThan(1)
    await page.screenshot({ path: info.outputPath('approach-recovered.png') })
  })

  test('taking over while Approach is still slowing sets hover throttle', async ({
    page,
  }, info) => {
    test.setTimeout(120_000)
    await open(page, approach)
    const deck = page.locator('.landingDeck:visible')
    const power = deck.locator('.ldPower')
    const gap = deck.locator('.ldMotion b').first()
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    await deck.locator('.ldAuto').tap()
    await deck.getByRole('button', { name: 'Approach' }).tap()
    // The final metre takes several seconds. An early takeover should not
    // cut the engine just because the hover confirmation is still pending.
    await expect(gap).toHaveText(/^(9\.[0-5]|8\.[5-9])/, ready)
    await expect(deck.locator('.ldNote')).toContainText('aiming for 8 m')
    await deck.getByRole('button', { name: 'Level', exact: true }).tap()
    await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
    await expect(power).toHaveText(/1[56]\.\d%/)
    await expect(gap).not.toHaveText(await gap.innerText(), ready)
    await expect(power).toHaveText(/1[56]\.\d%/)
    await page.screenshot({ path: info.outputPath('approach-level.png') })
    await deck.getByRole('button', { name: 'Cut thrust' }).tap()
    await expect(power).toHaveText('0.0%')
  })

  test('the left trigger levels a trimmed ship after steering with L3', async ({ page }, info) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 568 })
    await open(page, approach)
    const deck = page.locator('.landingDeck:visible')
    const power = deck.locator('.ldPower')
    const hint = deck.locator('.ldPilot')
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    const trim = await power.innerText()
    const tap = await connectPad(page)
    await tap(10, -0.2)
    await expect(deck.locator('.ldStatus')).toHaveText('Manual')
    await expect(power).toHaveText(trim)
    await expect(hint).toHaveText(/Manual.*Throttle.*Cut/)
    await expect(hint).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: info.outputPath('phone-stick.png') })
    await tap(6)
    await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
    await expect(hint).toContainText('Throttle unchanged')
    await expect(hint).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: info.outputPath('phone-level.png') })
    await expect(power).toHaveText(trim)
    await tap(1, -0.2)
    await expect(deck.locator('.ldStatus')).toHaveText('Manual')
    await expect(power).toHaveText('0.0%')
    await expect(hint).toBeHidden()
  })

  test('Stop rotation selects Level with the landing deck closed', async ({ page }, info) => {
    test.setTimeout(120_000)
    await open(page, approach)
    const deck = page.locator('.landingDeck:visible')
    const power = deck.locator('.ldPower')
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    const trim = await power.innerText()
    await deck.getByRole('button', { name: 'Close surface flight' }).tap()
    await page.locator('.controls').tap()
    await page.getByRole('button', { name: /Pitch ↑/ }).tap()
    await expect(page.locator('.mission')).toContainText('Manual')
    await page.getByRole('button', { name: /Stop rotation/ }).tap()
    await expect(page.locator('.mission')).toContainText('Level on · Throttle unchanged')
    await expect(page.locator('.state small:last-child')).toHaveText('level')
    await expect(page.getByRole('button', { name: 'Heading holds' })).toBeDisabled()
    await expect(page.getByRole('button', { name: /Stop rotation/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(deck).toBeHidden()
    await expect(page.locator('.thrust')).toHaveText('16%')
    await page.screenshot({ path: info.outputPath('touch-recovery.png') })
    await page.getByRole('button', { name: 'Flights', exact: true }).tap()
    await page.getByRole('button', { name: 'Landing controls', exact: true }).tap()
    await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
    await expect(power).toHaveText(trim)
  })

  test('manual trim survives a heading change and paused Damp until the pilot cuts thrust', async ({
    page,
  }, info) => {
    test.setTimeout(120_000)
    await open(page, approach)
    const deck = page.locator('.landingDeck:visible')
    const power = deck.locator('.ldPower')
    const hint = deck.locator('.ldPilot')
    await expect(power).toHaveText(/1[56]\.\d%/, ready)
    await deck.getByRole('button', { name: 'Manual', exact: true }).tap()
    await deck.getByRole('button', { name: 'Set hover throttle' }).tap()
    const tap = await connectPad(page)
    await tap(15)
    await expect(hint).toContainText('Heading holds off')
    await expect(hint).toBeInViewport({ ratio: 0.99 })
    await expect(deck.locator('.ldStatus')).toHaveText('Manual')
    await expect(power).toHaveText(/1[56]\.\d%/)
    await page.screenshot({ path: info.outputPath('phone-trim.png') })
    await tap(9)
    await expect(deck.locator('.ldPausedLabel')).toBeVisible()
    await tap(6)
    await expect(hint).toContainText('while paused')
    await expect(deck.locator('.ldForecast')).toContainText('without thrust')
    await page.screenshot({ path: info.outputPath('phone-paused.png') })
    await tap(9)
    await expect(deck.locator('.ldPausedLabel')).toBeHidden()
    await expect(deck.locator('.ldStatus')).toHaveText('Manual')
    await expect(power).toHaveText(/1[56]\.\d%/)
    await deck.getByRole('button', { name: 'Cut thrust' }).tap()
    await expect(power).toHaveText('0.0%')
    await expect(deck.locator('.ldWarn')).toHaveText('Fast descent · Rate to brake', ready)
    await expect(hint).toBeHidden()
  })
})

test('paused pad holds never carry into orbit and fresh presses still work', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  await open(page)
  const tap = await connectPad(page)
  const state = page.locator('.state small:last-child')
  await tap(6)
  await expect(state).toHaveText('damp')
  await tap(9)
  await expect(page.locator('.factor')).toHaveText('Paused')
  await tap(15)
  await expect(page.locator('.mission')).toContainText('while paused')
  await tap(9)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(state).toHaveText('damp')
  await tap(15)
  await expect(state).toHaveText('prograde')
  await page.locator('.settings').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('button', { name: 'Gamepad' }).click()
  await expect(settings.getByRole('region', { name: 'Standard gamepad' })).toContainText(
    'the left trigger selects Level and keeps your throttle setting',
  )
  await page.screenshot({ path: info.outputPath('gamepad-settings.png') })
})
