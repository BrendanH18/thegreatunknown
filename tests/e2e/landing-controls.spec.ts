import { expect, test, type Page } from '@playwright/test'
import { reachable } from '../m6-onboarding/view'
import { open } from './lowDetail'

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

test('landing scroll cue never shifts header buttons and hides at the bottom across phone sizes', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  const deck = page.locator('.landingDeck:visible')
  await expect(deck.locator('.ldBody')).toHaveText('Moon')
  const cue = deck.locator('.scrollHint')
  const snapshotHeader = () =>
    deck.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const controls = ['.ldFold', '.ldMark', '.ldCut', '.ldClose'].map((sel) => {
        const r = el.querySelector(sel)!.getBoundingClientRect()
        return {
          sel,
          x: Math.round(r.x * 10) / 10,
          y: Math.round(r.y * 10) / 10,
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
          inside: r.left >= box.left - 1 && r.right <= box.right + 1,
        }
      })
      return controls
    })
  for (const [width, height] of [
    [568, 320],
    [320, 480],
    [360, 640],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    await deck.evaluate((el) => {
      el.scrollTop = 0
      el.querySelector('.ldTools')!.scrollTop = 0
    })
    await expect(cue).toBeVisible()
    const atTop = await snapshotHeader()
    for (const c of atTop) expect(c.inside, `${width}x${height} ${c.sel}`).toBe(true)
    await deck.evaluate((el) => {
      const tools = el.querySelector('.ldTools')!
      const overflow = getComputedStyle(el).overflowY
      const scroller = overflow === 'auto' || overflow === 'scroll' ? el : tools
      scroller.scrollTop = scroller.scrollHeight
    })
    await expect(cue).toBeHidden()
    const atEnd = await snapshotHeader()
    expect(atEnd, `${width}x${height}`).toEqual(atTop)
  }
})
