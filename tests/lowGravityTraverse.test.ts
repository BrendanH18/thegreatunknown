import { expect, it } from 'vitest'
import { landingRuntime } from '../src/physics/landingContact'
import { rateHover } from './fixtures/rateHover'

const sites = {
  mimas: { latitude: -15.150428901765366, longitude: 171.97114229999443 },
  dione: { latitude: 52.51569126083599, longitude: -88.80301080000208 },
}

function hover(id: keyof typeof sites, gap: number, seconds: number) {
  return rateHover(id, sites[id], gap, seconds)
}

it.each([
  ['mimas', 8],
  ['dione', 8],
  // The low sidestep prompt starts at 5.2 m, still above the 5 m climb warning.
  ['mimas', 5.1],
  ['dione', 5.1],
] as const)(
  'keeps crossing uneven ground on %s from %f m through the Rate lean and lands after braking',
  async (id, gap) => {
    await landingRuntime()
    const { step, rate, ship, settleAndLand } = hover(id, gap, 300)
    // Read at 10 Hz and give the pilot a full second for each tap.
    for (let i = 0; i <= 10; i++) expect(step().cue).toContain('East or North')
    rate(0, 1)
    let panel = step()
    let peak = 0
    for (let i = 0; panel.hazard && i < 400; i++) {
      expect(panel.hazard).toBe('Uneven ground')
      expect(panel.cue).toBe('Zero rates once clear')
      peak = Math.max(peak, panel.reading.tilt)
      panel = step()
    }
    expect(peak).toBeGreaterThan(25)
    for (let i = 0; i <= 10; i++) {
      if (i) panel = step()
      expect(panel.hazard).toBe('')
      expect(panel.cue).toContain('Zero rates to stop')
    }
    rate()
    panel = step()
    for (let i = 0; !panel.cue.includes('Settle') && i < 300; i++) {
      expect(panel.cue).not.toContain('Zero rates')
      panel = step()
    }
    for (let i = 0; i <= 10; i++) {
      if (i) panel = step()
      expect(panel.cue).toContain('choose Settle −0.5')
      expect(panel.hazard).toBe('')
      expect(panel.reading.tilt).toBeLessThan(5)
      expect(Math.hypot(panel.reading.east, panel.reading.north)).toBeLessThan(0.08)
    }
    await settleAndLand()
    expect(ship.fuel).toBeGreaterThan(0)
  },
)

it('interrupts the turn as rising ground on Dione brings the gap below 5 m', () => {
  const { step, rate } = hover('dione', 5.1, 300)
  for (let i = 0; i <= 10; i++) expect(step().cue).toContain('East or North')
  rate(0, 0, 1)
  let panel = step()
  for (let i = 0; panel.reading.gap > 5 && i < 100; i++) {
    expect(panel.cue).toBe('Zero rates once clear')
    panel = step()
  }
  expect(panel.reading.gap).toBeLessThanOrEqual(5)
  expect(panel.reading.tilt).toBeGreaterThan(25)
  for (let i = 0; i <= 10; i++) {
    if (i) panel = step()
    expect(panel.cue).toBe('Low gap · Zero rates, then climb')
  }
  rate()
  expect(step().cue).toBe('Low gap · Raise Vertical to climb')
})

it.each([
  [300, 'Low gap · Zero rates, then climb'],
  [30, 'Low fuel · Zero rates to stop'],
] as const)('still stops the lean just above the gear with %i s of hover fuel', (seconds, cue) => {
  const { step, rate } = hover('dione', 3.1, seconds)
  for (let i = 0; i <= 10; i++) expect(step().cue).toContain('East or North ±1 m/s')
  rate(0, 1)
  let panel = step()
  expect(panel.cue).toContain('Zero rates once clear')
  for (let i = 0; panel.reading.tilt < 10 && i < 20; i++) panel = step()
  expect(panel.reading.tilt).toBeGreaterThanOrEqual(10)
  expect(panel.reading.gap).toBeGreaterThan(3)
  expect(panel.reading.gap).toBeLessThan(3.2)
  expect(panel.cue).toBe(cue)
})
