import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { openReturn, press } from './menu'
import { flightStorage } from '../e2e/flightStorage'

// The public display's detached readings. Never send input to a controller.
type Picture = {
  tick: number
  time: number
  fuel: number
  relativeSpeed: number
  air: { pressurePa: number; dynamicPa: number }
  shield: { temperatureK: number }
  bodyFixedUp: { x: number; y: number; z: number }
  generation?: number
  contact?: { stats: { padClearance: number } }
  permitted?: boolean
  streak?: number
  padGap?: number
}

type Report = {
  mapWidth: 4096 | 8192
  status: string
  backend: string
  side: number
  frames: number
  active: { picture: Picture }
  requests: { action: string; tick: number; time: number }[]
}

declare global {
  interface Window {
    readReturn(): Report
  }
}

function continuity(a: Picture, b: Picture) {
  expect(b.tick).toBeGreaterThan(a.tick)
  expect(b.time - a.time).toBeCloseTo((b.tick - a.tick) / 60, 2)
  expect(b.fuel).toBeGreaterThan(0)
  expect(b.fuel).toBeLessThan(a.fuel)
  if (a.generation !== undefined) expect(b.generation).toBe(a.generation)
  // Compare the site on rotating Earth, not inertial coordinates.
  const p = a.bodyFixedUp
  const q = b.bodyFixedUp
  expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) * 6_371_000).toBeLessThan(10)
}

test('return from orbit, land, lift off under power and fly again', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const save = (name: string, data: unknown) =>
    writeFileSync(info.outputPath(name + '.json'), JSON.stringify(data, null, 2))
  const shot = (name: string) => page.screenshot({ path: info.outputPath(name + '.png') })
  const panel = page.locator('#return-transfer')
  const select = (name: string) => press(panel.getByRole('button', { name, exact: true }), touch)
  const command = (name: string) => page.locator(`main button[data-command="${name}"]`)
  const gauge = (label: string) =>
    page
      .locator('.return-gauges dl div')
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator('dd')
  const read = () => page.evaluate(() => window.readReturn())

  async function prepare() {
    await openReturn(page, touch)
    await select('Prepare return')
    await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60000 })
  }

  // The in-game setting alone must hold the sunset preview. The other
  // project leaves both motion preferences unset.
  if (touch)
    await page.addInitScript(() =>
      localStorage.setItem('thegreatunknown.settings.v1', '{"reducedMotion":true}'),
    )
  await page.goto('/play?mode=sol')
  const build = await page.locator('html').getAttribute('data-build')
  expect(build).toMatch(/^[0-9a-f]{40}$/)
  await prepare()
  const space = await page.locator('#space').elementHandle()
  const mass = page.locator('.fuel .mass')
  const fuel = await mass.innerText()
  expect(fuel).toMatch(/\d+ kg$/)
  await shot('prepared')
  await select('Cancel')
  await expect(panel).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
  expect(await space.evaluate((canvas) => canvas === document.querySelector('#space'))).toBe(true)
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(mass).toHaveText(fuel)
  await prepare()
  const original = (await flightStorage(page, 'sol'))?.slot
  expect(original).toMatchObject({ mode: 'sol', frame: 'earth', target: 'earth' })
  await select('Transfer')

  async function arrive(stage: string, next: string) {
    await page.waitForFunction(
      (goal) => {
        const state = document.querySelector('main')?.dataset.stage
        return state && [goal, 'error', 'refused', 'stopped', 'closed'].includes(state)
      },
      stage,
      { polling: 300, timeout: 300000 },
    )
    const report = await read()
    save(stage, report)
    console.log(stage, report.status, report.backend, report.frames, report.active?.picture.tick)
    expect(report.status).toBe(stage)
    await expect(command(next)).toBeInViewport({ ratio: 1 })
    await expect(command(next)).toBeEnabled()
    await shot(stage)
    return report.active.picture
  }

  const ready = await arrive('ready', 'begin')
  await expect(page.locator('.ri-brief')).toContainText('relative to Earth’s rotating surface')
  await expect(gauge('Surface m/s')).toHaveText(ready.relativeSpeed.toFixed(0))
  await expect(page.locator('#space')).toHaveCount(0)
  if (touch) expect((await read()).mapWidth).toBe(4096)
  await expect(command('abort')).toBeEnabled()
  await expect(command('speed')).toHaveAttribute('aria-pressed', 'true')
  // Native callback intervals include browser scheduling and screenshots.
  // Display counters in each report separately identify published pictures.
  const intervals = await page.evaluateHandle(() => {
    const samples: number[] = []
    let last = performance.now()
    function frame() {
      const now = performance.now()
      samples.push(now - last)
      last = now
      if (samples.length < 60000) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    return samples
  })
  async function fly(action: string, stage: string, next: string) {
    await press(command(action), touch)
    return arrive(stage, next)
  }
  try {
    // The thrusters clear Meridian before the burn that would hit it.
    await press(command('begin'), touch)
    await expect(page.locator('main')).toHaveAttribute('data-stage', 'clearing')
    await expect(page.getByRole('heading', { name: 'Clearing the station' })).toBeVisible()
    await shot('clearing')
    const entry = await arrive('brake', 'brake')
    await expect(gauge('Ambient Pa')).toHaveText(entry.air.pressurePa.toFixed(1))
    await expect(gauge('Dynamic Pa')).toHaveText(entry.air.dynamicPa.toFixed(1))
    await expect(gauge('Shield K')).toHaveText(entry.shield.temperatureK.toFixed(1))
    // The 300 m/s deorbit burn spends about 1.6 t on the way here.
    expect(ready.fuel - entry.fuel).toBeGreaterThan(1500)
    expect(errors).toEqual([])
    // CI ends here. The rest takes many more minutes in software rendering.
    if (process.env.M4_FIRST_BURN) return
    const approach = await fly('brake', 'approach', 'approach')
    await expect(gauge('Dynamic kPa')).toHaveText((approach.air.dynamicPa / 1000).toFixed(1))
    const held = await fly('approach', 'offer', 'descend')
    await expect(command('defer')).toHaveAccessibleDescription(/before 830 m AGL \(about \d+ s\)/)
    // Reading the options takes longer than the typical live descent window.
    await page.waitForTimeout(20_000)
    expect((await read()).active.picture).toEqual(held)
    await press(command('defer'), touch)
    await expect(command('speed')).toBeDisabled()
    await expect(command('speed')).toHaveText('Real time')
    await expect.poll(async () => (await read()).active.picture.tick).toBeGreaterThan(held.tick)
    await fly('pause', 'paused', 'resume')
    await expect(command('resume')).toHaveAccessibleDescription(/After Resume,.*before 830 m AGL/)
    await fly('resume', 'deferred', 'descend')
    await fly('descend', 'checkpoint', 'lower')
    await expect(command('speed')).toHaveAttribute('aria-pressed', 'true')
    const gate = await fly('lower', 'gate', 'land')
    const ground = await fly('land', 'supported', 'depart')
    continuity(gate, ground)
    expect(ground.permitted).toBe(true)
    expect(ground.streak).toBeGreaterThanOrEqual(120)
    expect(ground.generation).toBeDefined()

    // Switch cameras and leave the mission clock parked while the pilot
    // looks ahead to sunset. Each return must publish the same landing.
    async function sameLanding(side: number) {
      await expect(page.locator('main')).toHaveAttribute('data-stage', 'supported', {
        timeout: 60000,
      })
      const restored = await read()
      expect(restored.side).toBe(side)
      expect(restored.active.picture).toEqual(ground)
      await expect(command('depart')).toBeEnabled()
    }
    for (const side of [-1, 2]) {
      await press(command('reverse'), touch)
      await sameLanding(side)
    }
    await shot('cockpit')
    await press(command('sunset'), touch)
    const sunset = page.getByRole('group', { name: 'Sunset preview' })
    const slider = sunset.getByRole('slider')
    await expect(slider).toBeEnabled({ timeout: 45000 })
    await expect(
      sunset.getByRole('button', { name: touch ? 'Play 30×' : 'Pause 30×' }),
    ).toBeVisible()
    await expect(slider).toHaveAttribute('aria-valuetext', /from landing/)
    await shot('sunset')
    await slider.press('End')
    await expect(sunset.getByRole('button', { name: 'Replay' })).toBeEnabled()
    await shot('twilight')
    await press(sunset.getByRole('button', { name: 'Back to ship' }), touch)
    await sameLanding(2)
    await press(command('reverse'), touch)
    await sameLanding(1)
    const exit = await fly('depart', 'choice', 'ascent')
    continuity(ground, exit)
    expect(exit.contact?.stats.padClearance).toBeGreaterThanOrEqual(5)
    const ascent = await fly('ascent', 'hold', 'hover')
    continuity(exit, ascent)
    expect(ascent.tick - exit.tick).toBe(60)
    expect(ascent.padGap).toBeGreaterThan(exit.contact!.stats.padClearance)
    const hover = await fly('hover', 'complete', 'close')
    continuity(ascent, hover)
    expect(hover.tick - exit.tick).toBe(1800)
    expect(Math.abs(hover.padGap! - 20)).toBeLessThan(1)
    expect(hover.relativeSpeed).toBeLessThan(0.5)
    await expect(gauge('Pads m')).toHaveText(hover.padGap!.toFixed(1))
    const { requests } = await read()
    for (const [action, held] of [
      ['land', gate],
      ['depart', ground],
      ['ascent', exit],
      ['hover', ascent],
    ] as const) {
      expect(requests.filter((r) => r.action === action)).toEqual([
        { action, tick: held.tick, time: held.time },
      ])
    }
  } finally {
    save('frames', {
      build,
      viewport: page.viewportSize(),
      errors,
      rafMs: await intervals.jsonValue(),
    })
  }

  await press(command('close'), touch)
  await expect(page.locator('main')).toHaveAttribute('data-stage', 'closed')
  await shot('closed')
  await press(command('restart'), touch)
  // Restart resumes the autosave on /play. Only a fresh orbit has the
  // launch history needed to forecast another Earth Return.
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await press(button('Flights'), touch)
  await press(button('Earth Return'), touch)
  await expect(panel).toHaveAttribute('data-phase', 'unavailable')
  await expect(panel).toContainText('Loaded flights')
  const resumed = (await flightStorage(page, 'sol'))?.slot
  expect(resumed).toMatchObject({ mode: 'sol', frame: 'earth', target: 'earth' })
  expect(resumed?.fuel).toBe(original?.fuel)
  await shot('resumed')
  await select('Fresh orbit')
  await select('Start Earth Exploration')
  await expect(panel).toHaveAttribute('data-phase', 'offer', { timeout: 30000 })
  await expect(button('Prepare return')).toBeVisible()
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(resumed)
  await expect(page.locator('html')).toHaveAttribute('data-build', build!)
  await shot('restarted')
  expect(errors).toEqual([])
})
