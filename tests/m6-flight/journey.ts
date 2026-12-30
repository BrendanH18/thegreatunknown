import { readFile, writeFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import type { FlightRecord, SlotHeader } from '../../src/core/contracts'
import { autosaved, savedTime } from '../e2e/flightAutosave'
import { flightStorage } from '../e2e/flightStorage'
import { away, earth, home, journalChecks, ocean, rock } from './journal'

const sandboxStar = 'gen/1/10,0,0/0'
const modes = {
  sol: 'Exploration · Earth',
  unknown: 'Exploration · The Great Unknown',
  sandbox: 'Sandbox',
}
const seeds = { sol: 1, unknown: 42, sandbox: 0 }
type Mode = keyof typeof modes
const ready = { timeout: 60000 }
const lookup = { timeout: 20000 }

test('survey Sol, earn an Unknown expedition and refuel in Sandbox', async ({ page }, info) => {
  const started = Date.now()
  const steps: unknown[] = []
  const errors: string[] = []
  const touch = !!info.project.use.hasTouch
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const press = (target: Locator) => (touch ? target.tap() : target.click())
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const choose = (name: string | RegExp) => press(button(name))
  const menu = page.getByRole('dialog', { name: 'Flight menu' })
  const alert = page.getByRole('alertdialog')
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas' })
  const star = atlas.locator('.identity small')
  const fare = atlas.locator('article .fuel')
  const canvas = page.locator('#space')
  const fuel = page.locator('.mass')
  const primary = page.locator('.flight .state small:first-child')
  const journal = journalChecks(page, press)
  const record = (stage: string, data: unknown) => {
    const elapsedMs = Date.now() - started
    steps.push({ stage, elapsedMs, data })
    console.log(info.project.name, stage, elapsedMs)
  }
  async function capture(stage: string, data: unknown) {
    record(stage, data)
    await page.screenshot({ path: info.outputPath(stage + '.png') })
  }

  async function flight(stage: string, system: string, kg: number, alias?: string) {
    await expect(menu).toBeHidden(ready)
    await expect(atlas).toBeHidden(ready)
    await expect(canvas).toBeFocused(ready)
    await expect(page.locator('.factor')).toHaveText('1×')
    await expect(fuel).toHaveText(kg + ' kg')
    if (alias) {
      await expect(primary).toHaveText(alias)
      await expect(primary).toBeVisible()
      await expect(primary).toBeInViewport()
    }
    const picture = await canvas.evaluate((node: HTMLCanvasElement) => {
      const mark = (name: string) => performance.getEntriesByName(name).at(-1) as PerformanceMark
      return {
        system: mark('sky-submitted')?.detail?.system,
        preset: mark('scene-budget')?.detail?.views.at(-1)?.preset,
        backend: node.dataset.backend,
        dpr: window.devicePixelRatio,
        width: node.width,
        height: node.height,
        temporary: !!document.querySelector('[data-scene-quality="temporary"]'),
      }
    })
    expect(picture.system).toBe(system)
    await capture(stage, { ...picture, kg, primary: await primary.textContent() })
  }

  async function flights(section = 'New & saved flights') {
    await choose('Flights')
    await choose(section)
  }
  async function survey({ label, id }: { label: string; id: string }) {
    // A jump can leave the ship in orbit with no explicit survey target.
    await choose('Select target')
    await choose(label)
    const target = button('Select target')
    await expect(target).toHaveAccessibleDescription(label)
    await expect(target).toHaveJSProperty('value', id)
    const start = Date.now()
    await choose(/^Scan/)
    await expect(button(/^Collect/)).toBeEnabled({ timeout: 45000 })
    const scanMs = Date.now() - start
    await choose(/^Collect/)
    await expect(button(/^Inspect/)).toBeEnabled()
    record('sample ' + label, { scanMs, id, target: await target.innerText() })
    await flights('Flight journal')
  }
  async function launch(mode: 'unknown' | 'sandbox') {
    await choose('New flight')
    await menu.getByRole('textbox', { name: 'Seed', exact: true }).fill(String(seeds[mode]))
    if (mode === 'sandbox') await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
    await press(menu.locator('.launch[data-mode="' + mode + '"]'))
    const title = mode === 'sandbox' ? 'Sandbox · Earth' : modes[mode]
    await expect(alert).toHaveAccessibleName('Start ' + title + '?')
    await expect(alert).toContainText('Seed ' + seeds[mode])
    await choose('Start flight')
    await flight(mode, mode === 'unknown' ? home : 'sun', 18000)
  }

  const revisions = new Map<Mode, number>()
  async function exportFlight(mode: Mode) {
    await expect(menu.getByRole('heading', { level: 2 })).toHaveText(modes[mode])
    const { version, revision } = await autosaved(page, mode)
    await expect(button('Load ' + modes[mode])).toHaveAccessibleDescription(
      new RegExp('worlds? surveyed · ' + (await savedTime(page, mode))),
    )
    // The ordinary Export button gives the pilot exact, unrounded evidence.
    const [file] = await Promise.all([
      page.waitForEvent('download', lookup),
      choose('Export ' + modes[mode]),
    ])
    const path = info.outputPath(mode + '-' + revision + '.json')
    await file.saveAs(path)
    const { header, record: saved }: { header: SlotHeader; record: FlightRecord } = JSON.parse(
      await readFile(path, 'utf8'),
    )
    const { snapshot, events } = saved.voyage
    expect(saved.version).toBe(version)
    expect(header).toEqual({ mode, seed: seeds[mode], revision, time: snapshot.time })
    expect(header.revision).toBeGreaterThan(revisions.get(mode) ?? 0)
    revisions.set(mode, header.revision)
    expect(snapshot.journal).toMatchObject({ mode, seed: seeds[mode] })
    record('autosave ' + mode, {
      header,
      fuel: snapshot.ship.fuel,
      journal: snapshot.journal,
      events,
    })
    return saved.voyage
  }
  async function load(mode: Mode) {
    await flights()
    await choose('Load ' + modes[mode])
    const when = await savedTime(page, mode)
    await expect(alert).toContainText(new RegExp('worlds? surveyed · ' + when))
    if (touch && mode === 'sol') {
      expect(when).not.toContain('today')
      await capture('next-day', await alert.innerText())
    }
    await choose('Cancel')
    await expect(button('Load ' + modes[mode])).toBeFocused()
    await choose('Load ' + modes[mode])
    await choose('Load flight')
  }

  async function galaxy(here: string) {
    await choose('Open map')
    await choose(/^Galaxy/)
    await expect(atlas.locator('.sampleBar span')).toContainText('local', lookup)
    await expect(star).toHaveText(here + ' · Here')
    await choose('Browse stars')
  }
  async function jump(destination: string) {
    const campaign = destination === away
    await galaxy(campaign ? home : 'sun')
    await choose('Survey targets')
    await expect(star).toHaveText(destination + ' · Unvisited', lookup)
    const cost = campaign ? '500 kg' : '≈166.67 kg'
    const cooldown = campaign ? 60 : 20
    const terms =
      'Cost ' + cost + ' · Aboard 18000 kg Cooldown 0 s now · ' + cooldown + ' s after jump'
    await expect(fare).toHaveText(terms, lookup)
    if (campaign) {
      await expect(atlas.locator('canvas')).toBeInViewport()
      await capture('survey-route', await atlas.locator('aside > article').innerText())
    }
    await choose('Review jump')
    const review = page.getByRole('dialog', { name: /^Jump to / })
    await expect(review).toContainText(destination + ' ·')
    await expect(review).toContainText(terms)
    if (campaign) {
      await capture('jump-review', await review.innerText())
      await choose('Cancel')
      await expect(star).toHaveText(destination + ' · Unvisited')
      await expect(fare).toHaveText(terms)
      await choose('Review jump')
      await expect(review).toContainText(terms)
    }
    record('departure', await review.innerText())
    await choose('Confirm jump')
    await flight(campaign ? 'arrival' : 'sandbox-arrival', destination, campaign ? 17500 : 17833)
  }

  async function returnQuote() {
    await galaxy(away)
    await page.getByRole('textbox', { name: 'Exact star ID' }).fill(home)
    await choose('Look up')
    await expect(star).toHaveText(home + ' · Visited', lookup)
    await expect(fare).toContainText('Cost 500 kg · Aboard 17500 kg', lookup)
    return fare.innerText()
  }

  try {
    await page.goto('/play')
    await page.getByRole('button', { name: 'Fly on my own' }).click()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    const root = page.url()
    expect(root).toBe(new URL('/play', info.project.use.baseURL).href)
    const build = await page.locator('html').getAttribute('data-build')
    expect(build).toMatch(/^[0-9a-f]{40}$/)
    record('build', { root, build, viewport: page.viewportSize(), touch })
    await flight('opening', 'sun', 18000)

    await survey(earth)
    await journal.balance('4 data · 2 resources')
    await journal.select(earth, 1)
    await journal.rename('Blue Harbour')
    const solEntry = await journal.read(earth, 'Blue Harbour')
    await capture('named-earth', solEntry)
    await choose('Return to flight')
    await flights()
    const original = await exportFlight('sol')
    expect(original.snapshot.journal).toMatchObject({
      data: 4,
      resources: 2,
      sampled: ['earth'],
      upgrades: { engine: 0 },
      discoveries: [{ bodyId: 'earth', name: 'Blue Harbour', first: true }],
    })
    await choose('Return to flight')
    const reserve = await page.locator('.reserve').innerText()
    await flights('Upgrades')
    await capture('engine-paid', await journal.buy('Main engine'))
    await choose('Return to flight')
    await expect(page.locator('.reserve')).not.toHaveText(reserve)
    await flights()
    const upgraded = await exportFlight('sol')
    expect(upgraded.snapshot.journal).toMatchObject({
      data: 1,
      resources: 1,
      upgrades: { engine: 1 },
      discoveries: original.snapshot.journal.discoveries,
    })
    expect(upgraded.snapshot.ship.fuel).toBe(original.snapshot.ship.fuel)
    expect(upgraded.snapshot.ship.deltaV).toBeGreaterThan(original.snapshot.ship.deltaV)
    await launch('unknown')

    await survey(ocean)
    await journal.balance('4 data · 2 resources')
    await journal.select(ocean, 1)
    const homeEntry = await journal.read(ocean, 'World 1')
    await capture('home-ocean', homeEntry)
    await capture('drive-paid', await journal.buy('Jump drive'))
    await choose('Return to flight')
    await jump(away)
    const firstQuote = await returnQuote()
    await expect(atlas.locator('article [role=status]')).toContainText('Drive cooling')
    await expect(button('Review jump')).toBeDisabled()
    await capture('cooling', firstQuote)
    await choose('Return to flight')

    await survey(rock)
    await journal.balance('6 data · 3 resources')
    await journal.select(rock, 2)
    await journal.read(rock, 'Survey 2')
    await journal.rename('Basalt Reach', 'world 1')
    const destination = await journal.read(rock, 'Basalt Reach')
    await capture('named-arrival', destination)
    await choose('Return to flight')
    await flights()
    const expedition = await exportFlight('unknown')
    expect(expedition.snapshot).toMatchObject({
      system: { id: away },
      ship: { frameId: rock.id, fuel: 17500 },
      targetId: rock.id,
      journal: {
        data: 6,
        resources: 3,
        upgrades: { jump: 1 },
        sampled: [ocean.id, rock.id],
        discoveries: [
          { bodyId: ocean.id, name: 'World 1', first: true },
          { bodyId: rock.id, name: 'Basalt Reach', first: true },
        ],
      },
    })
    expect(expedition.events.filter((e) => e.kind === 'arrival')).toMatchObject([
      { systemId: away },
    ])

    await page.reload()
    expect(page.url()).toBe(root)
    await expect(page.locator('html')).toHaveAttribute('data-build', build!)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    const loadStarted = Date.now()
    await load('unknown')
    await flight('restored', away, 17500, 'Basalt Reach')

    // A changed target distinguishes a fresh autosave of the restored flight
    // from a second export of the original expedition.
    await choose('Select target')
    await choose('No target')
    await expect(button('Select target')).toHaveJSProperty('value', '')
    await flights()
    const restored = await exportFlight('unknown')
    expect(restored.snapshot.targetId).toBeNull()
    expect(restored.snapshot.time).toBeGreaterThan(expedition.snapshot.time)
    expect(restored.snapshot.ship.fuel).toBe(expedition.snapshot.ship.fuel)
    expect(restored.events).toEqual(expedition.events)
    const remaining = restored.snapshot.journal.cooldown
    expect(restored.snapshot.journal).toEqual({
      ...expedition.snapshot.journal,
      cooldown: remaining,
      objective: expect.any(String),
    })
    const prior = expedition.snapshot.journal.cooldown
    expect(remaining).toBeLessThanOrEqual(prior)
    expect(remaining).toBeGreaterThanOrEqual(prior - (Date.now() - loadStarted) / 1000 - 1)
    await choose('Return to flight')

    await flights('Flight journal')
    await journal.balance('6 data · 3 resources')
    await journal.select(ocean, 2)
    expect(await journal.read(ocean, 'World 1')).toEqual(homeEntry)
    await journal.select(rock, 2)
    expect(await journal.read(rock, 'Basalt Reach')).toEqual(destination)
    await choose('Upgrades')
    await journal.level('Jump drive', 1)
    await choose('Return to flight')

    // Cooldown consumes unpaused real time. Coast through the interval still
    // owed in the exported save and require a fresh, eligible fare afterwards.
    expect(remaining).toBeGreaterThanOrEqual(0)
    expect(remaining).toBeLessThanOrEqual(60)
    await expect(page.locator('.factor')).toHaveText('1×')
    if (remaining > 0) await page.waitForTimeout(Math.ceil(remaining * 1000) + 1500)
    record('recharged', await returnQuote())
    await expect(fare).toContainText('Cooldown 0 s now')
    await expect(button('Review jump')).toBeEnabled()
    await choose('Return to flight')

    await flights()
    await launch('sandbox')
    await flights('Upgrades')
    await capture('all-upgrades', await journal.sandbox())
    await choose('Return to flight')
    await jump(sandboxStar)
    await flights()
    await choose('Service')
    await choose('Refuel')
    await expect(alert).toContainText('Free service')
    await choose('Cancel')
    await choose('Return to flight')
    await expect(fuel).toHaveText('17833 kg')
    await flights()
    await choose('Service')
    await choose('Refuel')
    await capture('service-review', await alert.innerText())
    await choose('Confirm service')
    await flight('refuelled', sandboxStar, 18000)
    await expect
      .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
      .toMatchObject({ version: 7, system: sandboxStar, fuel: 18000 })

    // Advance only the next visit's calendar. Playwright's full clock
    // replaces animation timing and hides the renderer's performance marks.
    if (touch) {
      await page.addInitScript(() => {
        const native = Date
        const tomorrow = () => native.now() + 86_400_000
        window.Date = new Proxy(native, {
          construct: (date, args) => Reflect.construct(date, args.length ? args : [tomorrow()]),
          apply: () => new native(tomorrow()).toString(),
          get: (date, key) => (key === 'now' ? tomorrow : Reflect.get(date, key)),
        })
      })
      await page.reload()
      await flight('next-day-sandbox', sandboxStar, 18000)
    }
    await load('sol')
    await flight('restored-sol', 'sun', 18000, 'Blue Harbour')
    await flights('Flight journal')
    await journal.balance('1 data · 1 resource')
    await journal.select(earth, 1)
    expect(await journal.read(earth, 'Blue Harbour')).toEqual(solEntry)
    await choose('Upgrades')
    await journal.level('Main engine', 1)
    await choose('Return to flight')
    await expect(canvas).toBeFocused()
    expect(errors).toEqual([])
    record('complete', await fuel.innerText())
  } finally {
    await writeFile(info.outputPath('receipt.json'), JSON.stringify({ steps, errors }, null, 2))
  }
})
