import { expect, test, type Locator } from '@playwright/test'
import { touchViewport } from './touch'
import { reachable, snap } from '../m6-onboarding/view'
import { litArea } from './litArea'

for (const [name, width, height, touch] of [
  ['desktop', 1280, 800, false],
  ['phone', 390, 844, true],
] as const) {
  test.describe(name, () => {
    test.use(touchViewport(width, height, touch))

    test('Recenter restores Saturn and Settings uses the same icon and shortcut as the HUD', async ({
      page,
      browserName,
    }) => {
      test.setTimeout(120_000)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const press = (control: Locator) => (touch ? control.tap() : control.click())
      const recenter = button('Recentre camera')
      await page.addInitScript(() => {
        localStorage.setItem(
          'thegreatunknown.settings.v1',
          JSON.stringify({ preset: 'low', scale: 0.5 }),
        )
      })
      await page.goto('/play?seed=42&body=saturn')
      await expect(page.locator('#space')).toBeFocused({ timeout: 60_000 })
      await reachable(recenter)
      await expect(recenter).toHaveAttribute('aria-keyshortcuts', '0')
      await expect(recenter).toHaveAttribute('title', 'Recentre camera (0)')
      // Sample the sunlit disc above the ship, clear of the HUD.
      const saturn = () =>
        litArea(page, {
          x: Math.floor(width * (touch ? 0.35 : 0.6)),
          y: Math.floor(height * 0.36),
          width: Math.floor(width * 0.22),
          height: Math.floor(height * 0.08),
        })
      const centered = () => expect.poll(saturn, { timeout: 15_000 }).toBeGreaterThan(0.35)
      await centered()
      const from = { x: width * 0.36, y: height * 0.55 }
      const to = { x: width * 0.85, y: height * 0.28 }
      async function turn() {
        if (touch && browserName === 'chromium') {
          const session = await page.context().newCDPSession(page)
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [from],
          })
          await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await session.detach()
        } else {
          await page.mouse.move(from.x, from.y)
          await page.mouse.down()
          await page.mouse.move(to.x, to.y)
          await page.mouse.up()
        }
        await expect.poll(saturn, { timeout: 15_000 }).toBeLessThan(0.1)
      }
      await turn()
      await snap(page, 'turned')
      await press(recenter)
      await centered()
      await expect(button('Change view · chase')).toBeVisible()
      await expect(page.locator('.factor')).toHaveText('1×')
      await snap(page, 'recentered')

      const settings = button('Settings')
      await reachable(settings)
      const icon = (control: Locator) => control.locator('svg').evaluate((svg) => svg.outerHTML)
      const hudIcon = await icon(settings)
      await press(settings)
      const heading = page.getByRole('heading', { name: 'Settings', exact: true })
      await expect(heading.locator('svg')).toBeVisible()
      expect(await icon(heading)).toBe(hudIcon)
      await snap(page, 'settings')
      await press(button('Key bindings'))
      await press(button('Recentre camera, 0'))
      await page.keyboard.press('v')
      await press(button('Swap'))
      await press(button('Done'))
      await expect(recenter).toHaveAttribute('aria-keyshortcuts', 'V')
      await expect(recenter).toHaveAttribute('title', 'Recentre camera (V)')
      await turn()
      await page.keyboard.press('v')
      await centered()
      await expect(button('Change view · chase')).toBeVisible()
    })
  })
}
