import { expect, test, type Locator, type Page } from '@playwright/test'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const comparison = (page: Page) => page.getByRole('figure', { name: 'Earth comparison' })

async function capture(page: Page, stage: string) {
  const problems = await page.locator('.flight-journal').evaluate((dialog) => {
    const visible = [...dialog.querySelectorAll<HTMLElement>('*')].filter(
      (el) => el instanceof HTMLElement && el.getClientRects().length,
    )
    return visible
      .filter((el) => {
        const { width, height } = el.getBoundingClientRect()
        return (
          (el.matches('button,input') && (width < 44 || height < 44)) ||
          (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !el.matches('input'))
        )
      })
      .map((el) => el.tagName + '.' + el.className)
  })
  expect(problems).toEqual([])
  await page.screenshot({ path: test.info().outputPath(stage + '.png') })
}

test('visit, survey and rename the actual Sol and Unknown starting worlds', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const touch = info.project.name === 'phone'
  const press = (control: Locator) => (touch ? control.tap() : control.click())
  const choose = (name: string | RegExp) => press(button(page, name))
  async function journal() {
    await choose('Flights')
    await choose('Flight journal')
    await expect(page.getByRole('dialog', { name: 'Flight journal' })).toBeVisible()
  }
  const record = page.getByRole('article', { name: 'Record details' })
  const plate = comparison(page)
  const facts = record.locator('.facts')
  const log = record.locator('.log')
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  console.log('Build', await page.locator('html').getAttribute('data-build'))
  for (const mode of ['sol', 'unknown']) {
    if (mode === 'unknown') {
      await choose('Flights')
      await choose('New & saved flights')
      await choose('New flight')
      await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('42')
      await choose(/^The Great Unknown/)
      await choose('Start flight')
    }
    await expect(page.locator('#space')).toBeFocused(ready)
    await expect(button(page, /^Scan\b/)).toBeEnabled(ready)
    const id = await button(page, 'Select target').evaluate((el: HTMLButtonElement) => el.value)
    if (mode === 'sol') expect(id).toBe('earth')
    else expect(id).toBe('gen/1/10,-1,1/0/start/p0')
    const stats = page.locator('.telemetry')
    await page.keyboard.press('Backquote')
    await expect(stats).toContainText('quality')
    const readings = await stats.innerText()
    const display = readings.match(/renderer\s+backend \S+|quality\s+preferred \S+\s+active \S+/g)
    console.log(mode, display)
    await page.keyboard.press('Backquote')
    await expect(stats).toBeHidden()
    await page.screenshot({ path: info.outputPath(mode + '-flight.png') })
    await journal()
    await choose(/^Visited /)
    const row = page.locator(`.results button[value="${id}"]`)
    await press(row)
    await expect(record).toContainText('Visited · no survey')
    await expect(record).toContainText('Scan this object')
    await expect(plate).toHaveCount(0)
    await expect(facts).toBeEmpty()
    await expect(button(page, 'Rename')).toHaveCount(0)
    await capture(page, mode + '-visit')
    await choose('Return to flight')
    await choose(/^Scan\b/)
    await expect(button(page, /^Collect\b/)).toBeEnabled(ready)
    await journal()
    await press(row)
    await expect(plate).toBeInViewport({ ratio: 0.99 })
    await expect(log).toContainText('First survey in journal')
    await expect(log).toContainText('+4 data')
    await expect(log).toContainText('Arrivals logged')
    await expect(facts).toContainText('simulation model')
    await expect(facts).toContainText('Temperature estimate')
    await expect(facts).toContainText('Mass estimate')
    if (mode === 'sol') {
      await expect(facts).toContainText('Earth')
      await expect(plate).toContainText('Earth reference · 1×')
      await expect(plate.locator('dd')).toHaveText(['6,371 km', '9.82 m/s²', '11.19 km/s'])
    } else {
      await expect(facts).toContainText('Generated')
      await expect(plate.locator('dd')).toHaveText(['0.956×', '0.9363×', '0.9461×'])
      const ratio = await plate.evaluate((figure) => {
        const scale = (selector: string) =>
          figure.querySelector<SVGGraphicsElement>(selector)!.getCTM()!.a
        return scale('.model') / scale('.reference')
      })
      const radius = await plate.locator('dd').first().innerText()
      expect(ratio).toBeCloseTo(parseFloat(radius), 3)
    }
    const physical = await facts.innerText()
    const survey = await log.innerText()
    const model = await plate.innerText()
    console.log(id, model, physical, survey)
    await capture(page, mode + '-survey')
    await choose('Rename')
    const name = page.getByLabel('New alias')
    await expect(name).toBeFocused()
    const alias = mode === 'sol' ? 'Blue Marble' : 'Far Harbour'
    await name.fill(alias)
    await choose('Apply alias')
    await expect(record.locator('h3')).toHaveText(alias)
    await expect(record.locator('code')).toHaveText('ID · ' + id)
    await expect(facts).toHaveText(physical, { useInnerText: true })
    await expect(log).toHaveText(survey, { useInnerText: true })
    await expect(plate).toHaveText(model, { useInnerText: true })
    await capture(page, mode + '-alias')
    await log.scrollIntoViewIfNeeded()
    await expect(log).toBeInViewport({ ratio: 0.99 })
    await capture(page, mode + '-history')
    if (touch) await choose(/Back to list/)
    await page.getByRole('searchbox').fill(alias.toLowerCase())
    await expect(row).toBeVisible()
    await press(row)
    await expect(plate).toHaveText(model, { useInnerText: true })
    await choose('Return to flight')
    await expect(page.locator('#space')).toBeFocused()
  }
  expect(errors).toEqual([])
})

test('a held lookup cannot publish over a visit or affect the next purchase', async ({
  page,
}, info) => {
  await page.goto('http://127.0.0.1:5173/tools/journal/?hold')
  const first = page.locator('.results button').first()
  if (info.project.name === 'phone') await first.tap()
  await page.waitForFunction(() => window.journalFixture?.stats().held)
  await expect(comparison(page)).toHaveCount(0)
  await button(page, /^Visited /).click()
  await page.locator('.results button').nth(1).click()
  await expect(page.locator('.lookup')).toContainText('Scan this object')
  await page.evaluate(() => window.journalFixture.release())
  expect(await page.evaluate(() => window.journalFixture.stats().aborted)).toBeGreaterThan(0)
  await expect(comparison(page)).toHaveCount(0)
  await expect(page.locator('.facts')).toBeEmpty()
  await button(page, /^Surveyed /).click()
  // This system already has a World 2. The journal allocates a distinct
  // alias for the second survey, and aliases must be unique ignoring case.
  const second = page.locator('.results button strong').nth(1)
  await expect(second).toHaveText('Survey 2')
  const taken = await second.innerText()
  await first.click()
  await expect(comparison(page)).toContainText('Earth reference')
  await button(page, 'Rename').click()
  await page.getByLabel('New alias').fill(taken.toLowerCase())
  await expect(page.getByLabel('New alias')).toHaveAttribute('aria-invalid', 'true')
  await expect(button(page, 'Apply alias')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Rename')).toBeFocused()
  await button(page, 'Upgrades').click()
  await button(page, 'Review main engine').click()
  await expect(page.getByLabel('New alias')).toBeHidden()
  await expect(button(page, 'Buy upgrade')).toBeEnabled()
  await button(page, 'Cancel').click()
  expect(await page.evaluate(() => window.journalFixture.actions)).toEqual([])
})
