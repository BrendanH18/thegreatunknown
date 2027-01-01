import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { layout } from '../../tools/compact-flight/layout'
import { advance, installClock } from '../lunar/clock'
import { lowDetail, open } from './lowDetail'
import { returnToControls } from './flightFocus'
import { flightStorage } from './flightStorage'
import { resume } from './resumeGuest'
import { contacts, point } from './touch'

async function checkTray(page: Page, keyboard: boolean) {
  const tray = page.getByRole('region', { name: 'Flight controls' })
  await expect(tray.getByRole('button')).toHaveCount(16)
  await expect(tray.locator('kbd:visible')).toHaveCount(keyboard ? 15 : 0)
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
        !node.matches('.cockpit .detail.insetReadings') &&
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
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.down('Space')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await page.keyboard.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('1×')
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
  await expect(page.locator('#space')).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.axes .held')).toHaveCount(0)
  await expect(page.locator('.thrust')).toHaveText('0%')
})

test('keyboard navigation skips an unavailable target and keeps Space local to focused buttons', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:5173/tools/target-view/')
  await expect(page.locator('#space')).toBeFocused()
  await page.evaluate(() => window.targetView.select(null))
  const toggle = page.locator('.controls')
  await toggle.press('Space')
  await expect(toggle).toBeFocused()
  await page.getByRole('button', { name: 'Heading holds' }).press('Enter')
  const picker = page.getByRole('dialog', { name: 'Heading holds' })
  await expect(picker.getByText('Face target')).toBeDisabled()
  await page.keyboard.press('End')
  await expect(picker.getByText(/Retrograde/)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#space')).toBeFocused()
  await toggle.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toBeFocused()
  expect(await page.evaluate(() => window.targetView.actions)).toEqual([
    { type: 'hold', hold: 'retrograde' },
  ])
})

test.describe('touch tray', () => {
  test.use({ hasTouch: true })

  async function armWithControls(page: Page) {
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Maps').tap()
    await page.getByRole('button', { name: /^Orbit/ }).tap()
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    await chart.locator('[name=prograde]').fill('20')
    await button('Add burn').tap()
    await button('Execute next burn').tap()
    await button('Controls').tap()
    await expect(page.locator('.guidance .remaining')).toHaveText('20.00 m/s')
  }

  async function pausedLayout(page: Page) {
    await expect(page.locator('.tgu .pause')).toHaveAccessibleName('Resume')
    const result = await page.evaluate(layout)
    // Sound and credits can scroll below the paused flight. Inside
    // the flight, no key or summary may cover a figure or a message.
    expect(result.issues.filter((issue) => issue.includes(' / '))).toEqual([])
    return result
  }

  test('paused chase keeps the timer and takeover notice clear of the steering summary', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 568 })
    await open(page, '/play?mode=unknown&galaxy=42')
    await armWithControls(page)
    const pause = page.locator('.tgu .pause')
    await pause.tap()
    await expect(page.locator('.guidance .remaining')).toBeVisible()
    await expect(page.locator('.traySummary')).toBeVisible()
    await pausedLayout(page)
    await page.setViewportSize({ width: 375, height: 667 })
    await pausedLayout(page)
    await page.setViewportSize({ width: 320, height: 568 })
    await pause.tap()
    await expect(pause).toHaveAccessibleName('Pause')
    await page.getByRole('button', { name: /Pitch ↑/ }).tap()
    await pause.tap()
    await expect(page.locator('.objective')).toContainText('Burn aborted by pilot')
    await expect(page.locator('.objective')).toBeVisible()
    await pausedLayout(page)
    await page.setViewportSize({ width: 375, height: 553 })
    await pausedLayout(page)
  })

  test('cockpit sound stays separate from Abort and steering takes over in place', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 480 })
    await open(page, '/play?mode=unknown&galaxy=42')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.locator('.cycleView').tap()
    await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
    await armWithControls(page)
    await checkTray(page, false)
    const readings = page.locator('.detail dl')
    await expect(readings).toBeVisible()
    await expect(readings.locator('dt')).toHaveText(['Pe', 'Heat', 'Δv'])
    await expect(readings.locator('dd')).toHaveText(['400.0 km', '0%', /^\d\.\d{3} km\/s$/])

    const pause = page.locator('.tgu .pause')
    const pausedTray = async () => {
      await expect(readings).toBeVisible()
      const result = await pausedLayout(page)
      expect((await readings.boundingBox())!.y).toBeGreaterThan(result.reticle.bottom)
    }
    await pause.tap()
    await expect(pause).toHaveAccessibleName('Resume')
    for (const [width, height] of [
      [320, 480],
      [320, 568],
      [375, 667],
      [375, 750],
    ] as const) {
      await page.setViewportSize({ width, height })
      await pausedTray()
    }
    await page.setViewportSize({ width: 320, height: 480 })
    await pause.tap()
    await expect(pause).toHaveAccessibleName('Pause')

    const speaker = page.locator('.flight-sound .soundOptions')
    const spot = (await speaker.boundingBox())!
    await speaker.tap()
    await expect(button('Fly silent')).toBeVisible()
    await expect(button('Enable sound')).toBeVisible()
    expect((await page.evaluate(layout)).issues).toEqual([])
    await page.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2)
    await expect(speaker).toHaveAttribute('aria-expanded', 'false')
    await expect(button('Abort burn')).toBeVisible()

    for (const [width, height] of [
      [320, 480],
      [375, 520],
      [320, 568],
      [360, 640],
    ] as const) {
      await page.setViewportSize({ width, height })
      if (height < 640) await expect(readings).toBeVisible()
      else await expect(page.locator('.traySummary')).toBeVisible()
      const result = await page.evaluate(layout)
      expect(result.issues).toEqual([])
      const detail = (await page.locator('.detail').boundingBox())!
      expect(detail.y).toBeGreaterThan(result.reticle.bottom)
    }
    await page.setViewportSize({ width: 320, height: 480 })
    const keys = page.locator('.axes button')
    const positions = () =>
      keys.evaluateAll((buttons) => buttons.map((key) => key.getBoundingClientRect().toJSON()))
    const before = await positions()
    await page.getByRole('button', { name: /Pitch ↑/ }).tap()
    await expect(page.locator('.guidance')).toBeHidden()
    await expect(page.locator('.state small:last-child')).toHaveText('manual')
    expect(await positions()).toEqual(before)
    await expect(readings).toBeVisible()
    await pause.tap()
    await expect(pause).toHaveAccessibleName('Resume')
    await pausedTray()
    await pause.tap()
    await expect(pause).toHaveAccessibleName('Pause')
    await button('Controls').tap()
    await expect(readings).toBeHidden()
    await button('Controls').tap()
    await expect(readings).toBeVisible()
    await page.locator('.cycleView').tap()
    await expect(page.locator('.tgu')).not.toHaveClass(/cockpit/)
    await expect(readings).toBeHidden()
    await checkTray(page, false)
  })

  test('stop rotation and change holds without losing the tray or the next flight key', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 568 })
    await open(page)
    const canvas = page.locator('#space')
    const tray = page.getByRole('region', { name: 'Flight controls' })
    const status = page.locator('.state small:last-child')
    const stop = tray.getByRole('button', { name: /Stop rotation/ })
    const holds = tray.getByRole('button', { name: 'Heading holds' })
    const dialog = page.getByRole('dialog', { name: 'Heading holds' })
    await page.locator('.controls').tap()
    await tray.getByRole('button', { name: /Pitch ↑/ }).tap()
    await expect(status).toHaveText('manual')
    await stop.tap()
    await expect(status).toHaveText('damp')
    await expect(stop).toHaveAttribute('aria-pressed', 'true')
    await page.locator('.recenter').tap()
    await expect(tray).toBeVisible()
    await page.locator('.frameTarget').tap()
    await expect(tray).toBeVisible()
    await holds.tap()
    await expect(dialog.locator('[aria-current]')).toContainText('Damp')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(tray).toBeVisible()
    await expect(canvas).toBeFocused()
    await page.setViewportSize({ width: 480, height: 320 })
    for (const [name, expected] of [
      [/Prograde/, 'prograde'],
      [/Retrograde/, 'retrograde'],
      [/Face target/, 'target'],
      [/Manual/, 'manual'],
    ] as const) {
      await holds.tap()
      await expect(dialog.getByText('Face target')).toBeInViewport({ ratio: 1 })
      await dialog.getByRole('button', { name }).tap()
      await expect(canvas).toBeFocused()
      await expect(status).toHaveText(expected)
      await expect(stop).toHaveAttribute('aria-pressed', 'false')
    }
    await holds.press('Space')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(status).toHaveText('damp')
    await page.keyboard.press('Escape')
    await expect(tray).toBeHidden()
    await expect(canvas).toBeFocused()
    await expect(page.locator('.thrust')).toHaveText('0%')
  })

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
    // Short screens move the engine keys alongside the optional sound row.
    await page.locator('.tgu').evaluate((hud) => (hud.style.inset = '0'))
    for (const [width, height] of [
      [320, 430],
      [360, 400],
      [390, 320],
      [438, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      expect((await page.evaluate(layout)).issues, String(width)).toEqual([])
    }
  })
})

// The flight starts on the pilot's own layout, with one idle standard pad.
async function openWith(page: Page, bindings: Record<string, string>, url = '/play?mode=sol') {
  await page.addInitScript((bindings) => {
    const settings = { preset: 'low', scale: 0.5, bindings }
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify(settings))
    const pad = {
      id: 'simulated',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  }, bindings)
  await page.goto(url)
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
}

test('steering with the mouse leaves Cut, the view key, a held throttle and the pad working', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await openWith(page, {})
  const gauge = page.locator('.thrust')
  const thrust = page.getByRole('button', { name: /^Thrust/ })
  const pitch = page.getByRole('button', { name: /^Pitch ↑/ })
  const lit = page.locator('.axes .held')
  const keys = page.keyboard
  await page.locator('.controls').click()
  await thrust.hover()
  await page.mouse.down()
  await expect(gauge).toHaveText('100%')
  await keys.press('v')
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await expect(gauge).toHaveText('100%')
  await keys.press('x')
  await expect(gauge).toHaveText('0%')
  await expect(lit).toHaveCount(0)
  await page.mouse.up()
  await expect(gauge).toHaveText('0%')

  await keys.down('Space')
  await expect(gauge).toHaveText('100%')
  await pitch.hover()
  await page.mouse.down()
  await expect(pitch).toHaveClass(/held/)
  await expect(gauge).toHaveText('100%')
  await page.mouse.up()
  await expect(lit).toHaveCount(0)
  const fuel = await page.locator('.mass').innerText()
  await expect(page.locator('.mass')).not.toHaveText(fuel)
  await expect(gauge).toHaveText('100%')
  await keys.up('Space')
  await expect(gauge).toHaveText('0%')

  // A keyboard pilot still works the focused button, and can still cut.
  for (const key of ['Space', 'Enter']) {
    await thrust.focus()
    await keys.down(key)
    await expect(thrust).toHaveClass(/held/)
    await expect(gauge).toHaveText('100%')
    await keys.press(key === 'Space' ? 'x' : 'Shift+X')
    await expect(gauge).toHaveText('0%')
    await expect(lit).toHaveCount(0)
    await expect(thrust).toBeFocused()
    await keys.up(key)
  }

  await thrust.hover()
  await page.mouse.down()
  await expect(gauge).toHaveText('100%')
  await page.evaluate(() => {
    Object.assign(navigator.getGamepads()[0]!.buttons[9]!, { value: 1, pressed: true })
  })
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(lit).toHaveCount(0)
  await page.mouse.up()
})

test('Cut on Escape stops an armed burn before it closes anything', async ({ page }) => {
  test.setTimeout(120_000)
  // Hold the countdown still while the pilot moves between controls.
  await page.addInitScript(installClock)
  await openWith(page, { cut: 'Escape', pause: 'KeyX' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const tray = page.getByRole('region', { name: 'Flight controls' })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const guidance = page.locator('.guidance')
  for (const from of ['canvas', 'steering', 'toggle', 'sound']) {
    await page.locator('#space').focus()
    await page.keyboard.press('m')
    if (from === 'canvas') {
      await chart.locator('[name=time]').fill('600')
      await chart.locator('[name=prograde]').fill('20')
      await button('Add burn').click()
    }
    await chart.locator('.execute').click()
    await expect(guidance).toBeVisible()
    await advance(page, 8)
    await page.locator('.controls').click()
    await expect(tray).toBeVisible()
    await expect(page.locator('.axes [value=cut] kbd')).toHaveText('Escape')
    if (from === 'steering') await page.locator('.axes [value=pitchUp]').focus()
    if (from === 'toggle') await page.locator('.controls').focus()
    if (from === 'sound') {
      const speaker = page.getByRole('button', { name: /Sound options/ })
      await speaker.click()
      await expect(speaker).toHaveAttribute('aria-expanded', 'true')
    }
    await page.keyboard.press('Escape')
    await expect(guidance, from).toBeHidden()
    await expect(page.locator('.objective')).toContainText('Burn aborted')
    await expect(tray).toBeVisible()
    await page.locator('.controls').click()
  }
  await page.keyboard.press('x')
  await expect(page.locator('.factor')).toHaveText('Paused')
})

test.describe('two contacts', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('Pause, view and warp each act once beside a held Thrust', async ({ page, browserName }) => {
    await page.goto('http://127.0.0.1:5173/tools/target-view/')
    await expect(page.locator('#space')).toBeFocused()
    await page.locator('.controls').tap()
    const thrust = page.getByRole('button', { name: /^Thrust/ })
    const first = await point(thrust, 1)
    const touch = browserName === 'chromium' ? await contacts(page) : undefined
    if (touch) await touch('touchStart', first)
    else {
      await page.mouse.move(first.x, first.y)
      await page.mouse.down()
    }
    await expect(thrust).toHaveClass(/held/)
    // The still scene stays at 1×, where Slower has nothing to do.
    await page.locator('.slower').evaluate((node: HTMLButtonElement) => (node.disabled = false))
    const names = ['pause', 'cycleView', 'slower', 'faster']
    for (const type of names) {
      const target = page.locator('.' + type)
      if (touch) {
        const second = await point(target, 2)
        // Sliding off is a change of mind.
        await touch('touchStart', first, second)
        await touch('touchMove', first, { ...second, y: second.y + 200 })
        await touch('touchEnd', { ...second, y: second.y + 200 })
        await touch('touchStart', first, second)
        await touch('touchEnd', second)
      } else await target.tap()
    }
    await expect(thrust).toHaveClass(/held/)
    if (touch) await touch('touchEnd', first)
    else await page.mouse.up()
    // A lone tap, a click and a key press are still one command each.
    for (const type of names) {
      const target = page.locator('.' + type)
      await target.tap()
      await target.click()
      await target.press('Enter')
      await expect(target).toBeFocused()
      await target.press('Space')
      await expect(target).toBeFocused()
    }
    const thrustTo = (value: number) => ({ type: 'control', axis: 'throttle', value })
    expect(await page.evaluate(() => window.targetView.actions)).toEqual([
      thrustTo(1),
      ...names.map((type) => ({ type })),
      thrustTo(0),
      ...names.flatMap((type) => Array.from({ length: 4 }, () => ({ type }))),
    ])
  })

  test('a second finger pauses the real flight and leaves nothing running', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Simultaneous contacts require Chromium CDP')
    test.setTimeout(120_000)
    await open(page)
    await page.locator('.controls').tap()
    const first = await point(page.getByRole('button', { name: /^Thrust/ }), 1)
    const touch = await contacts(page)
    const gauge = page.locator('.thrust')
    await touch('touchStart', first)
    await expect(gauge).toHaveText('100%')
    const view = await point(page.locator('.cycleView'), 2)
    await touch('touchStart', first, view)
    await touch('touchEnd', view)
    await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
    await expect(gauge).toHaveText('100%')
    const pause = await point(page.locator('.tgu .pause'), 2)
    await touch('touchStart', first, pause)
    await touch('touchEnd', pause)
    await expect(page.locator('.factor')).toHaveText('Paused')
    await touch('touchEnd', first)
    await page.locator('.tgu .pause').tap()
    await expect(page.locator('.factor')).toHaveText('1×')
    await expect(gauge).toHaveText('0%')
    await expect(page.locator('.axes .held')).toHaveCount(0)
  })
})

test.describe('quick taps', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  /** Records when Thrust lights and goes out, by the page's own clock. */
  const watch = (page: Page) =>
    page.locator('.axes [value=thrust]').evaluate((node) => {
      const log: number[] = []
      let lit = false
      new MutationObserver(() => {
        if (lit === node.classList.contains('held')) return
        lit = !lit
        log.push(performance.now())
      }).observe(node, { attributeFilter: ['class'] })
      Object.assign(window, { lamp: log })
    })
  const spans = (page: Page) =>
    page.evaluate(() => {
      const { lamp } = window as unknown as { lamp: number[] }
      return lamp.flatMap((t, i) => (i % 2 ? [t - lamp[i - 1]!] : []))
    })

  test('a tap on Thrust burns briefly and uses fuel', async ({ page }) => {
    test.setTimeout(120_000)
    // The flight services input between slow frames only on the native timeline.
    await open(page)
    await page.locator('.controls').tap()
    const thrust = page.getByRole('button', { name: /^Thrust/ })
    const gauge = page.locator('.thrust')
    const lit = page.locator('.axes .held')
    const fuel = async () => Number((await flightStorage(page, 'sol'))?.slot.fuel ?? NaN)
    await watch(page)
    await thrust.tap()
    await expect(lit).toHaveCount(0)
    await expect(gauge).toHaveText('0%')
    await expect.poll(fuel, { timeout: 30_000 }).toBeLessThan(18000)
    expect(await spans(page)).toHaveLength(1)
    expect((await spans(page))[0]).toBeGreaterThan(80)
  })

  test('fast taps on Thrust do not add up', async ({ page }) => {
    test.setTimeout(120_000)
    await page.clock.install()
    await open(page)
    await page.locator('.controls').tap()
    const thrust = page.getByRole('button', { name: /^Thrust/ })
    const lit = page.locator('.axes .held')
    await watch(page)
    // Freeze time for the synthetic burst so a busy renderer cannot delay
    // the release timer. Ten presses should still produce one 100 ms pulse.
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 5_000))
    await thrust.evaluate((node) => {
      node.setPointerCapture = () => {}
      const send = (type: string) =>
        node.dispatchEvent(new PointerEvent(type, { pointerId: 7, bubbles: true }))
      for (let i = 0; i < 10; i++) {
        send('pointerdown')
        send('pointerup')
      }
    })
    await page.clock.runFor(99)
    await expect(lit).toHaveCount(1)
    await page.clock.runFor(1)
    await expect(lit).toHaveCount(0)
    expect(await spans(page)).toEqual([100])
    await page.clock.resume()
    await expect(page.locator('.thrust')).toHaveText('0%')
  })

  const lunar = '/play?seed=1&body=moon&lat=15&lon=112'

  test('a tap on Thrust in an assisted descent changes nothing and the ship still lands', async ({
    page,
  }, info) => {
    test.setTimeout(240_000)
    await page.addInitScript(installClock)
    await open(page, lunar)
    const deck = page.locator('.landingDeck:visible')
    const status = deck.locator('.ldStatus')
    const thrust = page.locator('.axes [value=thrust]')
    await advance(page, 60)
    await page.locator('.controls').tap()
    await advance(page, 16)
    const { height } = (await thrust.boundingBox())!
    await deck.locator('.ldSettle').tap()
    await advance(page, 120)
    expect(Number(await deck.locator('.ldMotion b').first().innerText())).toBeGreaterThan(20)
    // Tap while the ship is moving, by finger and by switch.
    const flying = advance(page, 240)
    await thrust.tap()
    await expect(thrust).toContainText('Hold to thrust')
    expect((await thrust.boundingBox())!.height).toBe(height)
    const fits = (node: Element) =>
      node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1
    expect(await thrust.evaluate(fits)).toBe(true)
    await page.screenshot({ path: info.outputPath('hold.png') })
    await flying
    await expect(status).toHaveText('Rate assist')
    await thrust.evaluate((node: HTMLButtonElement) => node.click())
    await expect(thrust).toContainText('Rate on, use Zero rates')
    expect(await thrust.evaluate(fits)).toBe(true)
    await advance(page, 60)
    await expect(page.locator('.axes .held')).toHaveCount(0)
    await expect(status).toHaveText('Rate assist')
    await expect(deck.locator('.ldPower')).toHaveText(/1[56]\.\d%/)
    await deck.locator('.ldPace').tap()
    const launch = page.getByRole('button', { name: 'Launch', exact: true })
    for (let i = 0; i < 60 && !(await launch.isVisible()); i++) await advance(page, 120)
    await expect(launch).toBeVisible()
    await page.screenshot({ path: info.outputPath('landed.png') })
  })

  for (const mode of ['Level', 'Rate', 'Approach', 'To orbit', 'Descend and hover']) {
    test(`${mode} outlasts a tap on Thrust and yields to a hold`, async ({ page }) => {
      test.setTimeout(120_000)
      await page.addInitScript(installClock)
      const descend = mode === 'Descend and hover'
      if (descend) {
        await lowDetail(page)
        const saved = readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8')
        const record = JSON.parse(saved) as FlightRecord
        // A round orbit 40 km up, low enough for the autopilot to land from.
        const { ship } = record.voyage.snapshot
        const { position, velocity } = ship
        ship.fuel = 18_000
        position.x = 1_777_400
        Object.assign(velocity, { x: 0, y: 1661 })
        await resume(page, record)
      } else await open(page, lunar)
      const deck = page.locator('.landingDeck:visible')
      const button = (name: string) => deck.getByRole('button', { name, exact: true })
      const thrust = page.locator('.axes [value=thrust]')
      const gauge = page.locator('.thrust')
      const dialog = page.getByRole('dialog', { name: 'Autopilot' })
      const running = page.locator('.guidance')
      await advance(page, 60)
      if (descend) {
        await page.keyboard.press('y')
        await dialog.getByRole('radio', { name: mode }).click()
        await dialog.getByRole('spinbutton').fill('250')
        await dialog.getByRole('button', { name: 'Engage' }).click()
      } else {
        if (mode === 'Approach' || mode === 'To orbit') await deck.locator('.ldAuto').tap()
        await button(mode).tap()
      }
      await advance(page, 60)
      const flown = () => (descend ? running.isVisible() : deck.locator('.ldStatus').innerText())
      const before = await flown()
      expect(before).toBeTruthy()
      expect(before).not.toBe('Manual')
      await page.locator('.controls').tap()
      await advance(page, 16)
      await thrust.tap()
      await expect(thrust).toContainText('Hold to thrust')
      await advance(page, 60)
      expect(await flown()).toBe(before)
      await thrust.hover()
      await page.mouse.down()
      await page.waitForTimeout(400)
      await advance(page, 8)
      await expect(gauge).toHaveText('100%')
      if (descend) await expect(running).toBeHidden()
      else await expect(deck.locator('.ldStatus')).toHaveText('Manual')
      await page.mouse.up()
      await advance(page, 8)
      await expect(gauge).toHaveText('0%')
      // Manual answers at once. A quick tap still asks for a hold down here.
      const lit = await thrust.evaluate((node) => {
        node.setPointerCapture = () => {}
        const send = (type: string) =>
          node.dispatchEvent(new PointerEvent(type, { pointerId: 7, bubbles: true }))
        send('pointerdown')
        const now = node.classList.contains('held')
        send('pointerup')
        return now
      })
      expect(lit).toBe(true)
    })
  }

  test('advice on Thrust goes out as soon as someone else flies', async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript(installClock)
    await open(page, lunar)
    const deck = page.locator('.landingDeck:visible')
    const thrust = page.locator('.axes [value=thrust]')
    await advance(page, 60)
    await page.locator('.controls').tap()
    await advance(page, 16)
    // Send every step in one go, well within the 2.5 s the advice may stay.
    const labels = await page.evaluate(async () => {
      const button = document.querySelector<HTMLButtonElement>('.axes [value=thrust]')!
      const found = [button.innerText]
      button.click()
      found.push(button.innerText)
      document.querySelector<HTMLButtonElement>('.ldManual')!.click()
      await new Promise((done) => setTimeout(done, 200))
      found.push(button.innerText)
      return found
    })
    expect(labels.map((label) => label.split('\n')[0])).toEqual([
      'Thrust',
      'Rate stays on',
      'Thrust',
    ])
    await expect(deck.locator('.ldStatus')).toHaveText('Manual')
    // Manual keeps the hover throttle, so a switch still changes nothing.
    await expect(deck.locator('.ldPower')).toHaveText(/1[56]\.\d%/)
    await thrust.evaluate((node: HTMLButtonElement) => node.click())
    await expect(thrust).toContainText('Throttle stays set')
    await page.locator('.axes [value=cut]').evaluate((node: HTMLButtonElement) => node.click())
    await expect(thrust).not.toContainText('Throttle')
    const lit = await thrust.evaluate((node: HTMLButtonElement) => {
      node.click()
      return node.classList.contains('held')
    })
    expect(lit).toBe(true)
  })

  test('nothing can take over after the press on Thrust has ended', async ({ page }) => {
    test.setTimeout(120_000)
    await open(page, lunar)
    const deck = page.locator('.landingDeck:visible')
    await page.locator('.controls').tap()
    await expect(deck.locator('.ldStatus')).toHaveText('Rate assist')
    for (const end of [
      'slow frame',
      'pointercancel',
      'lostpointercapture',
      'blur',
      'holds',
      'pause',
    ]) {
      await page.locator('.axes [value=thrust]').evaluate(async (node, end) => {
        Element.prototype.setPointerCapture = () => {}
        const send = (target: Element, type: string, pointerId = 7) =>
          target.dispatchEvent(new PointerEvent(type, { pointerId, bubbles: true }))
        const click = (selector: string) => {
          const target = document.querySelector<HTMLElement>(selector)!
          send(target, 'pointerdown', 8)
          send(target, 'pointerup', 8)
          target.click()
        }
        send(node, 'pointerdown')
        if (end === 'slow frame') {
          const start = performance.now()
          while (performance.now() - start < 300);
          send(node, 'pointerup')
        } else if (end === 'blur') window.dispatchEvent(new Event('blur'))
        else if (end === 'pause') click('.tgu .pause')
        else if (end === 'holds') click('.axes [value=holds]')
        else send(node, end)
        await new Promise((done) => setTimeout(done, 300))
        send(node, 'pointerup')
        window.dispatchEvent(new Event('focus'))
      }, end)
      if (end === 'holds') await page.keyboard.press('Escape')
      if (end === 'pause') await page.locator('.tgu .pause').tap()
      await expect(page.locator('.factor')).toHaveText('1×')
      await expect(page.locator('.axes .held'), end).toHaveCount(0)
      await expect(deck.locator('.ldStatus'), end).toHaveText('Rate assist')
    }
  })

  test('everything that stops a held Thrust also stops its pulse', async ({ page }) => {
    test.setTimeout(120_000)
    await open(page)
    await page.locator('.controls').tap()
    const gauge = page.locator('.thrust')
    // Tap and interrupt inside one task, so the pulse cannot end by itself.
    const lamps = (stop: string) =>
      page.locator('.axes [value=thrust]').evaluate((node, stop) => {
        Element.prototype.setPointerCapture = () => {}
        const send = (target: Element, type: string) =>
          target.dispatchEvent(
            new PointerEvent(type, { pointerId: 7, isPrimary: true, bubbles: true }),
          )
        const lit = () => node.classList.contains('held')
        const key = (code: string, key: string) =>
          document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }),
          )
        send(node, 'pointerdown')
        if (stop !== 'pointercancel' && stop !== 'lostpointercapture') send(node, 'pointerup')
        const before = lit()
        if (stop === 'Cut') send(document.querySelector('.axes [value=cut]')!, 'pointerdown')
        else if (stop === 'X') key('KeyX', 'x')
        else if (stop === 'blur') window.dispatchEvent(new Event('blur'))
        else if (stop === 'close') document.querySelector<HTMLElement>('.controls')!.click()
        else if (stop === 'holds')
          document.querySelector<HTMLElement>('.axes [value=holds]')!.click()
        else send(node, stop)
        return [before, lit()]
      }, stop)
    for (const stop of [
      'pointercancel',
      'lostpointercapture',
      'Cut',
      'X',
      'blur',
      'holds',
      'close',
    ]) {
      expect(await lamps(stop), stop).toEqual([true, false])
      await expect(gauge).toHaveText('0%')
      if (stop === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      if (stop === 'holds') await page.keyboard.press('Escape')
    }
    await page.locator('.controls').tap()
    const pause = page.locator('.tgu .pause')
    for (const stop of ['pause', 'chart']) {
      await page.getByRole('button', { name: /^Thrust/ }).tap()
      if (stop === 'pause') await pause.tap()
      else await page.keyboard.press('m')
      await expect(page.locator('.axes .held')).toHaveCount(0)
      if (stop === 'pause') await pause.tap()
      else await page.keyboard.press('Escape')
      await expect(page.locator('.factor')).toHaveText('1×')
      await expect(gauge).toHaveText('0%')
    }
  })
})

test('steering is off with a reason on the ground and returns on liftoff', async ({
  page,
}, info) => {
  test.setTimeout(360_000)
  await page.addInitScript(installClock)
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  const jets = page.locator('.axes button:not([value=holdDamp], [value=holds])')
  const deck = page.locator('.landingDeck:visible')
  await advance(page, 60)
  await page.locator('.controls').click()
  await advance(page, 16)
  await expect(jets).toHaveCount(14)
  await expect(page.locator('.axes button:disabled')).toHaveCount(0)
  await deck.locator('.ldSettle').click()
  await deck.locator('.ldPace').click()
  await page.locator('.axes [value=thrust]').focus()
  const launch = page.getByRole('button', { name: 'Launch', exact: true })
  for (let i = 0; i < 60 && !(await launch.isVisible()); i++) await advance(page, 120)
  await expect(launch).toBeVisible()
  await advance(page, 16)
  await expect(page.locator('#space')).toBeFocused()
  for (let i = 0; i < 14; i++) {
    await expect(jets.nth(i)).toBeDisabled()
    await expect(jets.nth(i)).toHaveAccessibleDescription(/Launch/)
  }
  await page.screenshot({ path: info.outputPath('landed.png') })
  await page.keyboard.down('Space')
  await advance(page, 30)
  await page.keyboard.up('Space')
  await expect(launch).toBeVisible()
  await expect(page.locator('.axes .held')).toHaveCount(0)
  await launch.click()
  await advance(page, 60)
  await expect(launch).toBeHidden()
  await expect(page.locator('.axes button:not([value=holds]):disabled')).toHaveCount(0)
  await expect(jets.first()).toHaveAccessibleDescription('')
})
