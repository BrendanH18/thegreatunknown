import { writeFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

// Include the speaker outside .tgu. A centre tap alone misses shared edges.
async function hitAreas(page: Page) {
  const issues = await page.evaluate(() => {
    const items = Array.from(
      document.querySelectorAll(
        '.target button, .flight-sound button, .lesson button, .controls, .entry',
      ),
    ).filter((n) => n.getClientRects().length)
    const failures: string[] = []
    for (const node of items) {
      const r = node.getBoundingClientRect()
      const name = node.className || node.textContent
      if (r.width < 44 || r.height < 44) failures.push(name + ' small')
      for (const x of [r.left + 4, r.right - 4])
        for (const y of [r.top + 4, r.bottom - 4])
          if (!node.contains(document.elementFromPoint(x, y))) failures.push(name + ' blocked')
      if (!node.closest('.target')) continue
      for (const other of items) {
        if (node === other) continue
        const b = other.getBoundingClientRect()
        if (r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left)
          failures.push(name + ' / ' + (other.className || other.textContent))
      }
    }
    return failures
  })
  expect(issues).toEqual([])
}

test('a pilot can cancel, survey and collect once in the ordinary game', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const touch = info.project.use.hasTouch
  const press = (item: Locator) => (touch ? item.tap() : item.click())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const target = page.locator('.target')
  const scan = target.locator('.scan')
  const label = scan.locator('span')
  const bar = scan.locator('.surveyProgress')
  const limit = scan.locator('.surveyLimit')
  const temperature = scan.locator('.temperature')
  const log = page.locator('.objective')
  const ready = { timeout: 60_000 }
  async function capture(stage: string) {
    await hitAreas(page)
    await page.screenshot({ path: info.outputPath(stage + '.png') })
    const data = await target.evaluate((node: HTMLElement) => ({
      build: document.documentElement.dataset.build,
      backend: document.querySelector('#space')?.getAttribute('data-backend'),
      viewport: [innerWidth, innerHeight, devicePixelRatio],
      view: document.querySelector('.cycleView span')?.textContent,
      hud: document.querySelector('.tgu')?.className,
      sound: document.querySelector('.flight-sound')?.getAttribute('data-phase'),
      readings: node.innerText,
    }))
    await writeFile(info.outputPath(stage + '.json'), JSON.stringify(data, null, 2))
  }
  async function select(name: string) {
    await press(button('Select target'))
    await press(page.getByRole('dialog').getByRole('button', { name, exact: true }))
    await expect(target.locator('.name')).toHaveText(name)
  }
  await page.goto('/')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  const presses = await scan.evaluateHandle((button) => {
    const actions: string[] = []
    for (const type of ['pointerdown', 'pointerup'])
      button.addEventListener(type, () =>
        actions.push(type + ' ' + button.querySelector('span')?.textContent),
      )
    return actions
  })
  await expect(target.locator('.centre')).toHaveText('6771 km')
  await expect(target.locator('.height')).toHaveText('400.0 km')
  await expect(scan).toHaveAccessibleName(/^Scan( F)?$/)
  await expect(scan).toHaveAccessibleDescription(/Earth .*Height over mean radius.*1000 km/)
  await expect(temperature).toBeEmpty()
  await expect(limit).toHaveText('In range · 0–1000 km')
  await capture('first-flight')

  if (touch) {
    const box = (await scan.boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y - 6)
    await press(page.locator('.cycleView'))
    await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
    await expect(label).toHaveText('Scan')
    await hitAreas(page)
  } else {
    await select('Moon')
    await expect(limit).toHaveText('Too far · 0–1000 km')
    await press(scan)
    await expect(log).toContainText('Approach within 1000 km of Moon')
    await expect(bar).toBeHidden()
    await select('Earth')
  }
  // Find the centre before starting the timed action. On software graphics
  // another layout query after Scan can outlast the four-second window.
  const rect = (await scan.boundingBox())!
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  const activate = () => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  const started = () =>
    page.waitForFunction(() =>
      document.querySelector('.scan span')?.textContent?.startsWith('Cancel'),
    )
  await activate()
  await started()
  await activate()
  expect((await presses.jsonValue()).at(-2)).toMatch(/^pointerdown Cancel/)
  await expect(log).toContainText('Scan cancelled')
  await expect(bar).toBeHidden()
  await expect(label).toHaveText('Scan')
  await expect(temperature).toBeEmpty()

  if (info.project.name === 'phone') {
    await press(button('Settings'))
    await press(page.locator('label.palette'))
    await press(page.locator('label.reducedMotion'))
    await press(button('Done'))
    await expect(page.locator('.tgu')).toHaveClass(/safe/)
  }
  await activate()
  await started()
  if (!touch) {
    // Hold Cancel across completion. Releasing must never commit Collect.
    await page.mouse.down()
  }
  await expect(label).toHaveText(/^Cancel · [1-9]\d?%$/)
  await expect(bar).toBeVisible()
  if (info.project.name === 'landscape') {
    await expect(log).toHaveText('Scanning Earth · ocean · scan again to cancel')
    await expect(log.locator('.cancelReminder')).toHaveCSS('clip-path', 'inset(50%)')
  }
  if (info.project.name === 'phone') await expect(bar).toHaveCSS('transition-duration', '0s')
  await capture('scanning')
  await expect(label).toHaveText('Collect', ready)
  if (!touch) {
    await page.mouse.up()
    const events = await presses.jsonValue()
    expect(events.at(-2)).toMatch(/^pointerdown Cancel/)
    expect(events.at(-1)).toBe('pointerup Collect')
  }
  await expect(bar).toBeHidden()
  await expect(temperature).toHaveText('288 K')
  await expect(limit).toHaveText('In range · 0–500 km')
  await capture('discovery')
  if (touch) await press(scan)
  else await scan.press('Enter')
  await expect(label).toHaveText('Inspect')
  await expect(log).toContainText('+2 resources')
  await expect(temperature).toHaveText('288 K')
  await expect(limit).toHaveText('Sample collected')
  await press(scan)
  await expect(log).toContainText('already surveyed')

  if (!touch) {
    await press(button('Flights'))
    await press(button('Flight journal'))
    await press(button('Rename'))
    await page.getByLabel('New alias').fill('Haven')
    await press(button('Apply alias'))
    await expect(page.locator('article h3')).toHaveText('Haven')
    await page.keyboard.press('Escape')
    await expect(page.locator('.state small').first()).toHaveText('Haven')
    await expect(target.locator('.name')).toHaveText('Haven')
    await expect(button('Frame target · Haven')).toBeEnabled()
    await select('Moon')
    await expect(temperature).toBeEmpty()
    await expect(page.locator('.state small').first()).toHaveText('Haven')
    await select('Haven')
    await expect(label).toHaveText('Inspect')
  }
  await capture('sampled')
  await writeFile(
    info.outputPath('presses.json'),
    JSON.stringify(await presses.jsonValue(), null, 2),
  )
  if (info.project.name === 'landscape') {
    const alias = 'Vesper North Observation Station'
    await press(button('Flights'))
    await press(button('Flight journal'))
    await press(page.getByRole('button', { name: /^Earth earth/ }))
    await press(button('Rename'))
    await page.getByLabel('New alias').fill(alias)
    await press(button('Apply alias'))
    await expect(page.locator('article h3')).toHaveText(alias)
    await page.keyboard.press('Escape')
    await press(button('Return to flight'))
    await expect(button('Select target')).toHaveAccessibleDescription(alias)
    await expect(page.locator('.state small').first()).toHaveText(alias)
    await capture('long-alias')
    await select(alias)

    // A different flight has a new radius, target, journal and scanner.
    const launch = async (mode: 'unknown' | 'sandbox') => {
      await press(button('Flights'))
      await press(button('New & saved flights'))
      await press(button('New flight'))
      await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('42')
      await press(page.locator('.launch[data-mode=' + mode + ']'))
      await press(button('Start flight'))
      await expect(page.getByRole('dialog', { name: 'Flight menu' })).toHaveCount(0, ready)
      await expect(label).toHaveText('Scan', ready)
      await expect(temperature).toBeEmpty()
      await expect(bar).toBeHidden()
    }
    await launch('unknown')
    const name = target.locator('.name')
    await expect(name).toHaveText(/^World \d+$/)
    await expect(target.locator('.height')).toHaveText('400.0 km')
    await expect(target.locator('.centre')).not.toHaveText('6771 km')
    await expect(limit).toHaveText('In range · 0–1000 km')
    await press(scan)
    await expect(label).toHaveText('Collect', ready)
    await expect(limit).toHaveText('In range · 0–500 km')
    await expect(temperature).toHaveText(/^\d+ K$/)
    await press(scan)
    await expect(label).toHaveText('Inspect')
    await expect(page.locator('.state small').first()).toHaveText((await name.textContent())!)
    await capture('unknown')
    await launch('sandbox')
    await expect(name).toHaveText('Earth')
    await expect(limit).toHaveText('In range · 0–4000 km')
    await press(scan)
    await expect(label).toHaveText('Collect', ready)
    await expect(limit).toHaveText('In range · 0–500 km')
    await capture('sandbox')
  }
  expect(errors).toEqual([])
})
