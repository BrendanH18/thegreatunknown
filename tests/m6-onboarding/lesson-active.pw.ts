import { expect, test, type Locator, type Page } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { instrumentFace } from './cockpit'
import { opening, reachable, snap } from './view'

test.use(touchViewport(375, 553))

async function startCoast(page: Page, automatic: boolean) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const stop = button(automatic ? 'Disengage' : 'Abort burn')
  const pause = button('Pause')
  const speaker = page.locator('.flight-sound .soundOptions')
  const guidance = page.locator('.guidance')
  const lesson = page.locator('.lesson')
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto('/play')
  await button('Start tutorial').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await advance(page, 8)
  await button('Open map').tap()
  const picker = page.locator('dialog.picker')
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
  await advance(page, 40)
  return { button, stop, pause, speaker, guidance, lesson }
}

for (const automatic of [true, false]) {
  test(`Pause keeps guidance active during the tutorial · ${automatic ? 'Moon' : 'manual coast'}`, async ({
    page,
  }) => {
    const { button, stop, pause, speaker, guidance, lesson } = await startCoast(page, automatic)
    async function check(cockpit: boolean, burning = false) {
      const { width, height } = page.viewportSize()!
      const name = `${burning ? 'burn' : 'coast'}-${cockpit ? 'cockpit' : 'chase'}-${width}x${height}`
      await expect(page.locator('.tgu > section')).toBeHidden()
      await expect(guidance).toHaveAttribute('data-auto', burning ? 'burning' : 'coasting')
      await expect(lesson).toHaveAttribute('data-stage', automatic && !burning ? 'target' : 'busy')
      await opening(page, name, true, cockpit ? instrumentFace(width, height) : undefined)
      expect((await page.evaluate(layout)).issues, name).toEqual([])
      for (const control of [pause, stop, speaker, lesson.locator('.lessonSkip')])
        await reachable(control)
      if (!burning) {
        await reachable(button('Decrease time warp'))
        await reachable(button('Increase time warp'))
      }
    }

    for (const cockpit of [false, true]) {
      if (cockpit) {
        await page.locator('.cycleView').tap()
        await advance(page, 8)
        await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
      }
      for (const size of [
        { width: 390, height: 664 },
        { width: 320, height: 480 },
        { width: 375, height: 553 },
      ]) {
        await page.setViewportSize(size)
        await advance(page, 8)
        await check(cockpit)
        if (size.width === 390) continue
        // Tap the visual centre and the lower part that used to stop the
        // program. Locator taps alone can retry when a neighbour intercepts.
        const { x, y, width, height } = (await pause.boundingBox())!
        const offset = cockpit && size.width === 375 ? height - 5 : height / 2
        await page.touchscreen.tap(x + width / 2, y + offset)
        await expect(button('Resume')).toBeVisible()
        await expect(stop).toBeVisible()
        await button('Resume').tap()
        await advance(page, 8)
        await expect(guidance).toHaveAttribute('data-auto', 'coasting')
      }
    }
    await button('Decrease time warp').tap()
    await advance(page, 8)
    await expect(guidance.locator('.factor')).toHaveText(automatic ? '10000×' : '100×')
    await button('Increase time warp').tap()
    await advance(page, 8)
    await expect(guidance.locator('.factor')).toHaveText(automatic ? '100000×' : '1000×')
    if (automatic) {
      await advance(page, 24_000, '.guidance[data-auto=burning]')
      await page.setViewportSize({ width: 390, height: 664 })
      await advance(page, 8)
      await check(true, true)
    }
    await speaker.tap()
    for (const control of [button('Enable sound'), button('Fly silent'), stop])
      await reachable(control)
    await speaker.tap()
    if (automatic) {
      await page.setViewportSize({ width: 390, height: 844 })
      await button('Flights').tap()
      await button('Landing controls').tap()
      await button('Controls').tap()
      await advance(page, 8)
      await expect(guidance).toHaveAttribute('data-auto', 'burning')
      await speaker.tap()
      await snap(page, 'landing-burn')
      const burn = (await guidance.boundingBox())!
      const sound = (await page.locator('.flight-sound').boundingBox())!
      expect(sound.y).toBeGreaterThanOrEqual(burn.y + burn.height)
      for (const control of [pause, speaker, button('Enable sound'), button('Fly silent'), stop])
        await reachable(control)
      await speaker.tap()
    }
    await stop.tap()
    await advance(page, 8)
    await expect(guidance).toBeHidden()
  })
}

test('Landing controls preserve Pause, Disengage and sound during a tutorial coast', async ({
  page,
}) => {
  const { button, pause, stop, speaker, guidance, lesson } = await startCoast(page, true)
  const controls = button('Controls')
  const view = page.locator('.cycleView')
  const deck = page.locator('.landingDeck:visible')
  const narrow = { width: 320, height: 480 }
  const phone = { width: 375, height: 553 }
  const tall = { width: 390, height: 844 }

  async function check(name: string, size: typeof phone, tray = false) {
    await page.setViewportSize(size)
    await advance(page, 8)
    await expect(lesson).toBeHidden()
    await expect(deck).toBeVisible()
    if (tray) await controls.tap()
    await advance(page, 8)
    const actions = [pause, stop, controls, view, speaker]
    for (const action of actions) await reachable(action)
    await snap(page, name)
    await speaker.tap()
    for (const action of [...actions, button('Enable sound'), button('Fly silent')])
      await reachable(action)
    await snap(page, name + '-sound')
    await speaker.tap()
    if (tray) await controls.tap()
  }

  await button('Flights').tap()
  await button('Landing controls').tap()
  await check('deck-coast', phone)
  await expect(deck.locator('.ldFuel')).toBeInViewport({ ratio: 0.99 })
  await reachable(button('Rate'))
  // Hit the lower edge once, even if a different button would take the tap.
  const { x, y, width, height } = (await pause.boundingBox())!
  await page.touchscreen.tap(x + width / 2, y + height - 5)
  await expect(button('Resume')).toBeVisible()
  await button('Resume').tap()
  await advance(page, 8)
  await expect(guidance).toHaveAttribute('data-auto', 'coasting')
  await view.tap()
  await check('deck-cockpit', narrow)
  await reachable(button('Rate'))
  await check('deck-steering', narrow, true)
  await check('deck-tall', tall, true)
  await check('deck-coast-short', phone)
  await stop.tap()
  await advance(page, 8)
  await expect(guidance).toBeHidden()
  await reachable(button('Decrease time warp'))
  await reachable(button('Increase time warp'))
  await reachable(controls)
  await speaker.tap()
  await reachable(button('Enable sound'))
  await reachable(button('Fly silent'))
  await snap(page, 'deck-after')
  await page.setViewportSize({ width: 390, height: 536 })
  await advance(page, 8)
  await reachable(button('Fly silent'))
  await reachable(controls)
})

test('Approach explains the fuel shortfall before the first lunar descent', async ({ page }) => {
  test.setTimeout(660_000)
  const { button, guidance } = await startCoast(page, true)
  await expect(guidance).toHaveAttribute('data-auto', 'coasting')
  await advance(page, 150_000, '.guidance[hidden]')
  await expect(guidance).toBeHidden()
  await button('Flights').tap()
  await button('Landing controls').tap()
  await advance(page, 10)

  const deck = page.locator('.landingDeck:visible')
  await expect(deck.locator('.ldBody')).toHaveText('Moon')
  const tank = deck.locator('.ldFuel')
  const before = await tank.innerText()
  const auto = deck.locator('.ldAuto')
  const approach = button('Approach')
  const choices = [approach, button('To orbit'), auto, button('Cut thrust')]
  await auto.tap()
  // A locator tap can scroll its target into view. Check the menu as
  // the pilot sees it before requesting a descent.
  for (const choice of choices) await reachable(choice)
  await snap(page, 'moon-auto')
  await approach.tap()
  await advance(page, 12)
  const reason = deck.locator('.ldPilot')
  await expect(reason).toContainText(/(fuel|Δv).*hover/i)
  await readableReason(reason)
  await snap(page, 'moon-refusal')
  await expect(guidance).toBeHidden()
  await expect(deck.locator('.ldStatus')).toHaveText(/manual/i)
  for (const choice of choices) await reachable(choice)
  // Wait past the time at which the old shortcut fired the first burn.
  await advance(page, 65 * 60)
  await expect(guidance).toBeHidden()
  await expect(tank).toHaveText(before)
  await button('Close surface flight').tap()
  await expect(button('Flights')).toBeVisible()
})

// The message lasts five real seconds. WebKit can round off the bottom
// padding, so check the ends of the actual lines while the pilot sees it.
async function readableReason(reason: Locator) {
  expect(
    await reason.evaluate((label) => {
      const range = document.createRange()
      range.selectNodeContents(label)
      const lines = Array.from(range.getClientRects())
      return (
        lines.length > 0 &&
        lines.every(
          (line) =>
            label.contains(document.elementFromPoint(line.left + 1, line.top + 1)) &&
            label.contains(document.elementFromPoint(line.right - 1, line.bottom - 1)),
        )
      )
    }),
  ).toBe(true)
}

test('Auto explains both refusals during the tutorial over water', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto('/play')
  await button('Start tutorial').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await advance(page, 80 * 60)
  await button('Flights').tap()
  await button('Landing controls').tap()
  await advance(page, 12)
  const deck = page.locator('.landingDeck:visible')
  await expect(deck.locator('.ldWarn')).toContainText('Water or shoreline')
  const auto = deck.locator('.ldAuto')
  const reason = deck.locator('.ldPilot')
  for (const [width, height] of [
    [375, 553],
    [320, 480],
    [412, 732],
  ] as const) {
    await page.setViewportSize({ width, height })
    await advance(page, 8)
    await reachable(auto)
    await auto.tap()
    for (const [command, explanation] of [
      ['Approach', 'Approach needs a pad gap of 5 km or less'],
      ['To orbit', 'Start ascent from rest or a low hover'],
    ] as const) {
      await reachable(button(command))
      await button(command).tap()
      await advance(page, 12)
      await expect(reason).toHaveText(explanation)
      await readableReason(reason)
      await snap(page, 'water-' + command.replace(' ', '-') + '-' + width)
    }
    await reachable(auto)
    await auto.tap()
    await advance(page, 8)
    await reachable(button('Manual'))
  }
})
