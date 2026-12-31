import { expect, test, type Page } from '@playwright/test'
import { touchViewport } from './touch'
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

test('recentering keeps held flight keys and returns keyboard focus to the canvas', async ({
  page,
}) => {
  await page.goto(url)
  const recenter = page.getByRole('button', { name: 'Recenter camera' })
  const held = () => page.evaluate(() => window.targetView.read())
  await page.keyboard.down('Space')
  await page.keyboard.down('w')
  await recenter.click()
  expect(await held()).toMatchObject({ pitch: 1, throttle: 1 })
  await page.keyboard.press('0')
  expect(await held()).toMatchObject({ pitch: 1, throttle: 1 })
  await page.keyboard.up('w')
  await page.keyboard.up('Space')
  await recenter.press('Enter')
  await expect(page.locator('#space')).toBeFocused()
  expect(await actions(page)).toEqual(Array(3).fill({ type: 'recenter' }))
})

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

test('target choices follow shorter and reordered lists and updated discovery names', async ({
  page,
}) => {
  await page.goto(url)
  const choices = page.locator('.picker .choices button')
  await page.evaluate(() => window.targetView.replaceTargets(['earth', 'moon'], 'earth', 'Home'))
  await choose(page).click()
  await expect(choices).toHaveText(['No target', 'Home', 'Moon'])
  await expect(choices.nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.targetView.replaceTargets(['mars', 'earth'], 'mars', 'Camp'))
  await choose(page).click()
  await expect(choices).toHaveText(['No target', 'Camp', 'Earth'])
  await choices.nth(2).click()
  expect(await actions(page)).toEqual([{ type: 'target', id: 'earth' }])
})

test('a saved alias matching a neighbour keeps distinct visible and accessible targets', async ({
  page,
}) => {
  await page.goto(url)
  await page.evaluate(() => window.targetView.replaceTargets(['earth', 'moon'], 'earth', 'Moon'))
  const alias = 'Earth (alias Moon)'
  await expect(choose(page)).toHaveAccessibleDescription(alias)
  await expect(frame(page)).toHaveAccessibleName('Frame target · ' + alias)
  const picker = page.getByRole('dialog', { name: 'Select target' })
  const option = (name: string) => picker.getByRole('button', { name, exact: true })
  await choose(page).click()
  await expect(option(alias)).toHaveText(alias)
  await expect(option(alias)).toBeFocused()
  await expect(option('Moon')).toHaveText('Moon')
  await option('Moon').click()
  await expect(choose(page)).toHaveAccessibleDescription('Moon')
  await choose(page).click()
  await expect(option('Moon')).toBeFocused()
  await option(alias).press('Enter')
  await expect(choose(page)).toHaveAccessibleDescription(alias)
  expect(await actions(page)).toEqual([
    { type: 'target', id: 'moon' },
    { type: 'target', id: 'earth' },
  ])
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
  test.use(touchViewport(568, 320))
  test('recenter leaves a captured thrust control and burn guidance alone', async ({ page }) => {
    await page.goto(url + '?journeys')
    await page.evaluate(() => window.targetView.burn())
    await page.getByRole('button', { name: 'Controls' }).tap()
    await page.getByRole('button', { name: /^Thrust/ }).hover()
    await page.mouse.down()
    await page.getByRole('button', { name: 'Recenter camera' }).tap()
    await expect(page.locator('.held')).toHaveCount(1)
    await expect(page.locator('.phase')).toHaveText('Guidance · burning')
    // A quicker lift would leave Thrust its shortest burn.
    await page.waitForTimeout(100)
    await page.mouse.up()
    expect(await actions(page)).toEqual([
      { type: 'control', axis: 'throttle', value: 1 },
      { type: 'recenter' },
      { type: 'control', axis: 'throttle', value: 0 },
    ])
  })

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
