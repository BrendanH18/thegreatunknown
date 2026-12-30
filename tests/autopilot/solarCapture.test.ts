import { expect, it } from 'vitest'
import { approachTo, situationAt } from '../../src/autopilot/arrival.fixture'
import { createTransfer } from '../../src/autopilot/transfer'
import { createProgression } from '../../src/game'
import { createShip } from '../../src/ship'
import { transferReserve } from '../../src/ui/jumpReserve'
import { cockpit, system } from './flight'
import { deltaVLeft, journey } from './transferFlight'

// Unbound approaches in the Sun's frame. The orbit and epoch are both
// backed up from the same sphere crossing, before the first correction.
function inbound(targetId: string, excess: number) {
  const { state, time } = approachTo(targetId, 6e7, excess, 0, 20)
  return { ship: createShip('sun', state), time }
}

it.each([
  { targetId: 'uranus', excess: 17_780, retained: 0 },
  { targetId: 'jupiter', excess: 26_870, retained: 500 },
])(
  'warns before a solar approach too fast for the finite burn at $targetId',
  { timeout: 30_000 },
  ({ targetId, excess, retained }) => {
    const start = inbound(targetId, excess)
    const request = { program: 'transfer', targetId } as const
    const c = cockpit(start, { level: 3 })
    const quote = c.quote(request).quote!
    expect(quote).toMatchObject({ underway: true, captureRisk: true, fuelAfter: retained })
    expect(quote.summary).toMatch(/^Capture at risk.*may fly past.*Encounter in/)
    expect(quote.summary).not.toContain('×')
    expect(quote.summary.includes('may use all fuel')).toBe(retained === 0)
    const budget = deltaVLeft(c.ship, 3) - deltaVLeft({ ...c.ship, fuel: retained }, 3)
    expect(quote.deltaV).toBeCloseTo(budget, 6)
    const route = { destination: targetId, underway: true, captureRisk: !!quote.captureRisk }
    const advice = transferReserve(c.play.read(), retained, route)
    expect(advice.confirm).toBe(retained === 0)
    if (retained) expect(advice.warning).toContain('If you reach orbit')
    else expect(advice.warning).toContain('miss orbit and be stranded')
    const sandbox = { journal: createProgression('sandbox', 1).journal, flight: c.flight() }
    expect(transferReserve(sandbox, retained, route).confirm).toBe(false)

    // Other forecasts can sample the ephemeris between solver slices.
    const s = { ...situationAt('sun', start.ship, start.time), level: 3 }
    const work = createTransfer(request, system.bodies).quote(s)
    let step = work.next()
    for (let i = 1; !step.done; i++) {
      s.tree.sample(i * 1e5)
      step = work.next()
    }
    expect(step.value).toEqual({ ok: true, quote })
    expect(s.ship.fuel).toBe(18_000)

    const trip = journey(c, targetId)
    expect(trip.message).toMatch(/^Autopilot off · Flying past .* too fast to stop$/)
    expect(c.ship.frameId).toBe(targetId)
    expect(c.flight().orbit.apoapsis).toBeNull()
    expect(c.ship.fuel).toBeGreaterThan(17_000)
  },
)

it.each([
  ['uranus', 7000],
  ['jupiter', 12_000],
] as const)('keeps the orbit estimate for an affordable approach to %s', (targetId, excess) => {
  const c = cockpit(inbound(targetId, excess), { level: 3 })
  const quote = c.quote({ program: 'transfer', targetId }).quote!
  expect(quote).toMatchObject({ underway: true, fuelAfter: 1100 })
  expect(quote.summary).toMatch(/^Orbit about /)
  expect(quote.captureRisk).toBeUndefined()
})

it.each([
  { level: 1, excess: 12_000, fuel: 3000, retained: 0 },
  { level: 3, excess: 25_500, fuel: 18_000, retained: 0 },
  { level: 3, excess: 24_500, fuel: 18_000, retained: 500 },
])(
  'prices the fare at risk before braking at Jupiter with engine $level and $excess m/s excess',
  { timeout: 30_000 },
  ({ level, excess, fuel, retained }) => {
    const start = inbound('jupiter', excess)
    start.ship.fuel = fuel
    const c = cockpit(start, { level })
    const quote = c.quote({ program: 'transfer', targetId: 'jupiter' }).quote!
    expect(quote).toMatchObject({ underway: true, fuelAfter: retained })
    expect(quote.captureRisk).toBeUndefined()
    expect(quote.summary).toMatch(/^High point uncertain.*may cost a jump.*Encounter in/)
    expect(quote.summary).not.toContain('×')
    expect(quote.summary.includes('may use all fuel')).toBe(retained === 0)
    const budget = deltaVLeft(c.ship, level) - deltaVLeft({ ...c.ship, fuel: retained }, level)
    expect(quote.deltaV).toBeCloseTo(budget, 6)
    expect(quote.legs.map(({ label }) => label)).toEqual([
      'Capture at Jupiter',
      'Corrections',
      'Steering reserve',
    ])
    expect(quote.legs[2]!.deltaV).toBe(25)
    const route = { destination: 'jupiter', underway: true }
    const advice = transferReserve(c.play.read(), quote.fuelAfter!, route)
    expect(advice.confirm).toBe(retained === 0)
    expect(advice.warning).toContain(retained ? 'one jump only' : 'could be stranded')
    const sandbox = { journal: createProgression('sandbox', 1).journal, flight: c.flight() }
    expect(transferReserve(sandbox, quote.fuelAfter!, route).confirm).toBe(false)
    expect(c.ship.fuel).toBe(fuel)

    const trip = journey(c, 'jupiter')
    expect(trip.message).toMatch(/^In orbit .* at Jupiter$/)
    expect(trip.clearance.get('jupiter')).toBeGreaterThan(0)
    expect(c.ship.fuel).toBeGreaterThan(retained)
    expect(c.ship.fuel).toBeLessThan(retained + 100)
  },
)

it('keeps a single affordable fare and the high point on a slower Jupiter approach', () => {
  const start = inbound('jupiter', 11_500)
  start.ship.fuel = 3000
  const c = cockpit(start, { level: 1 })
  const quote = c.quote({ program: 'transfer', targetId: 'jupiter' }).quote!
  expect(quote.fuelAfter).toBe(500)
  expect(quote.summary).toMatch(/^Orbit about /)
  expect(transferReserve(c.play.read(), quote.fuelAfter!).confirm).toBe(false)
})
