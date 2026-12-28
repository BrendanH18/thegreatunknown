import { expect, test } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { instrumentFace } from './cockpit'
import { opening, reachable } from './view'

test.use(touchViewport(375, 553))

for (const automatic of [true, false]) {
  test(`Pause keeps guidance active during the tutorial · ${automatic ? 'Moon' : 'manual coast'}`, async ({
    page,
  }) => {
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
    await stop.tap()
    await advance(page, 8)
    await expect(guidance).toBeHidden()
  })
}
