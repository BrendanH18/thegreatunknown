import { expect, test, type Page } from '@playwright/test'
import type { TargetView } from '../../tools/target-view/fixture'

declare global {
  interface Window {
    targetView: TargetView
  }
}

const url = 'http://127.0.0.1:5173/tools/target-view/'
const frame = (page: Page) => page.getByRole('button', { name: /^Frame target/ })
const choose = (page: Page) => page.getByRole('button', { name: 'Select target' })
const actions = (page: Page) => page.evaluate(() => window.targetView.actions)
const command = { type: 'frameTarget' }

test('Tab, Enter and Space frame once without firing flight bindings or changing the target', async ({
  page,
}) => {
  await page.goto(url + '?paused')
  await expect(frame(page)).toHaveAccessibleName('Frame target · Moon')
  await expect(frame(page)).toHaveAccessibleDescription(/camera once without turning the ship/)
  for (const key of ['Enter', 'Space']) {
    await choose(page).focus()
    await page.keyboard.press('Tab')
    await expect(frame(page)).toBeFocused()
    await page.keyboard.down(key)
    await page.keyboard.down(key)
    await page.keyboard.up(key)
    await expect(page.locator('#space')).toBeFocused()
    await expect(page.locator('.factor')).toHaveText('Paused')
    await expect(page.locator('.name')).toHaveText('Moon')
  }
  expect(await actions(page)).toEqual([command, command])
  await page.keyboard.press('v')
  expect(await actions(page)).toEqual([command, command, { type: 'cycleView' }])
})

test('picker cancellation, selection and framing are independent, including no target', async ({
  page,
}) => {
  await page.goto(url)
  const dialog = page.getByRole('dialog')
  await choose(page).click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(frame(page)).toHaveAccessibleName('Frame target · Moon')
  expect(await actions(page)).toEqual([])
  await choose(page).press('Space')
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect(frame(page)).toBeDisabled()
  await expect(page.locator('.scan')).toBeDisabled()
  await expect(page.locator('.range')).toHaveText('No target')
  await choose(page).click()
  await dialog.getByRole('button', { name: 'Earth', exact: true }).click()
  await expect(frame(page)).toHaveAccessibleName('Frame target · Earth')
  await expect(page.locator('#space')).toBeFocused()
  const selections = [
    { type: 'target', id: null },
    { type: 'target', id: 'earth' },
  ]
  expect(await actions(page)).toEqual(selections)
  await frame(page).click()
  await expect(page.locator('#space')).toBeFocused()
  expect(await actions(page)).toEqual([...selections, command])
  await page.evaluate(() => window.targetView.select(null))
  await expect(frame(page)).toBeDisabled()
})

test('a cancelled press does nothing and a mouse click releases held flight keys', async ({
  page,
}) => {
  await page.goto(url)
  await frame(page).hover()
  await page.mouse.down()
  await page.mouse.move(400, 240)
  await page.mouse.up()
  await expect(page.locator('#space')).toBeFocused()
  await frame(page).press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  expect(await actions(page)).toEqual([])
  await page.keyboard.down('Space')
  await page.keyboard.down('w')
  expect(await page.evaluate(() => window.targetView.keys())).toBe(2)
  await frame(page).click()
  await expect(page.locator('#space')).toBeFocused()
  expect(await page.evaluate(() => window.targetView.keys())).toBe(0)
  await page.keyboard.up('Space')
  await page.keyboard.up('w')
  expect(await actions(page)).toEqual([command])
})

test.describe('touch', () => {
  test.use({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true })
  test('framing releases a captured control, preserves guidance and keeps Abort available', async ({
    page,
  }) => {
    await page.goto(url + '?safe')
    await page.getByRole('button', { name: 'Controls' }).tap()
    await page.getByRole('button', { name: /^Thrust/ }).hover()
    await page.mouse.down()
    await expect(page.locator('.held')).toHaveCount(1)
    await frame(page).tap()
    await page.mouse.up()
    await expect(page.locator('#space')).toBeFocused()
    await expect(page.locator('.held')).toHaveCount(0)
    await page.evaluate(() => window.targetView.burn())
    await frame(page).tap()
    await expect(page.locator('.phase')).toHaveText('Guidance · burning')
    await choose(page).tap()
    await page.getByRole('button', { name: 'Cancel', exact: true }).tap()
    await expect(page.locator('#space')).toBeFocused()
    await page.keyboard.press('Tab')
    const abort = page.getByRole('button', { name: 'Abort burn' })
    await expect(abort).toBeFocused()
    await choose(page).tap()
    await page.getByRole('dialog').getByRole('button', { name: 'Abort burn' }).tap()
    expect(await actions(page)).toEqual([
      { type: 'control', axis: 'throttle', value: 1 },
      { type: 'control', axis: 'throttle', value: 0 },
      command,
      command,
      { type: 'abortBurn' },
    ])
  })
})
