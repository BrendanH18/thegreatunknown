import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { advance, installClock } from './clock'

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const orbit = (page: Page) => page.getByRole('dialog', { name: 'Orbit planner' })

async function ready(page: Page) {
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active')
  await expect(page.locator('html')).toHaveAttribute('data-build', sha)
  await expect(page.locator('.fuel')).toHaveText(/18000 kg/)
}

async function chart(page: Page) {
  await page.keyboard.press('m')
  const panel = orbit(page)
  await expect(panel.locator('.live')).toContainText('Paused')
  await expect(panel.locator('.forecast')).toContainText('Forecast ready')
  const details = panel.locator('details:has(.epochNote)')
  if (!(await details.evaluate((el) => el.hasAttribute('open')))) {
    await details.locator('summary').click()
  }
  await expect(panel.locator('.epochNote')).toBeVisible()
  return panel
}

async function plan(page: Page, offset: number, prograde: number, normal = 0, radial = 0) {
  const panel = orbit(page)
  for (const [key, value] of Object.entries({ time: offset, prograde, normal, radial })) {
    await panel.locator('input[name="' + key + '"]').fill(String(value))
  }
  await panel.getByRole('button', { name: 'Add burn' }).click()
  await expect(panel.locator('.forecast')).toContainText('1 of 1 burns covered')
  await expect(panel.locator('.execute')).toBeEnabled()
}

async function leave(page: Page) {
  await orbit(page).getByRole('button', { name: 'Return to flight' }).click()
  await expect(orbit(page)).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
}

async function arm(page: Page) {
  await orbit(page).getByRole('button', { name: 'Execute next burn' }).click()
  await expect(page.locator('.guidance')).toBeVisible()
  await expect(page.locator('.objective')).toContainText('Burn armed')
}

async function warp(page: Page, level = 7) {
  await expect(page.locator('.factor')).toHaveText(/^(1|1000)×$/)
  const initial = (await page.locator('.factor').innerText()) === '1000×' ? 5 : 0
  for (let i = initial; i < level; i++) await page.keyboard.press(']')
  await expect(page.locator('.factor')).toHaveText(level === 5 ? '1000×' : '100000×')
}

// Burn inputs are public T+ offsets. Record the exact reference alongside
// them so that the pilot can reconstruct the absolute epoch from the log.
const components = ['time', 'prograde', 'normal', 'radial'] as const

function reference(clock: string) {
  const epoch = Number(/T₀ (\d+(?:\.\d+)?) s/.exec(clock)?.[1])
  expect(epoch).toBeGreaterThan(21_074_000)
  return epoch
}

function approachTime(clock: string, closest: string) {
  const delay = /\+(\d+):(\d+):(\d+)$/.exec(closest)
  if (!delay) throw new Error('Missing time of lunar closest approach in ' + closest)
  const seconds = Number(delay[1]) * 3600 + Number(delay[2]) * 60 + Number(delay[3])
  return Math.round((reference(clock) + seconds) / 60) * 60
}

test('live clock and Abort leave the pending node safe before ignition', async ({ page }, info) => {
  await ready(page)
  await chart(page)
  const dialog = orbit(page)
  await dialog.locator('input[name=prograde]').fill('99999')
  await expect(dialog.locator('.validation')).toContainText('exceeds available')
  await expect(dialog.locator('.apply')).toBeDisabled()
  await expect(dialog.locator('.execute')).toBeDisabled()
  await plan(page, 120, 25)
  const epoch = async () =>
    reference(await dialog.locator('.epochNote').innerText()) +
    Number(await dialog.locator('input[name=time]').inputValue())
  const planned = await epoch()
  await arm(page)
  const time = page.locator('.ignition')
  await expect(time).toHaveText(/^\d+\.\d s$/)
  const before = parseFloat(await time.innerText())
  await expect.poll(async () => parseFloat(await time.innerText())).toBeLessThan(before)
  await page.getByRole('button', { name: 'Abort burn' }).click()
  await expect(page.locator('.objective')).toContainText('Burn aborted')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.screenshot({ path: info.outputPath('abort.png') })
  await chart(page)
  expect(await epoch()).toBeCloseTo(planned, 3)
  await expect(dialog.locator('input[name=prograde]')).toHaveValue('25')
  await expect(dialog.locator('input[name=normal]')).toHaveValue('0')
  await expect(dialog.locator('input[name=radial]')).toHaveValue('0')
  await expect(dialog.locator('.forecast')).toContainText('1 of 1 burns covered')
  await expect(dialog.locator('.execute')).toBeEnabled()
})

test('three explicit finite burns capture the Moon and remain there for an orbit', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(installClock)
  await ready(page)
  const factor = page.locator('.factor')
  const panel = orbit(page)
  const objective = page.locator('.objective')
  let previousFuel = 18000
  async function capture(event: string) {
    const data = await page.evaluate((fields) => {
      const read = (s: string) => document.querySelector(s)?.textContent?.trim() ?? ''
      const live = read('dialog[open] .live')
      return {
        ...window.lunarClock.snapshot(),
        backend: document.querySelector('#space')?.getAttribute('data-backend'),
        primary: live.split(' · ')[0] || read('.state small'),
        warp: read('.factor'),
        fuel: read('.fuel'),
        reserve: read('.reserve'),
        objective: read('.objective'),
        guidance: read('.guidance:not([hidden]) .phase'),
        ignition: read('.guidance:not([hidden]) .ignition'),
        duration: read('.guidance:not([hidden]) .duration'),
        components: Object.fromEntries(
          fields.map((key) => [
            key,
            document.querySelector<HTMLInputElement>('input[name="' + key + '"]')?.value ?? null,
          ]),
        ),
        live,
        budget: read('.budget'),
        speed: read('.speed'),
        range: read('.target .range'),
        target: read('.choose .name'),
        closest: read('.approach'),
        clock: read('.epochNote'),
        delay: read('.clock'),
        apsides: read('.apsides'),
        forecast: read('.forecast'),
      }
    }, components)
    appendFileSync(info.outputPath('flight.jsonl'), JSON.stringify({ sha, event, ...data }) + '\n')
    console.log(event, data.ticks, data.primary, data.fuel, data.clock || data.objective)
    await page.screenshot({ path: info.outputPath(event + '.png') })
    return data
  }

  // Reduce only the raster load, through the same preferences as a player.
  await page.keyboard.press(',')
  const scale = page.locator('dialog [name=scale]')
  await scale.press('Home')
  await expect(scale).toHaveValue('0.5')
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await page.getByRole('button', { name: 'Select target' }).click()
  await page.getByRole('button', { name: 'Moon', exact: true }).click()
  await expect(page.locator('.choose .name')).toHaveText('Moon')
  // One test reproduces the controller fixture. The other gives a pilot
  // about 31 s at normal speed before their first visit to the chart.
  const railsStart = info.project.name === 'webkit'
  if (railsStart) await warp(page, 5)
  await advance(page, railsStart ? 6 : 1855)
  await chart(page)
  const start = await capture('01-insertion')
  expect(Math.floor(reference(start.clock))).toBe(railsStart ? 21_074_320 : 21_074_250)

  async function execute(id: string, time: number, prograde: number, normal = 0, radial = 0) {
    const origin = reference(await panel.locator('.epochNote').innerText())
    await plan(page, time - Math.floor(origin), prograde, normal, radial)
    const planScreen = await capture(id + '-plan')
    expect(Number(planScreen.components.time) + Math.floor(reference(planScreen.clock))).toBe(time)
    expect(Number(planScreen.components.prograde)).toBe(prograde)
    expect(Number(planScreen.components.normal)).toBe(normal)
    expect(Number(planScreen.components.radial)).toBe(radial)
    await leave(page)
    await warp(page)
    await advance(page, 1500, '.factor', '1×')
    await expect(factor).toHaveText('1×')
    await expect(objective).toContainText('approaching burn')
    await chart(page)
    await expect(panel.locator('.execute')).toBeEnabled()
    await capture(id + '-review')
    await arm(page)
    await capture(id + '-armed')
    await advance(page, 6000, '.phase', 'burning')
    await expect(page.locator('.phase')).toContainText('burning')
    await expect(page.locator('.ignition')).toHaveText('Firing')
    await capture(id + '-ignition')
    await advance(page, 30000, '.objective', 'Burn complete')
    await expect(objective).toContainText('Burn complete · 0.000 m/s remaining')
    await expect(page.locator('.thrust')).toHaveText('0%')
    const end = await capture(id + '-cutoff')
    const kg = Number(/(\d+) kg/.exec(end.fuel)?.[1])
    expect(kg).toBeLessThan(previousFuel)
    expect(kg).toBeGreaterThan(0)
    previousFuel = kg
    await chart(page)
    await expect(panel.locator('.execute')).toBeDisabled()
  }

  await execute('02-departure', 21_079_830, 3128)
  await execute('03-correction', 21_133_820, -223, 721, 85)
  await leave(page)
  for (let i = 0; i < 3; i++) {
    await warp(page)
    await advance(page, 1200, '.factor', '1×')
    await expect(factor).toHaveText('1×')
    if ((await capture('04-encounter-' + i)).primary === 'Moon') break
  }
  await expect(page.locator('.state small').first()).toHaveText('Moon')
  await chart(page)
  const arrival = await capture('05-arrival')
  expect(arrival.live).toContain('Moon · Paused')
  expect(arrival.target).toBe('Moon')
  expect(arrival.apsides).toContain('Ap unbound')
  expect(arrival.closest).toContain('Moon centre')
  await execute('06-capture', approachTime(arrival.clock, arrival.closest), -600)
  const captured = await capture('07-bound')
  const radii = /Pe (\d+) km · Ap (\d+) km/.exec(captured.apsides)
  if (!radii) throw new Error('Missing bound turning radii in ' + captured.apsides)
  expect(Number(radii[1])).toBeGreaterThan(6000)
  expect(Number(radii[2])).toBeLessThan(10000)
  expect(previousFuel).toBe(2675)
  // Get an independent period from the two displayed radii and lunar GM.
  const a = (Number(radii[1]) + Number(radii[2])) * 500
  const period = 2 * Math.PI * Math.sqrt(a ** 3 / 4.9028e12)
  await leave(page)
  await warp(page)
  await advance(page, Math.ceil((period * 60) / 100000) + 1)
  await chart(page)
  const later = await capture('08-return')
  expect(reference(later.clock) - reference(captured.clock)).toBeGreaterThanOrEqual(period)
  expect(later.apsides).toBe(captured.apsides)
  expect(later.live).toContain('Moon · Paused')
  expect(later.primary).toBe('Moon')
  expect(later.fuel).toBe(captured.fuel)
  expect(errors).toEqual([])
})
