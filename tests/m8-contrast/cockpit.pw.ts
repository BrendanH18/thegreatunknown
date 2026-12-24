import { expect, test } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { opening, reachable } from '../m6-onboarding/view'

// Composite translucent backing over pure white. On short screens
// check the ink against its outline. Ignore any additional shadows.
function contrast(element: Element) {
  function luminance(color: string) {
    const channels = color.match(/[\d.]+/g)!.map(Number)
    const alpha = channels[3] ?? 1
    return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
      const c = 1 - alpha + (alpha * channels[index]!) / 255
      return sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
  }
  const style = getComputedStyle(element.querySelector('span') ?? element)
  const outlined =
    style.paintOrder.startsWith('stroke') && parseFloat(style.webkitTextStrokeWidth) >= 2
  const backing = outlined ? style.webkitTextStrokeColor : getComputedStyle(element).backgroundColor
  return (luminance(style.color) + 0.05) / (luminance(backing) + 0.05)
}

test('the cockpit lesson stays in view from sunlight to eclipse', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(installClock)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await advance(page, 8)
  if (touch) await page.locator('.cycleView').tap()
  else await page.keyboard.press('v')
  const stats = page.locator('pre.telemetry')
  await page.keyboard.press('Backquote')
  await page.keyboard.down('Space')
  await advance(page, 16)
  await expect(stats).toContainText('sunlight 1 ')
  await page.keyboard.press('Backquote')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  const brief = page.locator('.lesson[data-stage=offer] .brief span')
  await expect(brief).toHaveText('Scan Earth and try a short burn, or fly on your own.')
  await expect(brief).toBeInViewport({ ratio: 1 })
  await opening(page, 'sunlit', touch)
  await page.keyboard.up('Space')
  await advance(page, 16)
  await expect(page.locator('.thrust')).toHaveText('0%')
  for (const button of ['.cycleView', '.maps', '.lessonStart', '.lessonSkip']) {
    await reachable(page.locator(button))
  }
  const readings = ['.reserve', '.brief', '.lessonStart', '.lessonSkip']
  if (!touch) readings.push('.cycleView', '.maps')
  for (const selector of readings) {
    const reading = page.locator(selector)
    await expect(reading).toBeVisible()
    expect(await reading.evaluate(contrast), selector).toBeGreaterThanOrEqual(4.5)
  }

  // Coast into real Earth shadow, return to 1x and let the four-second
  // warp message clear before measuring the same invitation again.
  await page.keyboard.press('Backquote')
  for (let i = 0; i < 5; i++) await page.keyboard.press(']')
  await expect(page.locator('.factor')).toHaveText('1000×')
  await advance(page, 360, 'pre.telemetry', 'sunlight 0 ')
  await expect(stats).toContainText('sunlight 0 ')
  for (let i = 0; i < 5; i++) await page.keyboard.press('[')
  await advance(page, 248)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(stats).toContainText('sunlight 0 ')
  await page.keyboard.press('Backquote')
  await expect(stats).toBeHidden()
  await expect(brief).toBeInViewport({ ratio: 1 })
  await opening(page, 'eclipse', touch)
  expect(errors).toEqual([])
})
