import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { FlightRecord, SlotHeader } from '../../src/core/contracts'
import { autosaved } from '../e2e/flightAutosave'

// Fly the production route in real time. No clock shim, input injection
// into the simulation, imported flight or direct access to the game state.
test('four reviewed finite burns from Sol to a paid Moon sample', async ({ page }, info) => {
  test.setTimeout(3600_000)
  const build = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const start = Date.now()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const el = (s: string) => page.locator(s)
  const read = async (s: string) => (await el(s).textContent())?.trim() ?? ''
  const key = (s: string) => page.keyboard.press(s)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  const panel = page.getByRole('dialog', { name: 'Orbit planner' })
  const objective = el('.objective')
  const factor = el('.factor')
  const fuel = el('.mass')
  const primary = el('.state small').first()
  const execute = button('Execute next burn')
  const coastAndExecute = panel.getByRole('button', {
    name: /^Coast at \d+× and execute next burn$/,
  })
  const title = panel.locator('.course span')
  let kg = 18_000

  function log(event: string, data: unknown) {
    const line = JSON.stringify({ build, event, ms: Date.now() - start, data })
    console.log(line)
    appendFileSync(info.outputPath('flight.jsonl'), line + '\n')
  }
  async function capture(stage: string) {
    const sample = await page.evaluate(() => {
      const value = (s: string) => document.querySelector(s)?.textContent?.trim()
      const flight = !document.querySelector('.tgu-orbit[open]')
      return {
        viewport: [innerWidth, innerHeight, devicePixelRatio],
        backend: document.querySelector('#space')?.getAttribute('data-backend'),
        ...(flight
          ? {
              primary: value('.state small'),
              warp: value('.factor'),
              fuel: value('.mass'),
              height: value('.alt'),
              objective: value('.objective'),
              target: value('.choose .name'),
              guidance: value('.guidance:not([hidden]) .phase'),
              ignition: value('.guidance:not([hidden]) .ignition'),
              duration: value('.guidance:not([hidden]) .duration'),
            }
          : {
              course: value('.lunar:not([hidden]) .course span'),
              time: value('.epochNote'),
              live: value('.live'),
              budget: value('.budget'),
              forecast: value('.forecast'),
              apsides: value('.apsides'),
              closest: value('.approach'),
            }),
      }
    })
    log(stage, sample)
    await page.screenshot({ path: info.outputPath(stage + '.png') })
  }
  async function chart() {
    await key('m')
    await expect(panel.locator('.live')).toContainText('Paused')
    await expect(panel.locator('.forecast')).toContainText('Forecast ready', { timeout: 180_000 })
  }
  async function leave() {
    await click('Return to flight')
    await expect(el('#space')).toBeFocused()
  }
  async function ramp(limit = 100_000) {
    await expect(factor).toHaveText('1×')
    for (const rate of [2, 5, 10, 100, 1000, 10000, 100000]) {
      const old = await read('.factor')
      if (old === '1×' && rate > 2) break
      await key(']')
      await expect(factor).not.toHaveText(old)
      if ((await read('.factor')) !== rate + '×' || rate === limit) break
    }
  }
  async function coast() {
    await ramp()
    await expect(factor).toHaveText('1×', { timeout: 240_000 })
  }
  async function draft() {
    return panel
      .locator('input[type=number]')
      .evaluateAll((nodes: HTMLInputElement[]) => nodes.map((n) => n.valueAsNumber))
  }
  async function burn(id: string, name: string, expected?: number[] | number) {
    await expect(title).toHaveText(name)
    const reference = Number(/T₀ ([\d.]+) s/.exec(await read('.epochNote'))?.[1])
    expect(reference).toBeGreaterThanOrEqual(21_074_220)
    await click('Moon course')
    await expect(button('Fill draft')).toBeEnabled()
    await capture(id + '-offer')
    await click('Fill draft')
    await expect(button('Add burn')).toBeEnabled()
    await expect(execute).toBeDisabled()
    const [offset, ...velocity] = await draft()
    const time = reference + offset!
    const clipped = await panel
      .locator('[name=time]')
      .evaluate((n) => n.scrollWidth - n.clientWidth)
    log(id + '-inputs', { reference, offset, time, velocity, clipped })
    expect(clipped).toBeLessThan(3)
    expect(Number.isInteger(time)).toBe(true)
    if (typeof expected === 'number') {
      // The visible closest delay rounds to seconds, the burn to minutes.
      expect(time % 60).toBe(0)
      expect(Math.abs(time - expected)).toBeLessThanOrEqual(30.5)
      expect(velocity).toEqual([-600, 0, 0])
    } else if (expected) expect([time, ...velocity]).toEqual(expected)
    else {
      expect(velocity[0]).toBeLessThan(0)
      expect(velocity.slice(1)).toEqual([0, 0])
      expect(time).toBeGreaterThan(reference)
    }
    await capture(id + '-draft')
    await click('Add burn')
    await expect(panel.locator('.forecast')).toContainText(/Forecast ready.*1 of 1 burns covered/, {
      timeout: 180_000,
    })
    await expect(coastAndExecute).toBeEnabled()
    await expect(button('Fill draft')).toBeHidden()
    expect(await draft()).toEqual([offset, ...velocity])
    await capture(id + '-plan')
    await leave()
    await expect(fuel).toHaveText(kg + ' kg')
    await coast()
    await expect(objective).toContainText(/approaching burn/i)
    log(id + '-alert', await read('.objective'))
    await chart()
    await expect(execute).toBeEnabled()
    const note = await read('.epochNote')
    const now = Number(/T₀ ([\d.]+) s/.exec(note)?.[1])
    expect(now).toBeGreaterThan(reference)
    const [shown, ...reviewed] = await draft()
    expect(reviewed).toEqual(velocity)
    // An elapsed T+ may be rounded. The planner still publishes the exact delay.
    const exact = /Exact T\+ ([\d.]+) s/.exec(note)?.[1]
    if (exact) {
      expect(shown).toBe(Number(Number(exact).toFixed(3)))
      await expect(panel.locator('[name=time]')).toHaveAccessibleDescription(
        `Rounded. Exact T+ ${exact} s.`,
      )
    }
    expect((exact ? Number(exact) : shown!) + now).toBe(time)
    await capture(id + '-review')
    await execute.click()
    await expect(el('.guidance')).toBeVisible()
    await expect(objective).toContainText('Burn armed')
    expect(parseFloat(await read('.ignition'))).toBeGreaterThanOrEqual(30)
    await capture(id + '-armed')
    await expect(el('.phase')).toContainText('burning', { timeout: 240_000 })
    await expect(el('.ignition')).toHaveText('Firing')
    await capture(id + '-ignition')
    await expect(objective).toContainText(
      /Burn (complete|late|drift|fuel|cancelled|aborted|residual)/i,
      {
        timeout: 1200_000,
      },
    )
    await expect(objective).toContainText('Burn complete · 0.000 m/s remaining')
    await expect(el('.thrust')).toHaveText('0%')
    await capture(id + '-cutoff')
    const remaining = parseInt(await read('.mass'))
    // Include the dry ship. Alignment costs extra, and the HUD rounds kg.
    const ideal = (kg + 6000) * Math.exp(-Math.hypot(...velocity) / (450 * 9.80665)) - 6000
    log(id + '-debit', { kg, remaining, ideal })
    expect(remaining).toBeLessThanOrEqual(ideal + 1)
    expect(remaining).toBeGreaterThanOrEqual(ideal - 6)
    expect(remaining).toBeLessThan(kg)
    expect(remaining).toBeGreaterThan(0)
    kg = remaining
    await chart()
    await expect(execute).toBeDisabled()
  }

  await page.goto('/play?mode=sol')
  await expect(el('body')).toHaveAttribute('data-flight', 'active', { timeout: 90_000 })
  await expect(el('html')).toHaveAttribute('data-build', build)
  await expect(fuel).toHaveText('18000 kg')
  await capture('opening')
  await click('Skip lesson')
  await key(',')
  await el('dialog .quality label').filter({ hasText: 'low' }).click()
  await el('dialog [name=scale]').press('Home')
  await expect(el('dialog [name=scale]')).toHaveValue('0.5')
  await key('Escape')
  await expect(el('#space')).toBeFocused()
  await key('f')
  await expect(el('.scan')).toContainText('Collect', { timeout: 90_000 })
  await key('c')
  await expect(objective).toContainText('Earth orbital dust · +2 resources')
  await click('Select target')
  await click('Moon')
  await expect(el('.choose .name')).toHaveText('Moon')
  await capture('target')
  await chart()
  await burn('departure', 'Depart Earth', [21_079_830, 3128, 0, 0])
  await burn('correction', 'Correct approach', [21_133_820, -223, 721, 85])
  await expect(title).toHaveText('Coast to the Moon')
  await click('Moon course')
  await expect(button('Fill draft')).toBeHidden()
  await capture('coast')
  await leave()
  for (let i = 0; i < 4 && (await primary.textContent()) !== 'Moon'; i++) {
    await coast()
    await capture('crossing-' + i)
  }
  await expect(primary).toHaveText('Moon')
  await chart()
  await expect(el('.apsides')).toContainText('Ap unbound')
  const encounter = Number(/T₀ ([\d.]+) s/.exec(await read('.epochNote'))?.[1])
  const eta = /\+(\d+):(\d+):(\d+)$/.exec(await read('.approach'))
  if (!eta) throw Error('Missing closest approach to Moon')
  const seconds = Number(eta[1]) * 3600 + Number(eta[2]) * 60 + Number(eta[3])
  await burn('capture', 'Brake at Moon', encounter + seconds)
  const radii = async () => {
    const match = /Pe (\d+) km · Ap (\d+) km/.exec(await read('.apsides'))
    if (!match) throw Error('Missing bound lunar apsides')
    return { pe: Number(match[1]), ap: Number(match[2]) }
  }
  const high = await radii()
  expect(high.pe).toBeGreaterThan(6000)
  expect(high.ap).toBeLessThan(10000)
  await capture('bound')
  await burn('lower', 'Lower periapsis')
  const low = await radii()
  expect(low.pe - 1737.4).toBeGreaterThan(16)
  expect(low.pe - 1737.4).toBeLessThan(500)
  await expect(title).toHaveText('Sample pass')
  await click('Moon course')
  await expect(button('Fill draft')).toBeHidden()
  await capture('low')
  await leave()

  const descend = async (km: number) => {
    await expect
      .poll(async () => parseFloat(await read('.alt')), {
        timeout: 300_000,
        intervals: [100],
      })
      .toBeLessThan(km)
  }
  async function slowAt(km: number) {
    await expect(factor).toHaveText('100×')
    await descend(km)
    for (let i = 0; i < 4; i++) await key('[')
    await expect(factor).toHaveText('1×')
  }
  await ramp(1000)
  await descend(1700)
  await key('[')
  await slowAt(760)
  expect(parseFloat(await read('.alt'))).toBeGreaterThan(500)
  await key('f')
  await expect(objective).toContainText('Scanning Moon')
  await expect(el('.scan')).toContainText('Collect', { timeout: 90_000 })
  await capture('survey')
  await key('c')
  await expect(objective).toContainText('Approach within 500 km')
  await capture('too-high')
  await ramp(100)
  await slowAt(380)
  await key('c')
  await expect(objective).toContainText('Moon orbital dust · +2 resources')
  await expect(fuel).toHaveText(kg + ' kg')
  await capture('sample')
  await key('c')
  await expect(objective).toContainText('already sampled')
  await chart()
  await expect(button('Moon course')).toBeHidden()
  const later = await radii()
  expect(Math.abs(later.pe - low.pe)).toBeLessThan(2)
  expect(Math.abs(later.ap - low.ap)).toBeLessThan(2)
  await leave()

  await click('Flights')
  await click('New & saved flights')
  const slot = await autosaved(page, 'sol')
  expect(slot).toMatchObject({ frame: 'moon', target: 'moon', surveys: 2 })
  const download = page.waitForEvent('download')
  await click('Export Exploration · Earth')
  const path = info.outputPath('sample.json')
  await (await download).saveAs(path)
  const { header, record }: { header: SlotHeader; record: FlightRecord } = JSON.parse(
    readFileSync(path, 'utf8'),
  )
  expect(header).toMatchObject({ mode: 'sol', revision: slot.revision })
  expect(record.version).toBe(slot.version)
  const { ship, journal, nodes, targetId, time } = record.voyage.snapshot
  expect(nodes).toEqual([])
  expect(targetId).toBe('moon')
  expect(ship.frameId).toBe('moon')
  expect(Math.round(ship.fuel)).toBe(kg)
  // Independently reduce the exported lunar state, using SI and the
  // stock Moon GM and radius, after the finite burn and coast.
  const { position: p, velocity: v } = ship
  const mu = 4.90280011845755e12
  const r = Math.hypot(p.x, p.y, p.z)
  const energy = Math.hypot(v.x, v.y, v.z) ** 2 / 2 - mu / r
  expect(energy).toBeLessThan(0)
  const a = -mu / (2 * energy)
  const e = Math.hypot(1 - r / a, (p.x * v.x + p.y * v.y + p.z * v.z) / Math.sqrt(mu * a))
  expect(Math.abs((a * (1 - e)) / 1000 - later.pe)).toBeLessThan(1)
  expect(Math.abs((a * (1 + e)) / 1000 - later.ap)).toBeLessThan(1)
  expect(Math.abs(a * (1 - e) - 1_737_400 - 300_000)).toBeLessThan(20_000)
  expect(journal.sampled).toEqual(['earth', 'moon'])
  expect(journal.data).toBe(10)
  expect(journal.resources).toBe(4)
  log('receipt', { high, low, time, fuel: ship.fuel, energy, a, e, journal })
  expect(errors).toEqual([])
})
