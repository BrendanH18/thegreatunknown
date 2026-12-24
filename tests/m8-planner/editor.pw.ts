import { expect, test, type Locator, type Page } from '@playwright/test'

async function open(page: Page, palette: string, target: 'Earth' | 'Moon') {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.addInitScript((palette) => {
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ palette }))
  }, palette)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 90_000 })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  if (target === 'Moon') {
    await page.getByRole('button', { name: 'Select target' }).tap()
    await page.getByRole('button', { name: 'Moon', exact: true }).tap()
    await page.getByRole('button', { name: 'Open map' }).tap()
    await page.getByRole('button', { name: /^Orbit/ }).tap()
  } else {
    // A value typed as soon as the input appears used to race its 60 s
    // default. Inspect the first DOM publication, before any later frame.
    const opened = await page.evaluateHandle(() => {
      const initial = { time: '', flight: '' }
      const observer = new MutationObserver(() => {
        const field = document.querySelector<HTMLInputElement>('.tgu-orbit [name=time]')
        if (!field) return
        initial.time = field.value
        initial.flight = document.querySelector('.tgu-orbit .live')?.textContent ?? ''
        observer.disconnect()
      })
      observer.observe(document.body, { subtree: true, childList: true })
      return initial
    })
    await page.keyboard.press('m')
    await chart.locator('input[name=time]').waitFor()
    expect(await opened.jsonValue()).toEqual({
      time: '60',
      flight: 'Earth · Paused · Manual thrust 0%',
    })
    await opened.dispose()
  }
  await expect(chart.locator('.forecast')).toContainText('Forecast ready')
  await expect(chart.locator('.live')).toHaveText('Earth · Paused · Manual thrust 0%')
  for (const role of ['slider', 'spinbutton'] as const) {
    const controls = chart.getByRole(role)
    await expect(controls).toHaveCount(4)
    for (const control of await controls.all()) {
      const rect = await control.boundingBox()
      expect(rect?.width).toBeGreaterThanOrEqual(44)
      expect(rect?.height).toBeGreaterThanOrEqual(44)
    }
  }
  return chart
}

async function capture(chart: Locator, name: string) {
  const data = await chart.locator('.editor').evaluate((editor) => ({
    build: document.documentElement.dataset.build,
    backend: document.querySelector('#space')?.getAttribute('data-backend'),
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    overflow: editor.scrollWidth - editor.clientWidth,
    scroll: editor.scrollTop,
  }))
  console.log(name, data)
  await chart.page().screenshot({ path: test.info().outputPath(name + '.png') })
  expect(data.overflow).toBe(0)
}

// Compare unrounded CSS edges in the same coordinate space. WebKit rounds
// the intersection area of a full-width row in a fractional-width sidebar.
async function fullyInEditor(row: Locator) {
  await expect(row).toBeVisible()
  const space = await row.evaluate((node) => {
    const pane = node.closest('.editor')!.getBoundingClientRect()
    const box = node.getBoundingClientRect()
    return [
      box.top - Math.max(0, pane.top),
      box.left - Math.max(0, pane.left),
      Math.min(innerHeight, pane.bottom) - box.bottom,
      Math.min(innerWidth, pane.right) - box.right,
    ]
  })
  expect(Math.min(...space), 'clearance from editor and viewport edges').toBeGreaterThanOrEqual(0)
}

for (const palette of ['standard', 'colorblind']) {
  test('first edit stays in view in ' + palette, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const chart = await open(page, palette, 'Earth')
    await chart.locator('[name=prograde]').fill('10')
    const add = chart.getByRole('button', { name: 'Add burn' })
    await expect(add).toBeEnabled()
    await add.scrollIntoViewIfNeeded()
    await capture(chart, 'first-edit')
    await expect(chart.locator('.validation')).toHaveText('Unsaved changes')
    const rows = chart.locator('.live, .component, .validation, .apply')
    await expect(rows).toHaveCount(7)
    for (const row of await rows.all()) await fullyInEditor(row)

    await page.setViewportSize({ width: 1280, height: 768 })
    await add.scrollIntoViewIfNeeded()
    for (const row of await rows.all()) await fullyInEditor(row)
    await capture(chart, 'laptop-edit')

    await chart.getByRole('button', { name: 'Start lesson' }).click()
    const heading = chart.locator('.lesson b')
    await expect(heading).toHaveText('Return to flight')
    await expect(heading).toBeInViewport({ ratio: 1 })
    // This step has no shortcut. Check the action colour on the actual
    // cue element before any guidance could be armed.
    const accent = palette === 'standard' ? 'rgb(255, 196, 119)' : 'rgb(255, 235, 128)'
    await expect(chart.locator('.lesson em')).toHaveCSS('color', accent)

    // The circular opening orbit already fills the chart. Preview a high
    // apoapsis to make Close-up available, without executing the burn.
    await chart.locator('[name=prograde]').fill('3100')
    await add.click()
    const zoom = chart.getByRole('button', { name: 'Close-up' })
    await expect(zoom).toBeEnabled()
    await zoom.press('Enter')
    await expect(zoom).toHaveAttribute('aria-pressed', 'true')
    await expect(zoom).toHaveCSS('font-weight', '700')
    await expect(zoom).toHaveCSS('background-color', 'rgb(25, 55, 62)')
  })
}

async function readable(time: Locator) {
  await fullyInEditor(time)
  const fit = await time.evaluate((field: HTMLInputElement) => {
    const style = getComputedStyle(field)
    const context = document.createElement('canvas').getContext('2d')!
    context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
    return {
      digits: context.measureText(field.value).width,
      available: field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      overflow: field.scrollWidth - field.clientWidth,
      offset: field.scrollLeft,
    }
  })
  console.log(await time.inputValue(), fit)
  expect(fit.digits).toBeLessThanOrEqual(fit.available)
  expect(fit.overflow).toBe(0)
  expect(fit.offset).toBe(0)
}

for (const [width, height, palette] of [
  [390, 844, 'colorblind'],
  [568, 320, 'standard'],
] as const) {
  test.describe(width + 'px touch', () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true })
    test('Moon T+ fits as suggested and while editing', async ({ page }) => {
      const chart = await open(page, palette, 'Moon')
      await chart.getByRole('button', { name: 'Moon course', exact: true }).tap()
      await chart.getByRole('button', { name: 'Fill draft' }).tap()
      await expect(chart.locator('[name=prograde]')).toHaveValue('3128')
      const time = chart.locator('input[name=time]')
      const note = await chart.locator('.epochNote').textContent()
      const reference = /T₀ ([\d.]+) s/.exec(note ?? '')
      expect(reference).not.toBeNull()
      expect(Number(await time.inputValue()) + Number(reference?.[1])).toBe(21_079_830)
      await capture(chart, 'suggestion')
      await readable(time)
      await time.tap()
      await readable(time)
      // Exercise a long offset even on runs that pause at an exact second.
      await time.fill('21079821.123456787')
      await expect(time).toBeFocused()
      await expect(time).toHaveValue('21079821.123456787')
      await readable(time)
      await expect(chart.getByRole('button', { name: 'Add burn' })).toBeEnabled()
    })
  })
}
