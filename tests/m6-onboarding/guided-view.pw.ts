import { expect, test } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { opening, reachable } from './view'

test.use(touchViewport(320, 480))

test('Moon departure leaves the flight view clear through the first firing', async ({ page }) => {
  const ready = { timeout: 60_000 }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const guidance = page.locator('.guidance')
  const exit = button('Disengage')
  const speaker = page.locator('.flight-sound .soundOptions')
  const scan = page.locator('.scan')
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto('/play')
  await button('Fly on my own').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await advance(page, 8)
  await opening(page, 'own', true)
  await button('Open map').tap()
  await page
    .locator('dialog.picker')
    .getByRole('button', { name: /^Autopilot/ })
    .tap()
  await page.getByRole('radio', { name: 'Moon', exact: true }).tap()
  await expect(button('Engage')).toBeEnabled(ready)
  await button('Engage').tap()
  await advance(page, 320)
  await expect(guidance).toHaveAttribute('data-auto', 'coasting')
  await expect(guidance.locator('.ignition')).toHaveText(/^T−/)
  await expect(guidance.locator('.factor')).toHaveText('100000×')
  for (const control of [exit, speaker, button('Decrease time warp'), button('Increase time warp')])
    await reachable(control)
  // The unbroken coast label used to spill past both edges of the button.
  expect(await exit.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await opening(page, 'coast', true)

  async function check(name: string) {
    await expect(guidance.locator('.program')).toHaveText('Fly to Moon · Leave Earth')
    await expect(guidance.locator('div:visible small')).toHaveText([
      'Ignition',
      'Duration',
      'Off axis',
      'Δv left',
    ])
    for (const reading of ['ignition', 'duration', 'pointing', 'remaining'])
      await expect(guidance.locator('.' + reading)).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.saveWait')).toHaveText('Autosave paused')
    await expect(scan).toHaveAccessibleDescription(/Autosave paused.*New rewards at risk/)
    for (const control of [exit, speaker, button('Pause'), button('Replay lesson'), scan])
      await reachable(control)
    expect((await page.evaluate(layout)).issues, name).toEqual([])
    await opening(page, name, true)
  }
  await advance(page, 24_000, '.guidance[data-auto=burning]')
  await expect(guidance.locator('.ignition')).toHaveText(/^\d+\.\d s$/)
  await check('aligning')
  await advance(page, 24_000, '.guidance .ignition', 'Firing')
  await expect(guidance.locator('.ignition')).toHaveText('Firing')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await check('firing')
  await advance(page, 16)
  await check('burn')
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await check('cockpit')
  await exit.tap()
  await advance(page, 8)
  await expect(guidance).toBeHidden()
  await expect(page.locator('.thrust')).toHaveText('0%')
})
