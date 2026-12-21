import { expect, test, type Page } from '@playwright/test'
import type { LandingCommand, LandingDisplay } from '../../src/core/contracts'
import type * as Panel from '../../src/ui/landing'

declare global {
  interface Window {
    deck: ReturnType<typeof Panel.createLandingPanel>
    commands: LandingCommand[]
    display: LandingDisplay
  }
}

test.beforeEach(async ({ page }) => {
  await page.route('**/__deck', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<meta charset="UTF-8"><canvas id="space" tabindex="0"></canvas><main></main>',
    }),
  )
  await page.goto('/__deck')
  await page.evaluate(async () => {
    const file = 'landing'
    const { createLandingPanel }: typeof Panel = await import('/src/ui/' + file + '.ts')
    const axis = { x: 0, y: 1, z: 0 }
    window.display = {
      mode: 'rate',
      vertical: 0,
      east: 0,
      north: 0,
      reading: {
        bodyId: 'earth',
        name: 'Earth',
        latitude: 48.3,
        longitude: -123.1,
        eligible: true,
        hazard: '',
        slope: 1,
        tilt: 2,
        gap: 34,
        vertical: -0.51,
        east: 0.03,
        north: -0.04,
        gravity: 9.81,
        up: axis,
        eastAxis: axis,
        northAxis: axis,
      },
      active: true,
      phase: 'free',
      settling: false,
      message: '',
      throttle: 0.4,
      hover: 0.413,
      fuel: 15000,
      pace: 1,
      target: null,
      bearing: 359.96,
      distance: 43,
      canFly: true,
    }
    window.commands = []
    window.deck = createLandingPanel(document.querySelector('main')!, (command) =>
      window.commands.push(command),
    )
    window.deck.update(window.display, true)
    document.getElementById('space')!.focus()
  })
})

const publish = (page: Page, change: Partial<LandingDisplay>, visible = true) =>
  page.evaluate(
    ({ change, visible }) => {
      window.display = { ...window.display, ...change }
      window.deck.update(window.display, visible)
    },
    { change, visible },
  )
const last = (page: Page) => page.evaluate(() => window.commands.at(-1))
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true })

test('fine adjustments keep the other axes and use real downward and lateral speeds', async ({
  page,
}) => {
  await expect(page.locator('.ldMotion')).toContainText('Down0.51 m/s')
  await expect(page.locator('.ldMotion')).toContainText('Drift0.05 m/s')
  await button(page, /Settle/).tap()
  expect(await last(page)).toEqual({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await publish(page, { vertical: -0.5 })
  await button(page, 'Decrease vertical velocity').tap()
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('ArrowLeft')
  expect(await last(page)).toEqual({ type: 'rate', vertical: -0.6, east: -0.1, north: 0.1 })
  const slider = page.getByRole('slider')
  await slider.press('End')
  await button(page, /^North/).tap()
  await slider.press('Home')
  await button(page, /^Vertical/).tap()
  await slider.press('End')
  expect(await last(page)).toEqual({ type: 'rate', vertical: 10, east: 5, north: -5 })
  await slider.press('Home')
  expect(await last(page)).toMatchObject({ vertical: -10 })
  await button(page, 'Zero rates').press('Enter')
  expect(await last(page)).toEqual({ type: 'rate', vertical: 0, east: 0, north: 0 })
})

test('manual and level use fractional throttle, guidance requires an explicit selection', async ({
  page,
}) => {
  await button(page, 'Manual').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'manual' })
  await publish(page, { mode: 'manual' })
  await button(page, 'Set hover throttle').tap()
  expect(await last(page)).toEqual({ type: 'throttle', value: 0.413 })
  await page.keyboard.press('ArrowDown')
  expect(await last(page)).toEqual({ type: 'throttle', value: 0.412 })
  await button(page, 'Level').press('Enter')
  expect(await last(page)).toEqual({ type: 'mode', mode: 'level' })
  await publish(page, { mode: 'level' })
  const throttle = page.getByRole('slider', { name: 'Throttle' })
  await throttle.press('End')
  expect(await last(page)).toEqual({ type: 'throttle', value: 1 })
  await throttle.press('Home')
  expect(await last(page)).toEqual({ type: 'throttle', value: 0 })
  await button(page, /Auto/).tap()
  expect(await last(page)).toEqual({ type: 'throttle', value: 0 })
  await button(page, 'Approach').tap()
  expect(await last(page)).toEqual({ type: 'mode', mode: 'approach' })
  await publish(page, { mode: 'approach' })
  await button(page, 'To orbit').press('Enter')
  expect(await last(page)).toEqual({ type: 'mode', mode: 'ascent' })
  await publish(page, { mode: 'ascent' })
  await expect(throttle).toBeHidden()
  await button(page, 'Cut thrust').tap()
  expect(await last(page)).toEqual({ type: 'cut' })
})

test('pace resumes only once the gear is loaded and launch needs support', async ({ page }) => {
  await page.evaluate(() => {
    Object.assign(window.display.reading, { gap: 3 })
    window.deck.update(window.display, true)
  })
  await expect(button(page, /Pace/)).toBeDisabled()
  await publish(page, { phase: 'contact', mode: 'manual' })
  await expect(button(page, /Pace/)).toBeHidden()
  for (const mode of ['manual', 'rate', 'level'] as const) {
    await publish(page, { phase: 'contact', mode, settling: true })
    await expect(button(page, 'Launch')).toBeHidden()
    await button(page, /Pace/).tap()
  }
  expect(await page.evaluate(() => window.commands)).toEqual(Array(3).fill({ type: 'pace' }))
  await publish(page, { phase: 'supported', settling: false })
  await expect(button(page, 'Manual')).toBeHidden()
  await button(page, 'Launch').tap()
  expect(await last(page)).toEqual({ type: 'launch' })
})

test('a failed download keeps powered flight available and offers a retry', async ({ page }) => {
  await publish(page, { phase: 'offline', mode: 'manual' })
  await expect(page.locator('.ldWarn')).toHaveText(/climb or retry/i)
  await expect(page.locator('.ldHelp')).toContainText('Keep clear')
  await expect(page.getByRole('slider')).toBeEnabled()
  await button(page, 'Retry gear').tap()
  expect(await last(page)).toEqual({ type: 'retry' })
  await publish(page, { phase: 'free' })
  await expect(button(page, 'Retry gear')).toBeHidden()
})

test('validates signed marks, keeps drafts while reading changes, and removes the mark', async ({
  page,
}) => {
  await button(page, 'Surface mark').tap()
  const lat = page.getByLabel('Latitude °N')
  const lon = page.getByLabel('Longitude °E')
  await lat.fill(' ')
  await button(page, 'Set mark').tap()
  await expect(page.getByRole('alert')).toContainText('90')
  await lat.fill('-90')
  await lon.fill('181')
  await lon.press('Enter')
  await expect(lon).toBeFocused()
  await lon.fill('-180')
  await lon.press('ArrowUp')
  await publish(page, { pace: 4 })
  expect(await last(page)).toBeUndefined()
  await button(page, 'Set mark').tap()
  const site = { latitude: -90, longitude: -180 }
  expect(await last(page)).toEqual({ type: 'mark', site })
  await publish(page, { target: site })
  await expect(page.locator('.ldBearing')).toContainText('000° · 43.0 m')
  await button(page, 'Surface mark').tap()
  await button(page, 'Use here').tap()
  await expect(lon).toHaveValue('-123.1000000')
  await button(page, 'Remove').tap()
  expect(await last(page)).toEqual({ type: 'mark', site: null })
})

test('pausing, covering, crashing, closing and disposal leave no active steering', async ({
  page,
}) => {
  const deck = page.locator('.landingDeck')
  await publish(page, { canFly: false })
  await expect(deck.getByRole('slider')).toBeHidden()
  await page.keyboard.press('ArrowUp')
  await publish(page, { canFly: true }, false)
  await expect(deck).toBeHidden()
  await page.keyboard.press('ArrowUp')
  await publish(page, { active: false })
  await expect(deck).toBeHidden()
  await publish(page, { active: true, phase: 'crashed', message: 'Hard impact' })
  await expect(deck).toContainText('Hard impact')
  await expect(button(page, 'Cut thrust')).toBeHidden()
  await page.keyboard.press('ArrowUp')
  await button(page, 'Close surface flight').tap()
  await publish(page, { phase: 'free' })
  await page.evaluate(() => window.deck.dispose())
  await page.keyboard.press('ArrowUp')
  await expect(deck).toHaveCount(0)
  expect(await page.evaluate(() => window.commands)).toEqual([{ type: 'close' }])
})

test('compact screens keep throttle and touchdown actions reachable with a finger', async ({
  page,
}) => {
  const deck = page.locator('.landingDeck')
  const blocked = () =>
    deck.evaluate((root) =>
      Array.from(root.querySelectorAll('button,input'))
        .filter((node) => node.getClientRects().length)
        .filter((node) => {
          node.scrollIntoView({ block: 'center' })
          const { left, top, width, height } = node.getBoundingClientRect()
          if (width < 44 || height < 44) return true
          return [5, width - 5].some((x) =>
            [5, height - 5].some(
              (y) => !node.contains(document.elementFromPoint(left + x, top + y)),
            ),
          )
        })
        .map((node) => node.className || node.ariaLabel || node.textContent),
    )
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 568],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    await publish(page, { mode: 'rate' })
    await button(page, /Settle/).tap()
    await button(page, 'Zero rates').tap()
    expect(await blocked(), 'Rate ' + width).toEqual([])
    await button(page, 'Surface flight controls').tap()
    await expect(page.getByRole('slider')).toBeHidden()
    await expect(deck.locator('.ldMotion')).toBeVisible()
    await button(page, 'Surface flight controls').tap()
    await button(page, 'Level').tap()
    await publish(page, { mode: 'level' })
    await button(page, 'Set hover throttle').tap()
    await button(page, 'Increase throttle').tap()
    await button(page, 'Cut thrust').tap()
    expect(await blocked(), 'Level ' + width).toEqual([])
    await button(page, 'Surface mark').tap()
    expect(await blocked(), 'Mark ' + width).toEqual([])
    await button(page, 'Surface mark').tap()
  }
})

test('a pointer can set thrust from the rail and return straight to flight keys', async ({
  page,
}) => {
  await publish(page, { mode: 'manual' })
  const rail = page.getByRole('slider')
  const box = (await rail.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2)
  const command = await last(page)
  if (command?.type !== 'throttle') throw Error('Throttle did not respond to a pointer')
  expect(command.value).toBeGreaterThan(0.7)
  expect(command.value).toBeLessThan(0.8)
  await page.keyboard.press('ArrowUp')
  expect(await last(page)).toEqual({
    type: 'throttle',
    value: Math.round(command.value * 1000 + 1) / 1000,
  })
  await page.evaluate(() => {
    const dialog = document.createElement('dialog')
    document.body.append(dialog)
    dialog.showModal()
  })
  const previous = await page.evaluate(() => window.commands.length)
  await page.keyboard.press('ArrowDown')
  expect(await page.evaluate(() => window.commands.length)).toBe(previous)
})

test('the instrument samples at 10 Hz and surfaces mode changes and hazards immediately', async ({
  page,
}) => {
  const stats = await page.evaluate(() => {
    const clock = performance.now
    let now = clock.call(performance) + 1000
    performance.now = () => now
    const { deck, display } = window
    const count = () => deck.stats().samples
    try {
      deck.update(display, true)
      const start = count()
      now += 99
      deck.update(display, true)
      const waiting = count()
      now++
      deck.update(display, true)
      const sampled = count()
      Object.assign(display.reading, {
        hazard: 'Ocean · Move to land',
        name: '<input>',
        tilt: 8,
        east: 1,
      })
      deck.update(display, true)
      const hazard = count()
      deck.update({ ...display, mode: 'level' }, true)
      return [waiting - start, sampled - start, hazard - start, count() - start]
    } finally {
      performance.now = clock
    }
  })
  expect(stats).toEqual([0, 1, 2, 3])
  await expect(page.locator('.ldBody')).toHaveText('<input>')
  await expect(page.locator('.ldWarn')).toHaveText('Ocean · Move to land')
  await expect(page.locator('.ldMotion')).toContainText('Drift E')
  await publish(page, { phase: 'contact', fuel: 0 })
  await expect(page.locator('.ldWarn')).toHaveText('Fuel exhausted')
  await publish(page, { phase: 'fault', message: 'Gear unavailable' })
  await expect(page.locator('.ldWarn')).toHaveText('Gear unavailable')
  await expect(page.getByRole('slider')).toBeHidden()
})
