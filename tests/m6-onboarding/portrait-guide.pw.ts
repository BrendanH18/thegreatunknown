import { expect, test, type Page } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { instrumentFace } from './cockpit'
import { opening, reachable, snap } from './view'

test.use(touchViewport(320, 480))

async function cockpit(page: Page, landing: boolean) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto(landing ? '/play?seed=1&body=moon&lat=15&lon=112' : '/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await advance(page, 8)
  if (landing) {
    // Closing the panel alone leaves Rate engaged and prevents Autopilot takeover.
    await button('Cut thrust').tap()
    await advance(page, 8)
    await button('Close surface flight').tap()
    await advance(page, 8)
  }
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  await button('Open map').tap()
  const picker = page.locator('dialog.picker')
  const guidance = page.locator('.guidance')
  async function check(phase: 'steering' | 'coasting', label: string = phase) {
    await expect(page.locator('.tgu.cockpit:not(.landingOpen) > section[hidden]')).toHaveCount(1)
    await expect(guidance).toHaveAttribute('data-auto', phase)
    const { width, height } = page.viewportSize()!
    const name = `${label}-${width}x${height}`
    await opening(page, name, true, instrumentFace(width, height))
    expect((await page.evaluate(layout)).issues, name).toEqual([])
    await reachable(button('Pause'))
    await reachable(guidance.locator('.abort'))
  }
  async function stop() {
    await guidance.locator('.abort').tap()
    await advance(page, 8)
    await expect(guidance).toBeHidden()
  }
  return { button, picker, guidance, check, stop }
}

for (const program of ['Climb to orbit', 'Descend and hover']) {
  test(`steering leaves the short cockpit display clear · ${program}`, async ({ page }) => {
    const { button, picker, guidance, check } = await cockpit(page, true)
    await picker.getByRole('button', { name: /^Autopilot/ }).tap()
    await page.getByText(program, { exact: true }).tap()
    await button('Engage').tap()
    await advance(page, 72)
    await expect(guidance.locator('div:visible small')).toHaveText([
      'Clearance',
      'Vertical',
      'Lateral',
    ])
    await expect(button('Disengage')).toBeVisible()
    await check('steering')
    const speaker = page.locator('.flight-sound .soundOptions')
    await speaker.tap()
    await snap(page, 'sound')
    for (const action of ['Enable sound', 'Fly silent', 'Controls', 'Disengage'])
      await reachable(button(action))
    expect((await page.evaluate(layout)).issues).toEqual([])
    await speaker.tap()
    if (program === 'Climb to orbit') {
      // Lateral grows to three digits while the impact warning is still present.
      await advance(page, 1000)
      await check('steering', 'climbing')
    }
    await button('Flights').tap()
    await button('Landing controls').tap()
    for (const [width, height, tray] of [
      [320, 480, false],
      [375, 553, false],
      [390, 844, true],
    ] as const) {
      await page.setViewportSize({ width, height })
      if (tray) await button('Controls').tap()
      await advance(page, 8)
      await expect(guidance).toHaveAttribute('data-auto', 'steering')
      const panel = (await guidance.boundingBox())!
      const face = instrumentFace(width, height)
      expect(panel.y + panel.height).toBeLessThanOrEqual(face.top * height)
      await reachable(speaker)
      await speaker.tap()
      await snap(page, 'landing-' + width)
      await reachable(speaker)
      if (tray) {
        const sound = (await page.locator('.flight-sound').boundingBox())!
        expect(sound.y).toBeGreaterThanOrEqual(panel.y + panel.height)
      }
      for (const action of [
        'Pause',
        'Disengage',
        'Enable sound',
        'Fly silent',
        'Controls',
        'Cut thrust',
      ])
        await reachable(button(action))
      await speaker.tap()
      if (tray) await button('Controls').tap()
    }
    // The shared approach began with a Cut. The acknowledgement must
    // disappear when the flight computer starts powering the ship.
    const deck = page.locator('.landingDeck:visible')
    const manual = deck.locator('.ldManual')
    await expect(deck.locator('.ldStatus')).toHaveText('Autopilot')
    await expect(manual).toHaveAttribute('aria-pressed', 'false')
    await expect(deck).not.toContainText('Engines off')
    expect(parseFloat(await deck.locator('.ldPower').innerText())).toBeGreaterThan(0)
    await reachable(manual)
    await manual.tap()
    await advance(page, 12)
    await expect(guidance).toBeHidden()
    await expect(deck.locator('.ldStatus')).toHaveText('Manual')
    await expect(manual).toHaveAttribute('aria-pressed', 'true')
    await expect(deck.locator('.ldPower')).toHaveText('0.0%')
    await snap(page, 'manual')
  })
}

test('the invitation returns after the landing deck closes without covering the cockpit', async ({
  page,
}) => {
  const width = 390
  const height = 844
  const face = instrumentFace(width, height)
  await page.setViewportSize({ width, height })
  const { button, picker, guidance, stop } = await cockpit(page, false)
  await picker.getByRole('button', { name: /^Autopilot/ }).tap()
  await page.getByRole('radio', { name: 'Moon', exact: true }).tap()
  await button('Engage').tap()
  await advance(page, 40)
  await expect(guidance).toHaveAttribute('data-auto', 'coasting')
  const lesson = page.locator('.lesson')
  const speaker = page.locator('.flight-sound .soundOptions')
  for (const guided of [true, false]) {
    if (!guided) await stop()
    await expect(lesson).toHaveAttribute('data-stage', 'offer')
    await button('Flights').tap()
    await button('Landing controls').tap()
    await advance(page, 12)
    await expect(lesson).toBeHidden()
    await button('Controls').tap()
    await advance(page, 8)
    await expect(lesson).toBeHidden()
    if (guided) {
      await speaker.tap()
      await reachable(button('Disengage'))
    }
    await reachable(button('Pause'))
    await reachable(button('Enable sound'))
    await reachable(button('Fly silent'))
    const sound = (await page.locator('.flight-sound').boundingBox())!
    expect(sound.y + sound.height).toBeLessThanOrEqual(face.top * height)
    await snap(page, guided ? 'offer-coast' : 'offer-idle')
    if (guided) await speaker.tap()
    await button('Controls').tap()
    await button('Close surface flight').tap()
    await advance(page, 8)
    await reachable(button('Start lesson'))
    await snap(page, guided ? 'back-coast' : 'back-idle')
  }
})

for (const automatic of [true, false]) {
  test(`unanswered invitation during a short portrait coast · ${automatic ? 'Moon' : 'manual'}`, async ({
    page,
  }) => {
    const { button, picker, check, stop } = await cockpit(page, false)
    if (automatic) {
      await picker.getByRole('button', { name: /^Autopilot/ }).tap()
      await page.getByRole('radio', { name: 'Moon', exact: true }).tap()
      await button('Engage').tap()
    } else {
      await picker.getByRole('button', { name: /^Orbit/ }).tap()
      const chart = page.getByRole('dialog', { name: 'Orbit planner' })
      await chart.locator('[name=time]').fill('2700')
      await chart.locator('[name=prograde]').fill('20')
      await button('Add burn').tap()
      await chart.getByRole('button', { name: /execute next burn/i }).tap()
    }
    await advance(page, 64)
    for (const size of [
      { width: 390, height: 480 },
      { width: 412, height: 492 },
    ]) {
      await page.setViewportSize(size)
      await advance(page, 8)
      await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'offer')
      await expect(page.locator('.mission.feedback')).toBeVisible()
      await check('coasting')
      for (const action of [
        'Decrease time warp',
        'Increase time warp',
        'Start lesson',
        automatic ? 'Skip lesson' : 'Hide tips',
      ])
        await reachable(button(action))
    }
    await stop()
  })
}
