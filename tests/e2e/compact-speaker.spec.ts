import { expect, test } from '@playwright/test'
import { reachable } from '../m6-onboarding/view'
import { lowDetail } from './lowDetail'
import { enter, testPilot } from './testPilot.ts'
import { touchViewport } from './touch'

test.use(touchViewport(390, 844))

test('the phone speaker keeps its place through steering, docking and landing controls', async ({
  page,
}) => {
  // Keep one live signed-in flight across three sizes and four panels.
  // Software rendering can delay each tap. Keep the individual hit checks.
  test.setTimeout(240_000)
  const pilot = await testPilot()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const speaker = button('Flying silently · Sound options')
  const enable = button('Enable sound')
  const skip = button('Skip lesson')
  const cut = button('Cut thrust')
  const closeDeck = button('Close surface flight')
  async function capture(name: string) {
    const dir = process.env.TGU_CLOUD_EVIDENCE
    if (dir) await page.screenshot({ path: `${dir}/${test.info().project.name}-pilot-${name}.png` })
  }
  try {
    await lowDetail(page)
    await enter(page, false, pilot)
    await button('Fly silent').tap()
    await page.setViewportSize({ width: 320, height: 480 })
    await reachable(speaker)
    await speaker.tap()
    await reachable(enable)
    await reachable(button('Flights'))
    await reachable(button('Pause'))
    await reachable(skip)
    await capture('small')
    await speaker.tap()
    // The shortest header puts the account inside Flights.
    await button('Flights').tap()
    await reachable(button('Account & saves'))
    await button('Account & saves').tap()
    await expect(page.getByRole('dialog', { name: 'Account & saves' })).toBeVisible()
    await button('Return to flight').tap()
    await page.setViewportSize({ width: 390, height: 844 })
    await reachable(speaker)
    const position = await speaker.boundingBox()
    async function checkSpeaker() {
      await reachable(speaker)
      expect(await speaker.boundingBox()).toEqual(position)
      await speaker.tap()
      await reachable(enable)
      await reachable(button('Account'))
      await reachable(button('Pause'))
      await speaker.tap()
      await expect(enable).toBeHidden()
    }
    await button('Controls').tap()
    await expect(page.locator('.axes')).toBeVisible()
    await checkSpeaker()
    await button('Controls').tap()
    await button('Flights').tap()
    await button('Space stations').tap()
    await button('Guided approach').tap()
    await checkSpeaker()
    await button('Close station').tap()
    await button('Flights').tap()
    await button('Landing controls').tap()
    await expect(cut).toBeVisible()
    await checkSpeaker()
    await reachable(cut)
    // The deck takes the lesson's space. Keep the invitation pending
    // and the flight controls reachable with sound expanded.
    await page.setViewportSize({ width: 440, height: 956 })
    await reachable(speaker)
    await speaker.tap()
    await reachable(enable)
    const lesson = page.locator('.lesson')
    await expect(lesson).toHaveAttribute('data-stage', 'offer')
    await expect(lesson).toBeHidden()
    await reachable(button('Pause'))
    await reachable(cut)
    await reachable(closeDeck)
    await capture('landing')
    await speaker.tap()
    await expect(enable).toBeHidden()
    await reachable(cut)
    // With warp in the wider header, the restored offer must clear sound.
    await closeDeck.tap()
    await expect(cut).toBeHidden()
    await reachable(speaker)
    await speaker.tap()
    await reachable(enable)
    await reachable(button('Start lesson'))
    await reachable(skip)
    await capture('offer')
    await skip.tap()
    await expect(button('Replay lesson')).toBeVisible()
  } finally {
    await pilot.close()
  }
})

test('a first-time guest can fly silent and skip the lesson at 320×480', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 320, height: 480 })
  await lowDetail(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const speaker = button('Sound off · Sound options')
  const silent = button('Fly silent')
  const skip = button('Skip lesson')
  await page.goto('/play')
  await button('Start tutorial').tap()
  await expect(speaker).toBeVisible({ timeout: 60_000 })
  await reachable(speaker)
  await expect(silent).toBeHidden()
  await speaker.tap()
  await reachable(silent)
  await reachable(skip)
  await silent.tap()
  await reachable(button('Flying silently · Sound options'))
  await reachable(skip)
  await skip.tap()
  await expect(button('Replay lesson')).toBeVisible()
})
