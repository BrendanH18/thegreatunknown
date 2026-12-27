import { writeFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import { autosaved } from '../e2e/flightAutosave'
import { flightStorage } from '../e2e/flightStorage'

const primary = 'gen/1/0,10,0/1'
const ready = { timeout: 60000 }
const survey = { timeout: 20000 }

test('Sandbox seed 0 · resume at a binary, reload the autosave and fly home', async ({
  page,
}, info) => {
  const started = Date.now()
  const steps: unknown[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const press = (target: Locator) => (info.project.name === 'phone' ? target.tap() : target.click())
  const choose = (name: string | RegExp) =>
    press(page.getByRole('button', { name, exact: typeof name === 'string' }))
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
  const id = atlas.locator('.identity small')
  const quote = atlas.locator('article .fuel')
  const review = atlas.locator('.review')
  const menu = page.getByRole('dialog', { name: 'Flight menu' })
  const profile = page.getByRole('dialog', { name: 'Star details' })
  const fuel = page.locator('.mass')
  const speed = page.locator('.factor')
  const record = (stage: string, data: unknown) =>
    steps.push({ stage, elapsedMs: Date.now() - started, data })
  async function capture(stage: string, data?: unknown) {
    record(stage, data)
    await page.screenshot({ path: info.outputPath(stage + '.png') })
  }
  async function menuOpen() {
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await choose('Flights')
    await choose('New & saved flights')
  }
  async function checkFlight(system: string, kg: number, stage: string) {
    await expect(menu).toBeHidden(ready)
    await expect(atlas).toBeHidden(ready)
    await expect(page.locator('#space')).toBeFocused(ready)
    await expect(speed).toHaveText('1×')
    await expect(fuel).toHaveText(kg + ' kg')
    // Existing renderer mark emitted after submitting the matching stellar field.
    const sky = () =>
      page.evaluate(() => {
        const mark = performance.getEntriesByName('sky-submitted').at(-1) as PerformanceMark
        return mark && { ...mark.detail, ms: mark.startTime }
      })
    await expect.poll(async () => (await sky())?.system, ready).toBe(system)
    const submitted = await sky()
    expect(submitted.count).toBeGreaterThan(0)
    await capture(stage, { kg, submitted })
  }
  async function galaxy(here: string) {
    await choose('Open map')
    await choose(/^Galaxy/)
    await expect(atlas.locator('.sampleBar span')).toContainText('4049 local', survey)
    await expect(id).toHaveText(here + ' · Here')
  }
  async function sol() {
    await choose('Browse stars')
    await page.getByRole('textbox', { name: 'Exact star ID' }).fill('sun')
    await choose('Look up')
    await expect(id).toHaveText('sun · Visited', survey)
    await expect(atlas.locator('.identity strong')).toHaveText('Sol')
    record('return address', await id.innerText())
    await expect(quote).toContainText('Cost ≈166.67 kg · Aboard ≈17833.33 kg')
  }
  async function confirm(target: string) {
    const terms = await quote.innerText()
    await choose('Review jump')
    const dialog = page.getByRole('dialog', { name: /^Jump to / })
    await expect(dialog.locator('p')).toContainText(target + ' ·')
    await expect(dialog.locator('p')).toContainText(terms)
    record('confirm ' + target, terms)
    await choose('Confirm jump')
  }
  try {
    await page.goto('/play?mode=sol')
    record('build', await page.locator('html').getAttribute('data-build'))
    await menuOpen()
    await choose('New flight')
    await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('0')
    await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
    await press(menu.locator('.launch[data-mode=sandbox]'))
    await choose('Start flight')
    await checkFlight('sun', 18000, 'sandbox')
    await galaxy('sun')
    const filter = atlas.getByRole('searchbox', { name: 'Filter this list' })
    if (!(await filter.isVisible())) await choose('Filter list')
    await filter.fill('Ran')
    await press(atlas.locator('.results button[data-id="hyg/16496"]'))
    await expect(id).toHaveText('hyg/16496 · Unvisited')
    await choose('Star details')
    await expect(profile.locator('.starAddress')).toHaveText('hyg/16496')
    await expect(profile.locator('dl')).toContainText('K2V')
    const labels = profile.locator('.orbitTicks span')
    await expect(labels.last()).toBeVisible()
    // A narrow grid used to stack the digits of the outermost label.
    const onOneLine = await labels.evaluateAll((marks) =>
      marks.every((mark) => {
        const range = document.createRange()
        range.selectNodeContents(mark)
        return range.getClientRects().length <= 1
      }),
    )
    expect(onOneLine).toBe(true)
    await capture('ran', await profile.locator('dl').innerText())
    await choose('Back to atlas')

    const chart = atlas.locator('section canvas')
    await choose('Galaxy')
    await choose('Explore regions')
    await expect(atlas.locator('.sampleBar span')).toContainText('sampled regions', survey)
    await expect(chart).toHaveAttribute('aria-description', /Galactic centre/)
    // Require diffuse colour across the map, beyond the sparse labels and grid.
    const colors = () =>
      chart.evaluate((node: HTMLCanvasElement) => {
        const pixels = node.getContext('2d')!.getImageData(0, 0, node.width, node.height).data
        const varied = new Set<number>()
        for (let i = 0; i < pixels.length; i += 4 * 13)
          varied.add(pixels[i]! * 65536 + pixels[i + 1]! * 256 + pixels[i + 2]!)
        return varied.size
      })
    await expect.poll(colors, survey).toBeGreaterThan(1000)
    const scale = (await chart.getAttribute('aria-description'))!
    await capture('galaxy', { scale, colors: await colors() })
    await choose('Zoom in')
    await expect(chart).not.toHaveAttribute('aria-description', scale)
    await choose('Zoom out')
    await expect(chart).toHaveAttribute('aria-description', scale)

    await choose('Browse stars')
    await choose('Binary stars')
    await expect(id).toHaveText(primary + ' · Binary · Unvisited', survey)
    const name = await atlas.locator('.identity strong').innerText()
    await choose('Star details')
    await expect(profile.locator('.starAddress')).toHaveText(primary, survey)
    const phase = profile.getByRole('slider', { name: 'Binary orbit phase' })
    await choose('Play')
    await expect(phase).not.toHaveValue('0')
    await press(profile.getByRole('button', { name: 'Pause' }))
    await capture('pair', await profile.locator('.pairView').innerText())
    await choose('Reset')
    await expect(phase).toHaveValue('0')
    await choose('Back to atlas')
    await expect(quote).toHaveText(
      'Cost ≈166.67 kg · Aboard 18000 kg Cooldown 0 s now · 20 s after jump',
    )
    const terms = await quote.innerText()
    await choose('Review jump')
    await capture('review', await page.getByRole('dialog', { name: /^Jump to / }).innerText())
    await choose('Cancel')
    await expect(id).toHaveText(primary + ' · Binary · Unvisited')
    await expect(quote).toHaveText(terms)
    await expect(atlas.locator('.route')).toContainText('from Sol')
    await confirm(primary)
    // Freeze the cooldown before a software readback can spend the full 20 s.
    await expect(atlas).toBeHidden(ready)
    await expect(page.locator('#space')).toBeFocused(ready)
    await expect(fuel).toHaveText('17833 kg', ready)
    await galaxy(primary)
    await sol()
    await expect(atlas.locator('article [role=status]')).toContainText('Drive cooling')
    await expect(review).toBeDisabled()
    await capture('cooling', await quote.innerText())
    await choose('Return to flight')
    await checkFlight(primary, 17833, 'arrival')
    await expect
      .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
      .toMatchObject({
        version: 7,
        system: primary,
        mode: 'sandbox',
        fuel: expect.closeTo(18000 - 500 / 3, 6),
      })
    await menuOpen()
    const binary = await autosaved(page, 'sandbox')
    expect(binary.system).toBe(primary)
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await checkFlight(primary, 17833, 'resumed')
    await menuOpen()
    await choose('Load Sandbox')
    await choose('Load flight')
    await checkFlight(primary, 17833, 'loaded')

    await choose('Open map')
    await choose(/^System/)
    const system = page.getByRole('dialog', { name: 'System chart' })
    await system.getByRole('searchbox').fill(primary + '/binary/b')
    await press(system.locator('.results button.companion'))
    await expect(system.locator('.selection strong')).toHaveText(name + ' B')
    await expect(system.locator('.period')).toHaveText(/^Binary period · [\d.]+ yr$/)
    await capture('companion', await system.locator('.selection').innerText())
    await choose('Return to flight')

    // Progression spends unpaused real seconds even under warp. Coast through
    // the full advertised interval and check the live fare before committing.
    await expect(speed).toHaveText('1×')
    record('coast', await fuel.innerText())
    await page.waitForTimeout(21000)
    await galaxy(primary)
    await sol()
    await expect(quote).toContainText('Cooldown 0 s now')
    await expect(review).toBeEnabled()
    await confirm('sun')
    await checkFlight('sun', 17667, 'returned')
    await expect
      .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
      .toMatchObject({
        version: 7,
        system: 'sun',
        mode: 'sandbox',
        fuel: expect.closeTo(18000 - 1000 / 3, 6),
      })
    expect((await flightStorage(page, 'sandbox'))?.slot.revision).toBeGreaterThan(binary.revision!)
    await galaxy('sun')
    await choose('Browse stars')
    await choose('Visits')
    await expect(atlas.locator('.sampleBar span')).toContainText('verified visits', survey)
    if (!(await filter.isVisible())) await choose('Filter list')
    await filter.fill(primary)
    await press(atlas.locator('.results button[data-id="' + primary + '"]'))
    await expect(id).toHaveText(primary + ' · Visited')
    await capture('visited', await id.innerText())
    await choose('Return to flight')
    await expect(page.locator('#space')).toBeFocused()
    expect(errors).toEqual([])
  } finally {
    await writeFile(info.outputPath('receipt.json'), JSON.stringify({ steps, errors }, null, 2))
  }
})
