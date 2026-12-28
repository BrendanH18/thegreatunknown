import { expect, it } from 'vitest'
import { arrivalTime } from '../../src/flight/arrival'
import { createProgression } from '../../src/game'
import { apsisSpeed, kepler } from '../../src/physics/kepler'
import { vec } from '../../src/physics/vectors'
import { createShip } from '../../src/ship'
import { transferAlternative } from '../../src/ui/jumpReserve'
import { cockpit } from './flight'
import { body, deltaVLeft, journey } from './transferFlight'

const request = { program: 'transfer', targetId: 'jupiter' } as const
const { journal } = createProgression('sandbox', 1)
const level = journal.upgrades.engine
const { mu, radius } = body('jupiter')

// Mars to Jupiter from arrivalTime + 544 days, just before and after
// leaving Io's frame. Keep the encounter fixed while varying only fuel.
const checkpoints = [
  {
    frame: 'io',
    time: 214_310_579.78225723,
    position: vec(4_915_774, 958_408, 6_023_736),
    velocity: vec(-12_109.09, -20_192.911, -2081.495),
  },
  {
    frame: 'jupiter',
    time: 214_310_907.441888,
    position: vec(311_170_093, 277_106_444, 20_093_864),
    velocity: vec(-23_858.658, -7332.108, -1834.054),
  },
]

function review(start: (typeof checkpoints)[number], fuel: number) {
  const ship = createShip(start.frame, start)
  ship.fuel = fuel
  const c = cockpit({ ship, time: start.time }, { level })
  const draft = c.quote(request)
  const advice = transferAlternative({ flight: c.flight(), journal }, 'jupiter', draft)
  return { c, draft, advice }
}

it.each(checkpoints)('retains the finite braking shortfall in the $frame frame', (start) => {
  const { c, draft, advice } = review(start, 361)
  expect(draft).toMatchObject({
    state: 'refused',
    reason: 'Too little fuel to brake at Jupiter',
    needsFuel: true,
  })
  // The instantaneous minimum fits. The planned finite burn needs about
  // 270.43 m/s plus steering, with only 283.62 m/s left in the tank.
  expect(draft.shortfallDeltaV).toBeCloseTo(270.43 + 25 - deltaVLeft(c.ship, level), 1)
  expect(advice).toContain('Service → Refuel')
  expect(transferAlternative(c.play.read(), 'jupiter', draft)).toBe('')
  c.dispatch({ type: 'engage', request })
  expect(c.display().engaged).toBe(false)
  expect(c.ship.fuel).toBe(361)

  expect(review(start, 350).draft).toMatchObject({
    reason: 'Staying at Jupiter needs 277 m/s · 275 m/s left',
    needsFuel: true,
  })
  expect(review(start, 370).draft.quote).toMatchObject({ captureRisk: true, underway: true })
  const full = review(start, 18_000).draft
  expect(full.state).toBe('ready')
  expect(full.quote?.legs[0]?.label).toBe('Capture at Jupiter')
})

it('flies the quoted capture after refuelling near Io', { timeout: 30_000 }, () => {
  const { c } = review(checkpoints[0]!, 18_000)
  const trip = journey(c, 'jupiter')
  expect(trip.message).toMatch(/^In orbit .* at Jupiter$/)
  expect(trip.used).toBeLessThan(trip.quote.quote!.deltaV)
  expect(trip.clearance.get('io')).toBeGreaterThan(0)
  expect(trip.clearance.get('jupiter')).toBeGreaterThan(0)
})

it('keeps a missed bound pass separate from an affordable return after refuelling', () => {
  const low = 1.06 * radius
  const high = body('io').orbit!.periapsis
  const pass = { position: vec(low), velocity: vec(0, apsisSpeed(mu, low, high)) }
  const at = (seconds: number) => ({
    frame: 'jupiter',
    time: arrivalTime,
    ...kepler(pass, mu, seconds),
  })
  for (const fuel of [361, 1100, 18_000]) {
    const { draft, advice } = review(at(-10), fuel)
    expect(draft.reason).toBe('Too late to brake at Jupiter on this pass')
    expect(draft.needsFuel).toBeUndefined()
    expect(draft.shortfallDeltaV).toBeUndefined()
    expect(advice).toBe('')
  }
  expect(review(at(-3600), 361).advice).toContain('Service → Refuel')
  expect(review(at(-3600), 18_000).draft.state).toBe('ready')
})

it('only suggests fuel when a full tank still permits capture on the same approach', () => {
  const r = radius + 4_313_000
  const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + 4344 ** 2)) }
  const at = (seconds: number) => ({
    frame: 'jupiter',
    time: arrivalTime,
    ...kepler(pass, mu, seconds),
  })
  for (const fuel of [361, 18_000]) {
    const { draft, advice } = review(at(-121), fuel)
    expect(draft.reason).toBe('Flying past Jupiter too fast to stop')
    expect(draft.needsFuel).toBeUndefined()
    expect(draft.shortfallDeltaV).toBeUndefined()
    expect(advice).toBe('')
  }
  expect(review(at(-200), 361).draft.quote?.legs[0]?.label).toBe('Late capture at Jupiter')
})
