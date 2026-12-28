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

function passAt(id: string, r: number, seconds: number, excess: number, budget: number) {
  const { mu } = body(id)
  const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + excess ** 2)) }
  const ship = createShip(id, kepler(pass, mu, seconds))
  ship.fuel = ship.dryMass * Math.expm1(budget / engineExhaust(level))
  return cockpit({ ship, time: 3e7 }, { level })
}

function outboundMars(seconds: number, excess: number, budget: number) {
  return passAt('mars', body('mars').radius + 280_000, seconds, excess, budget)
}

it.each([
  [4000, 100, 'Clearing Moon', 'Too late to climb clear of Moon'],
  [5000, 3000, 'Staying at Moon', 'Too late to climb clear of Moon'],
  [8000, 100, 'Clearing Moon', 'Staying at Moon needs'],
] as const)(
  'checks the whole lunar arrival before suggesting fuel at %i m/s excess',
  (excess, budget, action, failure) => {
    const c = passAt('moon', body('moon').radius - 100_000, -300, excess, budget)
    const request = { program: 'transfer', targetId: 'moon' } as const
    const draft = c.quote(request)
    expect(draft.state).toBe('refused')
    expect(draft.reason).toContain(action + ' needs')
    expect(draft.reason).toContain('No capture found with a full tank')
    expect(transferAlternative({ flight: c.flight(), journal }, 'moon', draft)).toBe('')
    expect(transferAlternative(c.play.read(), 'moon', draft)).toBe('')
    c.ship.fuel = 18_000
    expect(c.quote(request).reason).toContain(failure)
  },
)

it.each([
  ['saturn', 1.06, -90, 16_800, 4000, 'Late capture at Saturn'],
  ['moon', 1.5, -90, 6500, 5000, 'Late capture at Moon'],
  // The original 6,766 m/s minimum exceeds the entire tank. The full
  // ship first corrects its approach and can capture for 6,727 m/s.
  ['mars', 1.5, -10_800, 10_000, 1100.5, 'Set the approach to Mars'],
  // At Mercury even the new estimate needs every last m/s.
  ['mercury', 1.5, -3600, 9500, 1100.5, 'Set the approach to Mercury'],
] as const)(
  'prices the different approach available after refuelling at %s',
  { timeout: 30_000 },
  (targetId, ratio, seconds, excess, budget, first) => {
    const c = passAt(targetId, ratio * body(targetId).radius, seconds, excess, budget)
    const request = { program: 'transfer', targetId } as const
    const draft = c.quote(request)
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    expect(transferAlternative({ flight: c.flight(), journal }, targetId, draft)).toContain(
      'Service → Refuel',
    )
    expect(transferAlternative(c.play.read(), targetId, draft)).toBe('')
    c.ship.fuel = 18_000
    c.dispatch({ type: 'engage', request })
    expect(c.display().engaged).toBe(false)
    const trip = journey(c, targetId)
    if (targetId === 'mercury')
      expect(trip.quote.quote).toMatchObject({ captureRisk: true, fuelAfter: 0 })
    expect(trip.burns[0]?.label).toBe(first)
    expect(trip.message).toContain('In orbit')
    expect(trip.clearance.get(targetId)).toBeGreaterThan(0)
    expect(draft.shortfallDeltaV).toBeCloseTo(trip.quote.quote!.deltaV - budget, 3)
  },
)

// Two departures 1,000 s past lunar periapsis. The first originally
// missed braking at Earth. The second braked into too high an orbit.
it.each([
  [4000, vec(-2_968_046, -3_761_535, 395_243), vec(-1056.742, -4300.485, 262.028)],
  [100, vec(1_428_549, -2_006_003, -33_894), vec(2020.751, 169.067, -171.111)],
] as const)(
  'rechecks an Earth approach still in the Moon frame at %i m/s',
  (budget, position, velocity) => {
    const ship = createShip('moon', { position, velocity })
    ship.fuel = ship.dryMass * Math.expm1(budget / engineExhaust(level))
    const c = cockpit({ ship, time: 3e7 }, { level })
    const request = { program: 'transfer', targetId: 'earth' } as const
    const draft = c.quote(request)
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    expect(transferAlternative({ flight: c.flight(), journal }, 'earth', draft)).toContain(
      'Service → Refuel',
    )
    expect(transferAlternative(c.play.read(), 'earth', draft)).toBe('')
    c.ship.fuel = 18_000
    const full = c.quote(request)
    expect(full.quote?.underway).toBe(true)
    expect(draft.shortfallDeltaV).toBeCloseTo(full.quote!.deltaV - budget, 3)
  },
)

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
