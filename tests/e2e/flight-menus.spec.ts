import { expect, test, type Page } from '@playwright/test'
import { expectCue, pressCue } from './scrollCue'
import { touchViewport } from './touch'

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
    const maps = page.getByRole('button', { name: 'Maps' })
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
    await page.getByRole('button', { name: 'Maps' }).press('Enter')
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
  test.use(touchViewport(390, 844))

  test('phone choices and landscape cancellation restore flight', async ({ page }, info) => {
    const picker = page.locator('dialog.picker')
    const target = page.getByRole('button', { name: 'Select target' })
    const maps = page.getByRole('button', { name: 'Maps' })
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

  test('phone Maps label and Moon objective match the nested Autopilot path', async ({ page }) => {
    const skip = page.locator('.lessonSkip')
    if (await skip.isVisible().catch(() => false)) await skip.tap()
    const silent = page.getByRole('button', { name: /Fly silent/i })
    if (await silent.isVisible().catch(() => false)) await silent.tap()
    const maps = page.getByRole('button', { name: 'Maps', exact: true })
    await expect(maps).toBeVisible()
    await expect(maps.locator('span')).toBeVisible()
    // Survey Earth and collect orbital dust so the Moon transfer objective appears.
    await page.locator('.scan').tap()
    await expect(page.locator('.scan .surveyAction span')).toHaveText('Collect', {
      timeout: 20_000,
    })
    await page.locator('.scan').tap()
    await page.getByRole('button', { name: 'Select target' }).tap()
    await page.getByRole('button', { name: 'Moon', exact: true }).tap()
    const objective = page.locator('.objectiveText')
    await page.setViewportSize({ width: 360, height: 640 })
    await expect(objective).toHaveText('Maps → Autopilot → Fly to… → Moon', { timeout: 15_000 })
    await expect(page.locator('.maps span')).toBeVisible()
    const navFits = await page.locator('.tgu header nav').evaluate((nav) => {
      const r = nav.getBoundingClientRect()
      return r.right <= window.innerWidth + 1 && r.left >= 0
    })
    expect(navFits).toBe(true)
    await page.setViewportSize({ width: 320, height: 568 })
    await expect(page.locator('.maps span')).toBeVisible()
    const narrowFits = await page.locator('.tgu header nav').evaluate((nav) => {
      const r = nav.getBoundingClientRect()
      return r.right <= window.innerWidth + 1 && r.left >= 0
    })
    expect(narrowFits).toBe(true)
    // At 1280px the Autopilot button label is hidden, so the path still starts with Maps.
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(objective).toHaveText('Maps → Autopilot → Fly to… → Moon')
    // At 1366px Autopilot shows its own label, so the path starts directly with Autopilot.
    await page.setViewportSize({ width: 1366, height: 768 })
    await expect(objective).toHaveText('Autopilot → Fly to… → Moon')
  })

  test('the More cue floats over the landing tab, missions and upgrades', async ({
    page,
    browserName,
  }) => {
    const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
    const skip = page.locator('.lessonSkip')
    if (await skip.isVisible().catch(() => false)) await skip.tap()
    let shown = 0
    for (const [item, dialog, scroller] of [
      ['New & saved flights', '.flight-menu', '.flight-menu'],
      ['Missions', '.mission-office', 'article'],
      ['Upgrades', '.flight-journal', '.store'],
    ] as const) {
      await page.setViewportSize({ width: 390, height: 844 })
      await tap('Flights')
      await tap(item)
      const panel = page.locator(dialog + '[open]')
      await expect(panel).toBeVisible()
      if (item === 'New & saved flights') await tap('Landing')
      if (item === 'Missions') await panel.locator('.choices button').first().tap()
      const list = item === 'New & saved flights' ? panel : panel.locator(scroller)
      await expect(list).toBeVisible()
      for (const [width, height] of [
        [320, 480],
        [360, 640],
        [360, 670],
        [844, 390],
        [880, 540],
        [1280, 800],
      ] as const) {
        const name = `${item} ${width}×${height}`
        await page.setViewportSize({ width, height })
        await list.evaluate((el) => el.scrollTo(0, 0))
        const top = await expectCue(panel, scroller, name)
        if (top.shown) shown++
        if (width === 320)
          await pressCue(page, list, panel.locator('.scrollCue'), browserName === 'chromium')
        await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
        expect((await expectCue(panel, scroller, name + ' end')).shown).toBe(false)
      }
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
    }
    expect(shown).toBeGreaterThan(6)
  })
})
