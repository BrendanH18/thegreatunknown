import { expect, test, type Page } from '@playwright/test'
import { button, flight, listen, states } from '../m6-sound/listen'

// Wait through presentation before accepting a missing dialog. An immediate
// absence alone also passes when the panel is still waiting for its first draw.
async function returned(page: Page, factor: string) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText(factor)
}

test('an immediate Escape closes a pending menu once and preserves manual pause', async ({
  page,
}) => {
  await listen(page)
  await flight(page)
  const keys = page.keyboard
  await keys.down('Comma')
  await keys.down('Escape')
  await keys.up('Comma')
  await returned(page, '1×')
  await keys.down('Escape')
  await keys.up('Escape')
  await returned(page, '1×')

  await keys.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await button(page, 'Flights').tap()
  // Exercise the exact gap even if drawing outruns Playwright. The real
  // menu choice restores canvas focus and dispatches before the click bubbles.
  const choice = button(page, 'New & saved flights')
  await choice.evaluate((node) => {
    node.addEventListener(
      'click',
      () => {
        for (const type of ['keydown', 'keyup']) {
          document.activeElement!.dispatchEvent(
            new KeyboardEvent(type, {
              key: 'Escape',
              code: 'Escape',
              bubbles: true,
              cancelable: true,
            }),
          )
        }
      },
      { once: true },
    )
  })
  await choice.tap()
  await returned(page, 'Paused')

  // A modal that already owns the keys still closes normally. Repeats
  // arriving on the restored canvas must not also unpause the ship.
  await keys.press('Comma')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await keys.down('Escape')
  await returned(page, 'Paused')
  await keys.down('Escape')
  await keys.up('Escape')
  await returned(page, 'Paused')
  await keys.press('Escape')
  await expect(page.locator('.factor')).toHaveText('1×')
  expect(await states(page)).toEqual([])
})
