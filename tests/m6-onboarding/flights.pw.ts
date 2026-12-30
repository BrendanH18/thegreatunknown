import { expect, test, type Locator, type Page } from '@playwright/test'
import { autosaved, savedTime } from '../e2e/flightAutosave'
import { flightStorage } from '../e2e/flightStorage'
import { advance, installClock } from '../lunar/clock'
import { opening, reachable, snap } from './view'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const guide = (page: Page) => button(page, 'Survey guide')
const menu = (page: Page) => page.getByRole('dialog', { name: 'Flight menu' })

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.addInitScript(installClock)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await expect(page.locator('#space')).toBeFocused()
  await advance(page, 8)
})

for (const [profile, width, height, touch] of [
  ['desktop', 1280, 720, false],
  ['portrait', 390, 844, true],
  ['landscape', 844, 390, true],
] as const) {
  test.describe(profile, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch })

    test('manual flight stays available before and after a saved lesson dismissal', async ({
      page,
    }) => {
      const camera = page.locator('.cycleView span')
      const power = page.locator('.thrust')
      const skip = button(page, 'Skip lesson')
      const replay = button(page, 'Replay lesson')
      // Real flight keys keep the touch drawer closed for both camera views.
      await page.keyboard.press('v')
      await page.keyboard.down('Space')
      await advance(page, 16)
      await expect(camera).toHaveText('cockpit')
      await expect(power).toHaveText('100%')
      await reachable(skip)
      await opening(page, 'first-cockpit-powered', touch)
      await page.keyboard.up('Space')
      await advance(page, 16)
      await expect(power).toHaveText('0%')
      if (touch) await skip.tap()
      else await skip.click()
      await expect(replay).toBeVisible()
      const fuel = await page.locator('.mass').innerText()
      const choose = (name: string) =>
        touch ? button(page, name).tap() : button(page, name).click()
      await choose('Flights')
      await choose('New & saved flights')
      const slot = await autosaved(page, 'sol')
      expect(slot.fuel).toBeLessThan(18000)
      expect(Math.round(slot.fuel!) + ' kg').toBe(fuel)
      await page.reload()
      await expect(page.locator('#space')).toBeFocused({ timeout: 60_000 })
      await expect(page.locator('.mass')).toHaveText(fuel)
      await reachable(replay)
      await page.keyboard.down('Space')
      await advance(page, 16)
      await expect(camera).toHaveText('chase')
      await expect(power).toHaveText('100%')
      await opening(page, 'return-chase-powered', touch)
      await page.keyboard.up('Space')
      await page.keyboard.press('v')
      await advance(page, 16)
      await expect(camera).toHaveText('cockpit')
      await expect(power).toHaveText('0%')
      await reachable(replay)
      await opening(page, 'return-cockpit-coast', touch)
    })

    test('fly freely, review advice and keep the autosave after cancelling Load', async ({
      page,
    }) => {
      const press = (node: Locator) => (touch ? node.tap() : node.click())
      const choose = (label: string) => press(button(page, label))
      const silent = button(page, 'Fly silent')
      const lesson = page.getByRole('group', { name: 'First flight lesson' })
      const start = button(page, 'Start lesson')
      const skip = button(page, 'Skip lesson')
      const controls = page.locator('.tgu .controls')
      const back = button(page, 'Return to flight')
      const load = button(page, 'Load Exploration · Earth')
      const dismiss = button(page, 'Dismiss survey guide')
      const guideBody = menu(page).locator('.sg-body')
      for (const node of [start, skip, silent, controls]) await reachable(node)
      await opening(page, 'offer', touch)
      if (profile === 'landscape') {
        // The narrower deck reserves one speaker button for both choices.
        await page.setViewportSize({ width: 480, height: 320 })
        const speaker = page.locator('.flight-sound > .soundOptions')
        for (const node of [start, skip, speaker, controls]) await reachable(node)
        await press(speaker)
        await reachable(silent)
        await snap(page, 'sound-options')
        await press(speaker)
        await page.setViewportSize({ width, height })
      }
      await press(controls)
      await reachable(page.locator('.axes button').filter({ hasText: 'Thrust' }))
      await snap(page, 'controls')
      await press(controls)
      await expect(lesson).toHaveAttribute('data-stage', 'offer')
      if (!touch) {
        await start.hover()
        await page.mouse.down()
        await page.mouse.move(width / 2, height / 2)
        await page.mouse.up()
        await expect(lesson).toHaveAttribute('data-stage', 'offer')
      }
      await press(skip)
      await expect(lesson).toHaveAttribute('data-stage', 'replay')
      await reachable(button(page, 'Replay lesson'))
      await opening(page, 'skipped', touch)
      await choose('Replay lesson')
      await expect(lesson).toHaveAttribute('data-stage', 'scan')
      await reachable(skip)
      await reachable(silent)
      await snap(page, 'active')
      await press(skip)
      // A real target change makes the mode link eligible. Return to Earth
      // to check the original advice with the lesson dismissed.
      await choose('Select target')
      await choose('Moon')
      await advance(page, 8)
      await expect
        .poll(async () => (await flightStorage(page, 'sol'))?.slot.target, { timeout: 60_000 })
        .toBe('moon')
      await choose('Select target')
      await choose('Earth')
      await advance(page, 8)
      await choose('Flights')
      await choose('New & saved flights')
      const slot = await autosaved(page, 'sol')
      expect(slot).toMatchObject({ target: 'earth', fuel: 18000 })
      await expect(guide(page)).toHaveAccessibleDescription('Scan Earth')
      await expect(guide(page)).toHaveAttribute('aria-expanded', 'false')
      for (const node of [button(page, 'Galaxy atlas'), back, guide(page), dismiss])
        await reachable(node)
      await snap(page, 'folded')
      await press(guide(page))
      await expect(guideBody).toContainText('within 1000 km')
      await expect(guideBody).toContainText('Drive needs')
      await expect(menu(page).locator('[data-guide=target]')).toHaveText('earth')
      await snap(page, 'advice')
      await guide(page).press('Escape')
      await expect(guideBody).toBeHidden()
      await expect(guide(page)).toBeFocused()
      await choose('New flight')
      await expect(guide(page)).toBeHidden()
      const seed = menu(page).getByRole('textbox', { name: 'Seed' })
      await expect(seed).toHaveAccessibleDescription(/Reroll picks a new seed/)
      await choose('Reroll seed')
      await expect(seed).toHaveValue(/^\d{1,10}$/)
      await seed.fill('42')
      await snap(page, 'modes')
      const other = menu(page).locator('[data-mode=unknown]')
      const unused = await flightStorage(page, 'unknown')
      expect(unused?.slot.digest).toBeUndefined()
      await press(other)
      await expect(page.getByRole('alertdialog')).toHaveAccessibleName(
        'Start Exploration · The Great Unknown?',
      )
      await expect(page.getByRole('alertdialog')).toContainText(
        /Seed 42.*starts a new Exploration · The Great Unknown save.*You’ll leave Exploration · Earth\. These flights save separately\./s,
      )
      await expect(button(page, 'Cancel')).toBeFocused()
      await snap(page, 'separate-saves')
      await page.keyboard.press('Escape')
      await expect(other).toBeFocused()
      expect(await flightStorage(page, 'unknown')).toEqual(unused)
      await expect(menu(page).locator('h2')).toHaveText('Exploration · Earth')
      await choose('Saved flights')
      await press(dismiss)
      await expect(guide(page)).toBeHidden()
      await expect(back).toBeFocused()
      await expect(load).toBeEnabled()
      await snap(page, 'saved')
      await press(load)
      await expect(button(page, 'Load flight')).toBeVisible()
      await choose('Cancel')
      await expect(load).toBeFocused()
      expect((await flightStorage(page, 'sol'))?.slot).toEqual(slot)
      await expect(menu(page).locator('[data-slot=sol]')).toContainText(
        await savedTime(page, 'sol'),
      )
      await press(back)
      await expect(page.locator('#space')).toBeFocused()
      await expect(page.locator('.mass')).toHaveText('18000 kg')
      await expect(lesson).toHaveAttribute('data-stage', 'replay')
      await page.reload()
      await expect(page.locator('#space')).toBeFocused({ timeout: 60_000 })
      expect((await flightStorage(page, 'unknown'))?.slot).toEqual(unused?.slot)
      expect((await flightStorage(page, 'sol'))?.slot).toEqual(slot)
    })
  })
}

test.describe('held flight control', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true })
  test('a second contact can skip the lesson without releasing thrust', async ({
    page,
    browserName,
  }) => {
    await page.locator('.controls').tap()
    const thrust = page.getByRole('button', { name: /^Thrust/ })
    const skip = button(page, 'Skip lesson')
    await reachable(thrust)
    await reachable(skip)
    const point = async (node: Locator, id: number) => {
      const box = (await node.boundingBox())!
      return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const first = await point(thrust, 1)
    const second = await point(skip, 2)
    let release
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchEnd', ...touchPoints: (typeof first)[]) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      await touch('touchStart', first)
      await touch('touchStart', first, second)
      await expect(skip).toBeVisible()
      await touch('touchEnd', second)
      release = () => touch('touchEnd', first)
    } else {
      await page.mouse.move(first.x, first.y)
      await page.mouse.down()
      await skip.tap()
      release = () => page.mouse.up()
    }
    await expect(button(page, 'Replay lesson')).toBeVisible()
    await expect(thrust).toHaveClass(/held/)
    await advance(page, 16)
    await expect(page.locator('.thrust')).toHaveText('100%')
    await expect(page.locator('.mass')).not.toHaveText('18000 kg')
    await release()
    await advance(page, 16)
    await expect(page.locator('.thrust')).toHaveText('0%')
    await expect(thrust).not.toHaveClass(/held/)
    await button(page, 'Replay lesson').press('Space')
    await expect(skip).toBeVisible()
    await skip.press('Enter')
    await expect(button(page, 'Replay lesson')).toBeVisible()
    await expect(page.locator('#space')).toBeFocused()
  })
})

test('a seeded Unknown flight receives local advice and no Earth lesson', async ({ page }) => {
  const choose = (name: string) => button(page, name).click()
  await choose('Flights')
  await choose('New & saved flights')
  await choose('New flight')
  await menu(page).getByRole('textbox', { name: 'Seed' }).fill('42')
  await menu(page).locator('[data-mode=unknown]').click()
  await choose('Start flight')
  await expect(menu(page)).toBeHidden({ timeout: 60_000 })
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.lesson')).toHaveCount(0)
  const world = await page.locator('#target-name').innerText()
  expect(world).toBe('World 1')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(menu(page).locator('.current')).toContainText('Seed 42')
  await expect(guide(page)).toContainText(world)
  await guide(page).press('Enter')
  await expect(menu(page).locator('.sg-body')).toBeVisible()
  await expect(menu(page).locator('.survey-guide')).not.toContainText(/Earth|Moon/)
  await snap(page, 'unknown')
  await choose('Dismiss survey guide')
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
})
