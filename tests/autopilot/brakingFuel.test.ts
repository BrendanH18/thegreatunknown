import { expect, it } from 'vitest'
import { situationAt } from '../../src/autopilot/arrival.fixture'
import { createTransfer } from '../../src/autopilot/transfer'
import { arrivalTime } from '../../src/flight/arrival'
import { createProgression } from '../../src/game'
import { apsisSpeed, kepler } from '../../src/physics/kepler'
import { vec } from '../../src/physics/vectors'
import { createShip } from '../../src/ship'
import { engineExhaust } from '../../src/ship/burn'
import { transferAlternative } from '../../src/ui/jumpReserve'
import { cockpit, system } from './flight'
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

function lateApproach() {
  const r = 1.223 * radius
  const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + 4432 ** 2)) }
  return { frame: 'jupiter', time: arrivalTime, ...kepler(pass, mu, -60) }
}

it('offers a refill when only late capture remains', { timeout: 30_000 }, () => {
  const { c, draft, advice } = review(lateApproach(), 953)
  expect(draft).toMatchObject({
    state: 'refused',
    reason: 'Too little fuel to brake at Jupiter',
    needsFuel: true,
  })
  // Periapsis is already too close to align for. The cheapest late
  // approach needs 724.78 m/s before the search margin and steering.
  expect(draft.shortfallDeltaV).toBeCloseTo(724.78 / 0.98 + 25 - deltaVLeft(c.ship, level), 2)
  expect(advice).toContain('Service → Refuel')
  expect(transferAlternative(c.play.read(), 'jupiter', draft)).toBe('')
  expect(c.ship.fuel).toBe(953)

  // A refill cannot turn the old refusal into permission to engage.
  c.ship.fuel = 18_000
  c.dispatch({ type: 'engage', request })
  expect(c.display().engaged).toBe(false)
  const trip = journey(c, 'jupiter')
  expect(trip.burns[0]?.label).toBe('Late capture at Jupiter')
  expect(trip.message).toMatch(/^In orbit .* at Jupiter$/)
  expect(trip.clearance.get('jupiter')).toBeGreaterThan(0)
  expect(trip.used).toBeLessThan(trip.quote.quote!.deltaV)
})

it('keeps the late search margin when the full-tank check is sliced', () => {
  // The burn alone fits at 1,010 kg. Its 2% allowance does not.
  const start = lateApproach()
  const { draft } = review(start, 1010)
  expect(draft.shortfallDeltaV).toBeCloseTo(9.35, 2)
  const situation = { ...situationAt(start.frame, start, start.time, 1010), level }
  const work = createTransfer(request, system.bodies).quote(situation)
  let step = work.next()
  let slices = 0
  while (!step.done) {
    situation.tree.sample(++slices * 1e5)
    step = work.next()
  }
  expect(step.value).toEqual({
    ok: false,
    reason: draft.reason,
    needsFuel: true,
    shortfallDeltaV: draft.shortfallDeltaV,
  })
  expect(situation.ship.fuel).toBe(1010)
  expect(review(start, 1025).draft.quote?.legs[0]?.label).toBe('Late capture at Jupiter')
})

const mars = { program: 'transfer', targetId: 'mars' } as const

function outboundMars(seconds: number, excess: number, budget: number) {
  const { mu, radius } = body('mars')
  const r = radius + 280_000
  const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + excess ** 2)) }
  const ship = createShip('mars', kepler(pass, mu, seconds))
  ship.fuel = ship.dryMass * Math.expm1(budget / engineExhaust(level))
  return cockpit({ ship, time: 3e7 }, { level })
}

it.each([
  [1, 4000, 100],
  [3600, 4000, 1100.5],
  // This burn needs a later centre to leave enough time to turn.
  [3600, 7000, 1100.5],
])(
  'can still brake %i s past Mars periapsis at %i m/s excess',
  { timeout: 30_000 },
  (seconds, excess, budget) => {
    const c = outboundMars(seconds, excess, budget)
    const draft = c.quote(mars)
    expect(draft).toMatchObject({
      state: 'refused',
      reason: 'Too little fuel to brake at Mars',
      needsFuel: true,
    })
    expect(draft.shortfallDeltaV).toBeGreaterThan(0)
    expect(transferAlternative({ flight: c.flight(), journal }, 'mars', draft)).toContain(
      'Service → Refuel',
    )
    expect(transferAlternative(c.play.read(), 'mars', draft)).toBe('')

    c.ship.fuel = 18_000
    const trip = journey(c, 'mars')
    expect(trip.burns[0]?.label).toBe('Late capture at Mars')
    expect(trip.message).toMatch(/^In orbit .* at Mars$/)
    expect(trip.clearance.get('mars')).toBeGreaterThan(0)
    expect(trip.used).toBeLessThan(trip.quote.quote!.deltaV)
    const settled = c.quote(mars)
    expect(settled.reason).toMatch(/^Already orbiting Mars/)
    expect(settled.needsFuel).toBeUndefined()
  },
)

it('keeps a missed outbound pass when the refuelled ship cannot brake', () => {
  // The first estimate fits a full tank, but the later burn does not.
  const c = outboundMars(1, 10_000, 100)
  for (const fuel of [c.ship.fuel, 18_000]) {
    c.ship.fuel = fuel
    const draft = c.quote(mars)
    expect(draft.reason).toBe('Flying past Mars too fast to stop')
    expect(draft.needsFuel).toBeUndefined()
    expect(draft.shortfallDeltaV).toBeUndefined()
    expect(transferAlternative({ flight: c.flight(), journal }, 'mars', draft)).toBe('')
    c.dispatch({ type: 'engage', request: mars })
    expect(c.display().engaged).toBe(false)
  }
  c.dispatch({ type: 'panel', panel: 'flight' })
  c.dispatch({ type: 'warp', factor: 10_000 })
  for (let i = 0; i < 1000 && c.ship.frameId === 'mars'; i++) c.step()
  expect(c.ship.frameId).toBe('sun')
  expect(c.ship.fuel).toBe(18_000)
})
