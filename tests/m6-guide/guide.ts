import { writeFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import { autosaved, savedTime } from '../e2e/flightAutosave'

test('Flights offers advice for this pilot, target and saved voyage only', async ({
  page,
}, info) => {
  const ready = { timeout: 60000 }
  const errors: string[] = []
  const steps: unknown[] = []
  const start = Date.now()
  page.on('pageerror', (error) => errors.push(error.message))
  const phone = info.project.name === 'phone'
  const press = (control: Locator) => (phone ? control.tap() : control.click())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = (name: string) => press(button(name))
  const menu = page.getByRole('dialog', { name: 'Flight menu' })
  const guide = page.locator('.survey-guide')
  const toggle = button('Survey guide')
  const target = page.locator('.choose .name')
  const speed = page.locator('.factor')
  const canvas = page.locator('#space')

  async function capture(stage: string) {
    const view = await canvas.evaluate((node: HTMLCanvasElement) => {
      const mark = (name: string) => performance.getEntriesByName(name).at(-1) as PerformanceMark
      return {
        build: document.documentElement.dataset.build,
        system: mark('sky-submitted')?.detail?.system,
        preset: mark('scene-budget')?.detail?.views.at(-1)?.preset,
        backend: node.dataset.backend,
        canvas: [node.width, node.height],
        viewport: [innerWidth, innerHeight, devicePixelRatio],
      }
    })
    steps.push({
      stage,
      elapsedMs: Date.now() - start,
      ...view,
      target: await target.textContent(),
      guide: await guide.allInnerTexts(),
      fuel: await page.locator('.mass').textContent(),
    })
    await page.screenshot({ path: info.outputPath(stage + '.png') })
    return view
  }
  async function flying(name: string) {
    await expect(menu).toBeHidden(ready)
    await expect(canvas).toBeFocused(ready)
    await expect(target).toHaveText(name)
    await expect(speed).toHaveText('1×')
    await expect(guide).toHaveCount(0)
  }
  async function open(title?: string) {
    await choose('Flights')
    await choose('New & saved flights')
    await expect(menu).toBeVisible()
    await expect(button('Return to flight')).toBeEnabled()
    if (!title) return expect(guide).toHaveCount(0)
    await expect(guide).toHaveCount(1)
    await expect(guide.locator('[data-guide=title]')).toHaveText(title)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  }
  async function launch(mode: 'unknown' | 'sandbox') {
    await choose('New flight')
    await expect(guide).toBeHidden()
    await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('42')
    if (mode === 'sandbox') await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
    await press(menu.locator('.launch[data-mode=' + mode + ']'))
    await choose('Start flight')
  }

  async function revisit() {
    const atlas = page.getByRole('dialog', { name: 'Galaxy atlas' })
    const quote = atlas.locator('article .fuel')
    const lesson = page.getByRole('group', { name: 'First flight lesson' })
    const fuel = page.locator('.mass')
    const ran = 'hyg/16496'
    async function jump(id: string, kg: number) {
      await choose('Galaxy atlas')
      await expect(atlas.locator('.sampleBar span')).toContainText('local', ready)
      await choose('Browse stars')
      await page.getByRole('textbox', { name: 'Exact star ID' }).fill(id)
      await choose('Look up')
      const status = id === 'sun' ? 'Visited' : 'Unvisited'
      await expect(atlas.locator('.identity small')).toHaveText(id + ' · ' + status, ready)
      await expect(quote).toContainText('Cost 500 kg · Aboard ' + kg + ' kg', ready)
      await choose('Review jump')
      await choose('Confirm jump')
      await expect(atlas).toBeHidden(ready)
      await expect(canvas).toBeFocused(ready)
      await expect(fuel).toHaveText(kg - 500 + ' kg')
    }
    async function away(stage: string) {
      await expect(lesson).toHaveCount(0)
      await open('Select World 1')
      await press(toggle)
      await expect(guide.locator('[data-guide=target]')).toHaveText(/^hyg\/16496\//)
      expect((await capture(stage)).system).toBe(ran)
    }
    await press(page.getByRole('button', { name: /^Collect/ }))
    await open('Review Jump drive 1')
    await choose('Return to flight')
    await choose('Flights')
    await choose('Upgrades')
    await choose('Review jump drive')
    await choose('Buy upgrade')
    await expect(page.locator('.flight-journal .funds')).toHaveText('2 data · 1 resource')
    await choose('Return to flight')
    await open('Review Scanner 1')
    await jump(ran, 18000)
    await away('06-arrival')
    expect(await autosaved(page, 'sol')).toMatchObject({ system: ran, fuel: 17500 })
    await choose('Load Exploration · Earth')
    await choose('Load flight')
    await expect(menu).toBeHidden(ready)
    await expect(canvas).toBeFocused(ready)
    await expect(fuel).toHaveText('17500 kg')
    await away('07-restored-away')
    await choose('Return to flight')
    await expect(speed).toHaveText('1×')
    // Drive level one requires sixty real seconds of unpaused flight.
    await page.waitForTimeout(61000)
    await open('Select World 1')
    await jump('sun', 17500)
    await expect(lesson).toBeVisible()
    await expect(lesson).toContainText('Dust collected')
    await expect(lesson).not.toContainText('Scan Earth')
    await open('Review the journal')
    expect((await capture('08-revisit')).system).toBe('sun')
    await choose('Return to flight')
    await expect(fuel).toHaveText('17000 kg')
  }

  try {
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await choose('Fly silent')
    await flying('Earth')
    await expect(button('Start lesson')).toBeVisible()
    await capture('01-orbit')
    await choose('Pause')
    await expect(speed).toHaveText('Paused')
    await open('Review flight when ready')
    if (phone) await choose('Return to flight')
    else await page.keyboard.press('Escape')
    await expect(canvas).toBeFocused()
    await expect(speed).toHaveText('Paused')
    await choose('Resume')
    await choose('Select target')
    await choose('Moon')
    await flying('Moon')
    await open('Select Earth')
    if (phone) await press(toggle)
    else await toggle.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(guide.locator('[data-guide=target]')).toHaveText('earth')
    await expect(guide).toBeInViewport({ ratio: 1 })
    await capture('02-select-earth')
    if (!phone) {
      await toggle.press('Escape')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(toggle).toBeFocused()
    }
    await choose('Dismiss survey guide')
    await expect(guide).toBeHidden()
    await expect(button('Return to flight')).toBeFocused()
    expect(await autosaved(page, 'sol')).toMatchObject({ frame: 'earth', target: 'moon' })
    await expect(guide).toBeHidden()
    await choose('Galaxy atlas')
    await expect(page.getByRole('dialog', { name: 'Galaxy atlas' })).toBeVisible(ready)
    await expect(guide).toHaveCount(0)
    await choose('Return to flight')
    await flying('Moon')

    await open('Select Earth')
    await launch('unknown')
    await flying('World 1')
    await expect(button('Start lesson')).toHaveCount(0)
    await open('Scan World 1')
    await press(toggle)
    await expect(guide.locator('[data-guide=target]')).toHaveText(/^gen\/1\/.*\/start\/p0$/)
    await expect(guide).toBeInViewport({ ratio: 1 })
    await capture('03-unknown')
    await launch('sandbox')
    await flying('Earth')
    await open()
    await choose('Service')
    await choose('Refuel')
    await expect(button('Confirm service')).toBeEnabled()
    await choose('Cancel')
    await expect(guide).toHaveCount(0)
    await choose('Saved flights')
    await choose('Load Exploration · Earth')
    await choose('Load flight')
    await flying('Moon')
    await expect(button('Start lesson')).toBeVisible()
    await open('Select Earth')
    await expect(menu.locator('[data-slot=sol] .record')).toContainText(
      await savedTime(page, 'sol'),
    )
    await capture('04-restored')
    await choose('Return to flight')
    await flying('Moon')
    await choose('Select target')
    await choose('Earth')
    await open('Scan Earth')
    await choose('Return to flight')
    await press(page.getByRole('button', { name: /^Scan/ }))
    await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled(ready)
    await open('Collect orbital dust')
    await capture('05-surveyed')
    await choose('Return to flight')
    await choose('Flights')
    await choose('Upgrades')
    await expect(page.locator('.flight-journal .funds')).toHaveText('4 data · 0 resources')
    await expect(guide).toHaveCount(0)
    await choose('Return to flight')
    await flying('Earth')
    await expect(page.locator('.mass')).toHaveText('18000 kg')
    if (!phone) await test.step('Recheck after a paid arrival, restore and return to Sol', revisit)
    expect(errors).toEqual([])
  } finally {
    await writeFile(info.outputPath('guide.json'), JSON.stringify({ steps, errors }, null, 2))
  }
})

test('opening Flights during a scan explains cancellation without giving credit', async ({
  page,
}, info) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const scan = page.getByRole('button', { name: /^Scan/ })
  const guide = page.locator('.survey-guide')
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await button('Fly silent').press('Enter')
  // Use the real controls in one browser task. Even one rendered frame
  // would advance the scan past the zero-progress edge under test.
  await scan.evaluate((control: HTMLButtonElement) => {
    control.click()
    document.querySelector<HTMLButtonElement>('button.flights')!.click()
    const choice = document.activeElement
    if (!(choice instanceof HTMLButtonElement) || choice.textContent !== 'New & saved flights')
      throw Error('Flights did not focus New & saved flights')
    choice.click()
  })
  await expect(guide.locator('[data-guide=note]')).toHaveText(
    'Opening this menu cancelled the scan. Return to flight to scan again.',
  )
  await expect(button('Survey guide')).toBeHidden()
  await expect(guide).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: info.outputPath('cancelled.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(scan).toBeEnabled()
  await button('Flights').press('Enter')
  await button('Upgrades').press('Enter')
  await expect(page.locator('.flight-journal .funds')).toHaveText('0 data · 0 resources')
  await expect(guide).toHaveCount(0)
})
