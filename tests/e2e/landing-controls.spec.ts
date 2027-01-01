import { expect, test, type Page } from '@playwright/test'
import { reachable } from '../m6-onboarding/view'
import { open } from './lowDetail'
import { expectCue, pressCue, watchPresses } from './scrollCue'
import { contacts, point } from './touch'

test.use({ hasTouch: true })

async function openControls(page: Page, landing: boolean) {
  await open(page, landing ? '/play?seed=42&body=moon&lat=0&lon=0' : undefined)
  if (landing) await expect(page.locator('.landingDeck:visible .ldBody')).toHaveText('Moon')
  await page.getByRole('button', { name: 'Controls', exact: true }).tap()
  await expect(page.locator('.axes button:visible')).toHaveCount(landing ? 14 : 16)
}

async function checkControls(page: Page, name: string) {
  if (process.env.LANDING_CAPTURE)
    await page.screenshot({
      path: `artifacts/expansion/landing/controls/${test.info().project.name}-${name}.png`,
    })
  // Sample one frame for all commands, including the corners beside other keys.
  const faults = await page.locator('.tgu:visible').evaluate((hud) => {
    const tray = hud.querySelector('section')!
    const area = hud.getBoundingClientRect()
    const blocked: string[] = []
    if (tray.scrollWidth > tray.clientWidth || tray.scrollHeight > tray.clientHeight)
      blocked.push('tray overflow')
    for (const button of hud.querySelectorAll('.axes button, .controls, .entry')) {
      if (
        hud.classList.contains('landingOpen') &&
        button.matches('[value="holds"], [value="holdDamp"]')
      )
        continue
      const { x, y, width, height, right, bottom } = button.getBoundingClientRect()
      const clear = (u: number, v: number) =>
        button.contains(document.elementFromPoint(x + u, y + v))
      if (
        width < 44 ||
        height < 44 ||
        x < area.left ||
        y < area.top ||
        right > area.right ||
        bottom > area.bottom ||
        !clear(width / 2, height / 2) ||
        ![4, width - 4].every((u) => [4, height - 4].every((v) => clear(u, v)))
      )
        blocked.push(button.textContent)
    }
    return blocked
  })
  expect(faults, name).toEqual([])
}

async function checkSound(page: Page) {
  const sound = page.getByRole('group', { name: 'Flight sound' })
  const silent = sound.getByRole('button', { name: 'Fly silent' })
  const enable = sound.getByRole('button', { name: 'Enable sound' })
  // A momentary engine command is already over by the time a tap returns.
  await page.evaluate(() => {
    document.addEventListener(
      'pointerdown',
      (event) => {
        const key = event.target instanceof Element && event.target.closest('.axes button, .ldCut')
        if (key) document.body.dataset.steered = key.textContent
      },
      true,
    )
  })
  const speaker = sound.getByRole('button', { name: /Sound options/ })
  if (await speaker.isVisible()) await speaker.tap()
  await reachable(enable)
  await reachable(silent)
  const bar = (await sound.boundingBox())!
  const tray = (await page.locator('.tgu:visible > section').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(tray.y)
  await silent.tap()
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  await reachable(speaker)
  await speaker.tap()
  await reachable(enable)
  await enable.tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await expect(page.locator('body')).not.toHaveAttribute('data-steered', /.*/)
}

test('the sound choice clears the lunar lander with Landing or Controls open', async ({
  page,
}, info) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  const sound = page.getByRole('group', { name: 'Flight sound' })
  const enable = sound.getByRole('button', { name: 'Enable sound' })
  const silent = sound.getByRole('button', { name: 'Fly silent' })
  async function checkView(name: string) {
    await reachable(enable)
    await reachable(silent)
    const warp = (await page.locator('.warp:visible').boundingBox())!
    const bar = (await sound.boundingBox())!
    await page.screenshot({ path: info.outputPath(name + '.png') })
    // On final approach the nose reaches the top quarter of this view.
    expect(bar.y).toBeGreaterThanOrEqual(warp.y + warp.height)
    expect(bar.y + bar.height).toBeLessThan(page.viewportSize()!.height / 4)
    return bar.y + bar.height
  }
  await expect(page.locator('.ldPower')).toHaveText(/1[56]\.\d%/, { timeout: 60_000 })
  await checkView('landing')
  await page.locator('.controls').tap()
  await checkControls(page, 'landing and steering')
  await checkView('both')
  // Keep the middle of the view open between the two banks of jets.
  const keys = page.locator('.axes button:visible')
  await expect(keys).toHaveCount(14)
  expect(
    await keys.evaluateAll((buttons) =>
      buttons.every((button) => {
        const { left, right } = button.getBoundingClientRect()
        return right <= innerWidth * 0.3 || left >= innerWidth * 0.7
      }),
    ),
  ).toBe(true)
  await page.getByRole('button', { name: 'Close surface flight' }).tap()
  await checkControls(page, 'steering')
  const log = page.locator('.mission')
  await expect(log).toContainText('Surface assist on')
  const bottom = await checkView('steering')
  expect((await log.boundingBox())!.y).toBeGreaterThanOrEqual(bottom)
  await expect(sound).toHaveAttribute('data-phase', 'fresh')
  await silent.tap()
  await expect(page.locator('#space')).toBeFocused()
  await sound.getByRole('button', { name: /Sound options/ }).press('Enter')
  await expect(enable).toBeFocused()
  await reachable(enable)
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(sound).toHaveAttribute('data-phase', 'silent')
})

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [1366, 768],
] as const) {
  test(`all landing commands stay reachable with sound at ${width}×${height}`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height })
    await openControls(page, true)
    await checkControls(page, 'moon-' + width)
    if (width === 320) {
      await page.setViewportSize({ width, height: 480 })
      await checkControls(page, 'moon-320-short')
    }
    await reachable(page.locator('.landingDeck:visible .ldCut'))
    if (width === 1366) await expect(page.locator('.axes kbd:visible')).toHaveCount(14)
    if (width <= 390) await checkSound(page)
  })
}

for (const [width, height] of [
  [1080, 740],
  [580, 432],
  [390, 844],
] as const) {
  test(`the open deck explains a refused warp and station request at ${width}×${height}`, async ({
    page,
  }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height })
    await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
    const deck = page.locator('.landingDeck:visible')
    await expect(deck.locator('.ldStatus')).toHaveText('Rate assist')
    const pilot = deck.locator('.ldPilot')
    await page.keyboard.press(']')
    await expect(pilot).toHaveText('Landing controls · Warp locked at 1×')
    await expect(pilot).toBeInViewport({ ratio: 0.9 })
    await page.screenshot({ path: test.info().outputPath('warp.png') })
    await page.getByRole('button', { name: 'Flights', exact: true }).click()
    await page.getByRole('button', { name: 'Space stations', exact: true }).click()
    await expect(pilot).toHaveText('Finish the landing or climb to orbit first')
    await expect(pilot).toBeInViewport({ ratio: 0.9 })
    await page.screenshot({ path: test.info().outputPath('station.png') })
    // It gives the line back to the landing.
    await expect(pilot).toHaveText('To land · choose Settle −0.5 below', { timeout: 20_000 })
  })
}

for (const landing of [false, true]) {
  const scene = landing ? 'moon' : 'orbit'
  test(`sound taps leave the engine alone with safe insets in ${scene}`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Safe-area overrides use Chromium emulation')
    test.setTimeout(90000)
    await page.setViewportSize({ width: 375, height: 812 })
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 44, bottom: 34, left: 0, right: 0 },
    })
    await openControls(page, landing)
    await expect(page.locator('.tgu:visible')).toHaveCSS('top', '44px')
    await expect(page.locator('.tgu:visible')).toHaveCSS('bottom', '34px')
    await checkControls(page, scene + '-375-safe')
    if (landing) {
      // Browser chrome can shorten the viewport while the tray stays open.
      await page.setViewportSize({ width: 375, height: 635 })
      await checkControls(page, 'moon-375-short-safe')
      await reachable(page.locator('.landingDeck:visible .ldCut'))
    }
    await checkSound(page)
    if (!landing) {
      await expect(page.locator('.thrust')).toHaveText('0%')
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
      await page.setViewportSize({ width: 320, height: 480 })
      await checkControls(page, 'orbit-320-short')
    }
  })
}

for (const sizes of [
  [
    [320, 480],
    [320, 568],
    [360, 550],
  ],
  [
    [360, 670],
    [390, 844],
    [568, 320],
  ],
  [
    [844, 390],
    [880, 540],
    [1024, 540],
  ],
  [
    [1024, 610],
    [1280, 800],
  ],
] as const)
  test(`the landing cue takes no space at ${sizes.map((size) => size.join('×')).join(', ')}`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] })
    await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
    const deck = page.locator('.landingDeck:visible')
    await expect(deck.locator('.ldBody')).toHaveText('Moon')
    const auto = deck.locator('.ldAuto')
    const header = () =>
      deck.evaluate((el) =>
        ['.ldFold', '.ldMark', '.ldCut', '.ldClose'].map((key) => {
          const { x, y, width, height } = el.querySelector(key)!.getBoundingClientRect()
          return [x, y, width, height].map((n) => Math.round(n))
        }),
      )
    const scroll = (end: boolean) =>
      deck.evaluate((el, end) => {
        for (const node of [el, el.querySelector('.ldTools')!])
          node.scrollTop = end ? node.scrollHeight : 0
      }, end)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      for (const panel of ['Rate', 'Auto']) {
        const name = `${width}×${height} ${panel}`
        if (panel === 'Auto') await auto.tap()
        await expect(auto).toHaveAttribute('aria-expanded', String(panel === 'Auto'))
        await scroll(false)
        const scroller = await deck.evaluate((el) =>
          getComputedStyle(el).overflowY === 'auto' ? '.landingDeck' : '.ldTools',
        )
        const top = await expectCue(deck, scroller, name)
        expect(top.covered, name).toEqual([])
        expect.soft(top.cramped, name).toEqual([])
        // The row of mode buttons keeps its whole height above the fold.
        if (scroller === '.ldTools')
          expect.soft(Math.min(...top.modes), name + ' mode buttons').toBeGreaterThan(43)
        if (width < 540) await reachable(auto)
        const place = await header()
        await scroll(true)
        const end = await expectCue(deck, scroller, name + ' end')
        expect(end.shown, name + ' end').toBe(false)
        expect(await header(), name).toEqual(place)
        await scroll(false)
        if (panel === 'Auto') await auto.tap()
      }
    }
  })

for (const [width, height] of [
  [390, 844],
  [844, 390],
] as const)
  test(`the landing cue turns the page without steering the ship at ${width}×${height}`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(180_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
    const deck = page.locator('.landingDeck:visible')
    const cue = deck.locator('.scrollCue')
    const tools = deck.locator('.ldTools')
    const power = deck.locator('.ldPower')
    const targets = deck.locator('.ldAxes b')
    const chromium = browserName === 'chromium'
    const turn = () => tools.evaluate((el) => el.scrollTop)
    await expect(power).toHaveText(/1[56]\.\d%/, { timeout: 60_000 })
    await deck.locator('.ldRate').tap()
    await expect(deck.locator('.ldStatus')).toHaveText('Rate assist')
    await pressCue(page, tools, cue, chromium)
    await expect(targets).toHaveText(['0.0', '0.0', '0.0'])
    await expect(deck.locator('.ldStatus')).toHaveText('Rate assist')
    await expect(power).toHaveText(/1[56]\.\d%/)

    // A double tap that reaches the end must not press what it uncovers.
    const quiet = await watchPresses(page)
    const spot = await point(cue, 1)
    await tools.evaluate((el) => (el.scrollTop = el.scrollHeight - el.clientHeight - 6))
    // Send both at once. A slow page answers one tap later than a double tap.
    await Promise.all([1, 2].map(() => page.touchscreen.tap(spot.x, spot.y)))
    await quiet()
    await expect(targets).toHaveText(['0.0', '0.0', '0.0'])
    await expect(cue).toBeHidden()

    await deck.locator('.ldLevel').tap()
    await expect(deck.locator('.ldStatus')).toHaveText('Level assist')
    const trim = await power.innerText()
    await pressCue(page, tools, cue, chromium)
    await expect(power).toHaveText(trim)

    // Hold Thrust on the keyboard, then with a pointer in the steering tray.
    await page.locator('#space').focus()
    await page.keyboard.down('Space')
    await expect(power).toHaveText('100.0%')
    await expect(cue).toBeVisible()
    await page.touchscreen.tap(spot.x, spot.y)
    await expect.poll(turn).toBeGreaterThan(20)
    await expect(page.locator('#space')).toBeFocused()
    await expect(power).toHaveText('100.0%')
    await page.keyboard.up('Space')
    await expect(power).toHaveText('0.0%')

    await page.locator('.controls').tap()
    const thrust = page.locator('.axes button[value=thrust]:visible')
    async function heldTurn(press: (at: { x: number; y: number }) => Promise<unknown>) {
      await tools.evaluate((el) => (el.scrollTop = 0))
      await page.waitForTimeout(550)
      await expect(cue).toBeVisible()
      await expect(power).toHaveText('100.0%')
      await press(await point(cue, 2))
      await expect.poll(turn).toBeGreaterThan(20)
      await expect(thrust).toHaveClass(/held/)
      await expect(power).toHaveText('100.0%')
    }
    const { x, y } = await point(thrust, 1)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await heldTurn((at) => page.touchscreen.tap(at.x, at.y))
    await page.mouse.up()
    await expect(power).toHaveText('0.0%')
    if (!chromium) return
    const touch = await contacts(page)
    const finger = await point(thrust, 1)
    await touch('touchStart', finger)
    await heldTurn(async (at) => {
      const second = { ...at, id: 2 }
      await touch('touchStart', finger, second)
      await touch('touchEnd', second)
    })
    await touch('touchEnd', finger)
    await expect(power).toHaveText('0.0%')
  })

test('the speaker and view buttons keep separate targets in short wide windows', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.getByRole('button', { name: 'Fly silent' }).tap()
  const speaker = page.getByRole('button', { name: /Sound options/ })
  const view = page.locator('.cycleView:visible')
  for (const [width, height] of [
    [844, 390],
    [1024, 480],
    [1280, 480],
    [1320, 510],
    [1320, 511],
  ] as const) {
    await page.setViewportSize({ width, height })
    await reachable(speaker)
    await reachable(view)
    const camera = await view.innerText()
    await speaker.tap()
    await expect(speaker).toHaveAttribute('aria-expanded', 'true')
    await speaker.tap()
    await expect(speaker).toHaveAttribute('aria-expanded', 'false')
    expect(await view.innerText()).toBe(camera)
  }
})
