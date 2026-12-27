import { expect, test, type Page } from '@playwright/test'
import { touchViewport } from './touch'
import type { AccessFixture } from '../../tools/flight-access/fixture'
import { contrast, layout } from '../../tools/flight-access/layout'

declare global {
  interface Window {
    access: AccessFixture
  }
}

const url = 'http://127.0.0.1:5173/tools/flight-access/'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const actions = (page: Page) => page.evaluate(() => window.access.actions)
const state = (page: Page) => page.evaluate(() => window.access.state())
const options = ['New & saved flights', 'Flight journal', 'Upgrades']
const panel = (panel: string) => ({ type: 'panel', panel })
async function capture(page: Page, name: string) {
  if (!process.env.ACCESS_CAPTURE) return
  const id = test.info().project.name
  await page.screenshot({ path: `artifacts/w8/flight-access/${id}-${name}.png` })
}

async function returned(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.held')).toHaveCount(0)
  expect((await state(page)).keys).toBe(0)
}

test('two arguments and explicit false keep journeys absent and preserve remapped charts', async ({
  page,
}) => {
  for (const query of ['default', 'isolated']) {
    await page.goto(url + '?' + query + '&swap')
    await expect(page.locator('.name')).toHaveText('Home')
    await expect(page.locator('.flights')).toHaveCount(0)
    await capture(page, query)
    await button(page, 'Open map').press('Enter')
    await expect(page.locator('.choices kbd')).toHaveText(['N', 'M', 'G', 'Y'])
    await expect(page.locator('.choices button')).toHaveCount(4)
    await page.keyboard.press('s')
    await expect(page.locator('.choices button').nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await returned(page)
    await page.keyboard.press('m')
    expect(await actions(page)).toEqual([panel('system')])
  }
})

test('Flights has visible focus, a separate choice order and no new key bindings', async ({
  page,
}) => {
  await page.goto(url + '?swap')
  const flights = button(page, 'Flights')
  await expect(flights).toHaveAttribute('aria-haspopup', 'dialog')
  await expect(flights).toHaveAccessibleDescription(/saved flights, journal and upgrades/)
  await capture(page, 'enabled')
  await button(page, 'Open map').focus()
  await page.keyboard.press('Tab')
  await expect(flights).toBeFocused()
  await expect(flights).toHaveCSS('outline-style', 'solid')
  const trigger = await flights.evaluate(contrast)
  expect(trigger.text).toBeGreaterThanOrEqual(4.5)
  expect(trigger.focus).toBeGreaterThanOrEqual(3)
  expect(trigger.outline).toBeGreaterThan(0)
  await capture(page, 'focus')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  const picker = page.getByRole('dialog', { name: 'Flights', exact: true })
  await expect(picker.locator('.choices button')).toHaveText(options)
  await expect(picker.locator('kbd')).toHaveCount(0)
  await expect(button(page, options[0]!)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(button(page, 'Upgrades')).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('f')
  await expect(button(page, 'Flight journal')).toBeFocused()
  await expect(button(page, 'Flight journal')).toHaveCSS('outline-style', 'solid')
  const choice = await button(page, 'Flight journal').evaluate(contrast)
  expect(choice.text).toBeGreaterThanOrEqual(4.5)
  expect(choice.focus).toBeGreaterThanOrEqual(3)
  expect(choice.outline).toBeGreaterThan(0)
  if (process.env.ACCESS_CAPTURE) console.log('Standard', { trigger, choice })
  await capture(page, 'choices')
  await page.keyboard.press('Backquote')
  await page.keyboard.press('Escape')
  await returned(page)
  expect(await actions(page)).toEqual([])
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await flights.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('.facts')).toContainText('Earth')
  await expect(page.locator('article h3')).toHaveText('Home')
  await capture(page, 'journal')
  await page.keyboard.press('Escape')
  await returned(page)
  await flights.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Space')
  await expect(page.getByRole('region', { name: 'Ship upgrades' })).toBeVisible()
  await capture(page, 'upgrades')
  await button(page, 'Review main engine').click()
  await button(page, 'Buy upgrade').click()
  await expect(page.locator('.funds')).toHaveText('1 data · 1 resource')
  await capture(page, 'purchased')
  await page.keyboard.press('Escape')
  await returned(page)
  await button(page, 'Open map').press('Enter')
  await expect(page.locator('.choices kbd')).toHaveText(['N', 'M', 'G', 'Y'])
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await button(page, 'Open map').press('Enter')
  await page.keyboard.press('a')
  await expect(page.locator('.choices button:focus')).toHaveText('AutopilotY')
  await page.keyboard.press('Enter')
  expect(await actions(page)).toEqual([
    { type: 'cycleView' },
    panel('codex'),
    panel('flight'),
    panel('upgrades'),
    { type: 'upgrade', item: 'engine' },
    panel('flight'),
    panel('galaxy'),
    panel('autopilot'),
  ])
})

test('the same HUD follows a renamed, new and restored Sol journal with debug available', async ({
  page,
}) => {
  await page.goto(url)
  async function checkTarget(name: string) {
    await returned(page)
    await expect(page.locator('.name')).toHaveText(name)
    await expect(button(page, 'Frame target · ' + name)).toBeEnabled()
    await button(page, 'Select target').click()
    await expect(page.locator('[aria-current]')).toHaveText(name)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backquote')
    expect((await state(page)).debug?.hud?.samples).toBeGreaterThan(0)
    await page.keyboard.press('Backquote')
    expect((await state(page)).debug).toBeNull()
  }
  async function openMenu() {
    await button(page, 'Flights').press('Enter')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Return to flight')).toBeFocused()
  }
  await button(page, 'Flights').click()
  await button(page, 'Flight journal').click()
  await button(page, 'Rename').click()
  await page.getByLabel('New alias').fill('Harbor')
  await button(page, 'Apply alias').click()
  await page.keyboard.press('Escape')
  await checkTarget('Harbor')
  await openMenu()
  await capture(page, 'menu')
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill('18')
  await page.getByRole('button', { name: /^Earth\b/ }).click()
  await button(page, 'Start flight').click()
  await checkTarget('Earth')
  await expect(page.locator('.scan span')).toHaveText('Scan')
  await capture(page, 'new')
  await openMenu()
  await button(page, 'Load Exploration · Earth').click()
  await button(page, 'Load flight').click()
  await checkTarget('Home')
  await expect(page.locator('.scan span')).toHaveText('Inspect')
  await capture(page, 'restored')
  expect(await actions(page)).toEqual([
    panel('codex'),
    { type: 'rename', id: 'earth', name: 'Harbor' },
    panel('flight'),
    { type: 'debug' },
    { type: 'debug' },
    panel('menu'),
    { type: 'new', mode: 'sol', seed: 18 },
    { type: 'debug' },
    { type: 'debug' },
    panel('menu'),
    { type: 'resumeVoyage', mode: 'sol' },
    { type: 'debug' },
    { type: 'debug' },
  ])
})

test('a cancelled press and a dismissed menu release W1 keys without a command', async ({
  page,
}) => {
  await page.goto(url)
  const flights = button(page, 'Flights')
  await flights.hover()
  for (const cancel of [true, false]) {
    await page.keyboard.down('Space')
    await page.keyboard.down('w')
    expect((await state(page)).keys).toBe(2)
    if (cancel) {
      await page.mouse.down()
      await page.mouse.move(400, 240)
      await page.mouse.up()
    } else {
      await flights.click()
      await button(page, 'Cancel').click()
    }
    await returned(page)
    await page.keyboard.up('Space')
    await page.keyboard.up('w')
  }
  expect(await actions(page)).toEqual([])
})

test('Flights clears the live instruments and burn controls through narrow layouts', async ({
  page,
}) => {
  const baseline = new Map<string, ReturnType<typeof layout>>()
  const sizes = [
    [320, 568],
    [371, 670],
    [390, 844],
    [430, 932],
    [471, 710],
    [551, 360],
    [568, 320],
    [760, 510],
    [761, 720],
    [768, 1024],
    [844, 390],
    [1081, 720],
    [1440, 900],
  ] as const
  for (const kind of ['default', 'enabled']) {
    await page.goto(url + '?' + kind)
    await expect(page.locator('.name')).toHaveText('Home')
    const perf = await page.evaluate(() => window.access.measure())
    expect(Number(perf.after) - Number(perf.before)).toBeLessThanOrEqual(1)
    if (process.env.ACCESS_CAPTURE) console.log(kind, perf)
    for (const mode of ['flight', 'tray', 'guidance-tray', 'guidance']) {
      if (mode === 'tray' || mode === 'guidance') await button(page, 'Controls').click()
      if (mode === 'guidance-tray') await page.evaluate(() => window.access.burn())
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height })
        await expect(page.getByRole('button', { name: /^Thrust/ })).toBeVisible({
          visible: mode.endsWith('tray'),
        })
        const result = await page.evaluate(layout)
        const key = mode + '-' + width
        if (kind === 'default') baseline.set(key, result)
        else {
          const before = baseline.get(key)!
          expect(result.instruments, key).toEqual(before.instruments)
          expect(result.issues, key).toEqual([])
        }
        if (process.env.ACCESS_CAPTURE && result.issues.length)
          console.log(kind, key, result.issues)
        if ((width === 390 || width === 844) && (mode === 'flight' || mode === 'guidance-tray'))
          await capture(page, kind + '-' + key)
        if (width === 568 && mode === 'guidance') await capture(page, kind + '-' + key)
      }
    }
  }
})

test('the layout check distinguishes touching warp controls from a fractional overlap', async ({
  page,
}) => {
  await page.setViewportSize({ width: 761, height: 720 })
  await page.goto(url + '?enabled')
  await expect(page.locator('.name')).toHaveText('Home')
  expect((await page.evaluate(layout)).issues).toEqual([])
  await page.locator('.warp div').evaluate((el) => {
    el.style.transform = 'translateX(-0.125px)'
  })
  expect((await page.evaluate(layout)).issues).toContainEqual(
    expect.stringMatching(/ overlaps slower$/),
  )
})

test.describe('touch access', () => {
  test.use(touchViewport(320, 568))
  test('mixed-pointer thrust, rotation, guidance and Abort stay independent of navigation', async ({
    page,
  }) => {
    await page.goto(url + '?safe')
    await expect(page.locator('.tgu')).toHaveClass(/safe/)
    const safe = await button(page, 'Flights').evaluate(contrast)
    expect(safe.text).toBeGreaterThanOrEqual(4.5)
    if (process.env.ACCESS_CAPTURE) console.log('Colorblind', safe)
    await capture(page, 'phone')
    const flights = button(page, 'Flights')
    await button(page, 'Controls').tap()
    await page.getByRole('button', { name: /^Thrust/ }).hover()
    await page.mouse.down()
    await expect(page.locator('.held')).toHaveCount(1)
    await flights.tap()
    await page.mouse.up()
    await expect(page.locator('.held')).toHaveCount(0)
    await expect(page.locator('.controls')).toHaveAttribute('aria-expanded', 'false')
    await capture(page, 'phone-choices')
    await page.setViewportSize({ width: 568, height: 320 })
    await page.keyboard.press('Escape')
    await returned(page)
    await page.evaluate(() => window.access.burn())
    await button(page, 'Controls').tap()
    await capture(page, 'landscape-tray')
    await page.setViewportSize({ width: 320, height: 568 })
    await expect(button(page, 'Abort burn')).toBeInViewport({ ratio: 1 })
    await capture(page, 'phone-tray')
    await flights.tap()
    const picker = page.getByRole('dialog')
    await expect(picker.locator('.phase')).toHaveText('Guidance · burning')
    await page.setViewportSize({ width: 568, height: 320 })
    await expect(picker.getByText('Abort burn')).toBeInViewport({ ratio: 1 })
    await capture(page, 'landscape-burn')
    await button(page, 'Abort burn').tap()
    await returned(page)
    await flights.tap()
    await button(page, 'Flight journal').tap()
    await expect(page.locator('.results')).toContainText('Home')
    await button(page, 'Return to flight').tap()
    await button(page, 'Change view · chase').tap()
    await expect(page.locator('.cycleView span')).toHaveText('cockpit')
    await flights.tap()
    await button(page, 'Upgrades').tap()
    await expect(page.locator('.offers')).toBeVisible()
    await button(page, 'Return to flight').tap()
    await flights.tap()
    await button(page, 'New & saved flights').tap()
    await button(page, 'Return to flight').tap()
    await returned(page)
    expect(await actions(page)).toEqual([
      { type: 'control', axis: 'throttle', value: 1 },
      { type: 'control', axis: 'throttle', value: 0 },
      { type: 'abortBurn' },
      panel('codex'),
      panel('flight'),
      { type: 'cycleView' },
      panel('upgrades'),
      panel('flight'),
      panel('menu'),
      panel('flight'),
    ])
  })
})
