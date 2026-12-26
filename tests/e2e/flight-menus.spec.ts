import { expect, test, type Page } from '@playwright/test'

// The mouse and touch sequences can each pass 100 s on a slow CI runner.
test.describe.configure({ timeout: 180_000 })

test.beforeEach(async ({ page }) => {
  // Keep the full HUD and real-time flight. Only the 3D scene needs fewer
  // pixels on software graphics. Pausing here would clear held input.
  await page.addInitScript(() => {
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ scale: 0.5 }))
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
})

async function fly(page: Page, target: string, view: string) {
  await expect(page.locator('#space')).toBeFocused()
  // Steering spends propellant only while S is held. Press again if the
  // drifting ship touches the nearby station, which releases every key.
  const mass = page.locator('.mass')
  const before = await mass.innerText()
  await expect(async () => {
    await page.keyboard.down('s')
    try {
      await expect(mass).not.toHaveText(before, { timeout: 5_000 })
    } finally {
      await page.keyboard.up('s')
    }
  }).toPass({ timeout: 20_000 })
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText(view)
  await expect(page.locator('.choose .name')).toHaveText(target)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test.describe('flight menus', () => {
  test.use({ viewport: { width: 920, height: 540 } })

  test('mouse cancellation returns S and V to flight, even after holding thrust', async ({
    page,
  }) => {
    const target = page.getByRole('button', { name: 'Select target' })
    const maps = page.getByRole('button', { name: 'Open map' })
    for (const trigger of [target, maps]) {
      await trigger.click()
      await page.keyboard.press('Escape')
      await fly(page, 'Earth', trigger === target ? 'cockpit' : 'chase')
    }
    await page.keyboard.down('Space')
    await expect(page.locator('.thrust')).toHaveText('100%')
    await target.click()
    await expect(page.locator('.thrust')).toHaveText('0%')
    await page.mouse.click(12, 140)
    await fly(page, 'Earth', 'cockpit')
    await expect(page.locator('.thrust')).toHaveText('0%')
    await page.keyboard.up('Space')
    await target.click()
    await page.getByRole('button', { name: 'Moon', exact: true }).click()
    await fly(page, 'Moon', 'chase')
  })

  test('keyboard browsing only commits a choice on confirmation', async ({ page }) => {
    const dialog = page.getByRole('dialog')
    await page.getByRole('button', { name: 'Controls' }).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Select target' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog.locator('[aria-current]')).toBeFocused()
    await page.keyboard.press('Home')
    await expect(dialog.getByText('No target')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(dialog.getByText('No target')).not.toBeFocused()
    await page.keyboard.press('s')
    await expect(dialog.locator('button:focus')).toHaveText(/^S/)
    await page.keyboard.press('Escape')
    await fly(page, 'Earth', 'cockpit')
    await page.getByRole('button', { name: 'Select target' }).press('Space')
    await page.keyboard.press('Home')
    await page.keyboard.press('Space')
    await fly(page, 'Select', 'chase')
    await page.getByRole('button', { name: 'Open map' }).press('Enter')
    await page.keyboard.press('s')
    await expect(dialog.getByRole('button', { name: /^System/ })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('searchbox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await fly(page, 'Select', 'cockpit')
  })
})

test.describe('touch menus', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('phone choices and landscape cancellation restore flight', async ({ page }, info) => {
    const picker = page.locator('dialog.picker')
    const target = page.getByRole('button', { name: 'Select target' })
    const maps = page.getByRole('button', { name: 'Open map' })
    await target.tap()
    await expect(picker).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: info.outputPath('targets-phone.png') })
    await picker.getByRole('button', { name: 'Moon', exact: true }).tap()
    await fly(page, 'Moon', 'cockpit')
    await maps.tap()
    await picker.getByText('Cancel').tap()
    await fly(page, 'Moon', 'chase')

    await page.setViewportSize({ width: 844, height: 390 })
    await target.tap()
    await expect(picker.locator('[aria-current]')).toBeInViewport({ ratio: 1 })
    await page.touchscreen.tap(30, 190)
    await fly(page, 'Moon', 'cockpit')
    // A captured mouse can steal WebKit's compatibility click from another finger.
    await page.getByRole('button', { name: 'Controls' }).tap()
    await page.getByRole('button', { name: /^Thrust/ }).hover()
    await page.mouse.down()
    await expect(page.locator('.thrust')).toHaveText('100%')
    await maps.tap()
    await expect(picker).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.thrust')).toHaveText('0%')
    await page.mouse.up()
    await page.screenshot({ path: info.outputPath('maps-landscape.png') })
    await picker.getByRole('button', { name: /^System/ }).tap()
    await page.getByText('Return to flight', { exact: true }).tap()
    await fly(page, 'Moon', 'chase')
  })
})
