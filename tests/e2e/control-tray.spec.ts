import { expect, test, type Page } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { open } from './lowDetail'
import { returnToControls } from './flightFocus'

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
    await button('Open map').tap()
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
