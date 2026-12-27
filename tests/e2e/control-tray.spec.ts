import { expect, test, type Page } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { open } from './lowDetail'
import { returnToControls } from './flightFocus'

async function checkTray(page: Page, keyboard: boolean) {
  const tray = page.getByRole('region', { name: 'Flight controls' })
  await expect(tray.getByRole('button')).toHaveCount(14)
  await expect(tray.locator('kbd:visible')).toHaveCount(keyboard ? 14 : 0)
  const faults = await tray.evaluate((panel) => {
    const issues: string[] = []
    // The chase hull is below the sight. A transparent panel can still
    // intercept a camera drag even if its buttons miss the ship.
    for (const x of [0.4, 0.5, 0.6]) {
      const hit = document.elementFromPoint(innerWidth * x, innerHeight * 0.64)
      if (hit?.id !== 'space') issues.push('camera blocked at ' + x)
    }
    for (const node of panel.querySelectorAll('button, kbd, .detail')) {
      const rect = node.getBoundingClientRect()
      if (!rect.width) continue
      const label = node.textContent
      if (node.matches('button') && (rect.width < 44 || rect.height < 44))
        issues.push('small target ' + label)
      if (
        rect.left < innerWidth * 0.6 &&
        rect.right > innerWidth * 0.4 &&
        rect.top < innerHeight * 0.68 &&
        rect.bottom > innerHeight * 0.6
      )
        issues.push('hull obscured by ' + label)
      if (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
        issues.push('clipped ' + label)
      if (node.matches('kbd')) {
        const button = node.closest('button')!.getBoundingClientRect()
        if (rect.left < button.left || rect.right > button.right)
          issues.push('key outside button ' + label)
      }
    }
    return issues
  })
  expect(faults, JSON.stringify(page.viewportSize())).toEqual([])
}

test('manual flight leaves the hull clear and shows full keys after a swap', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const toggle = page.getByRole('button', { name: 'Controls', exact: true })
  const thrust = page.getByRole('button', { name: /^Thrust/ })
  await toggle.click()
  await expect(thrust.locator('kbd')).toHaveText('Space')
  await checkTray(page, true)
  await page.keyboard.down('Space')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await page.keyboard.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.locator('.settings').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('button', { name: 'Key bindings' }).click()
  for (const [first, second] of [
    [/^Pitch up/, /^Main thrust/],
    [/^Slide left/, /^Pause/],
  ] as const) {
    await settings.getByRole('button', { name: first }).click()
    await settings.getByRole('button', { name: second }).click()
    await settings.getByRole('button', { name: 'Swap' }).click()
  }
  await returnToControls(settings.getByRole('button', { name: 'Done' }))
  await page.setViewportSize({ width: 768, height: 1024 })
  await toggle.press('Enter')
  await expect(thrust.locator('kbd')).toHaveText('W')
  await expect(thrust).toHaveAttribute('aria-keyshortcuts', 'W')
  await expect(page.getByRole('button', { name: /^Pitch ↑/ }).locator('kbd')).toHaveText('Space')
  await expect(page.getByRole('button', { name: /^Slide ←/ }).locator('kbd')).toHaveText('Escape')
  await checkTray(page, true)
  await page.locator('#space').focus()
  await page.keyboard.down('w')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await page.keyboard.up('w')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await thrust.focus()
  await page.keyboard.down('Enter')
  await expect(thrust).toHaveClass(/held/)
  await page.keyboard.press('Escape')
  await page.keyboard.up('Enter')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.axes .held')).toHaveCount(0)
  await expect(page.locator('.thrust')).toHaveText('0%')
})

test.describe('touch tray', () => {
  test.use({ hasTouch: true })
  test('guidance, warning and all axes stay reachable around the ship', async ({ page }) => {
    await page.goto('http://127.0.0.1:5173/tools/entry-instruments/?mock&safe')
    await page.locator('.controls').tap()
    await page.evaluate(() => {
      window.instruments.phase('burning')
      window.instruments.firing(true)
    })
    for (const [width, height, inset] of [
      [320, 568, '0'],
      [390, 844, '47px 0 34px'],
      [844, 390, '0 44px 21px'],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.locator('.tgu').evaluate((hud, safe) => (hud.style.inset = safe), inset)
      await expect(page.locator('.abort')).toBeVisible()
      await expect(page.locator('.entry strong')).toContainText('Ablating')
      expect((await page.evaluate(layout)).issues, String(width)).toEqual([])
      await checkTray(page, false)
    }
  })
})
