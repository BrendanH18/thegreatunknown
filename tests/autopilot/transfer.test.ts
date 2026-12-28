import { describe, expect, it } from 'vitest'
import { arrivalTime } from '../../src/flight/arrival'
import { cockpit } from './flight'
import {
  body,
  day,
  deltaVLeft,
  journey,
  parked,
  split,
  type Journey,
  type Parked,
  type Pilot,
} from './transferFlight'

// Whole transfers through the game loop: dialog, flight computer, pilot, burn
// guidance, the clock with its warp and the n-body stepper. Every check is
// against the program's own estimate, measured from the ship itself.

const hour = 3600

/** Altitudes in km that an estimate promises, read from its summary. */
function promised(summary: string) {
  const match = /^Orbit (?:at )?about ([\d,]+)(?: × (?:([\d,]+)–)?([\d,]+))? km · /.exec(summary)
  expect(match, summary).not.toBeNull()
  const km = (text: string) => Number(text.replaceAll(',', ''))
  const low = km(match![1]!)
  const high = match![3] ? km(match![3]) : low
  return { low, high, near: match![2] ? km(match![2]) : high }
}

interface Expected {
  /** Share by which each final altitude may differ from the estimate. */
  readonly shape: number
  /** Seconds by which the end may differ from the estimated arrival. */
  readonly late: number
  /** Delta-v of all corrections together, in m/s. */
  readonly corrections: number
  /** The quote's allowance for corrections: 140 m/s between moons. */
  readonly allowance?: number
}

/** What every transfer owes the pilot. */
function check(c: Pilot, out: Journey, targetId: string, expected: Expected) {
  const quote = out.quote.quote!
  const { orbit, primary } = c.flight()
  const target = body(targetId)
  expect(primary.body.id).toBe(targetId)
  expect(out.message).toMatch(
    new RegExp(`^In orbit (· [\\d,]+( × [\\d,]+)? km )?at ${target.name}$`),
  )
  // Clear of the ground and the air everywhere on the way.
  for (const [id, height] of out.clearance) expect(height, id).toBeGreaterThan(0)

  const altitude = (radius: number) => (radius - target.radius) / 1000
  const wanted = promised(quote.summary)
  expect(orbit.apoapsis).not.toBeNull()
  const { periapsis, apoapsis } = { periapsis: orbit.periapsis, apoapsis: orbit.apoapsis! }
  expect(Math.abs(altitude(periapsis) - wanted.low)).toBeLessThan(expected.shape * wanted.low + 5)
  // What the corrections leave over brings the far side down, as the range says.
  expect(altitude(apoapsis)).toBeGreaterThan((1 - expected.shape) * wanted.near - 5)
  expect(altitude(apoapsis)).toBeLessThan((1 + expected.shape) * wanted.high + 5)

  // The estimate includes its margins. The flight spends no more, and not
  // much less either, or the estimate was not honest.
  expect(out.used).toBeLessThan(quote.deltaV)
  expect(out.used).toBeGreaterThan(quote.deltaV - (expected.allowance ?? 30) - 50)
  const parts = split(out.burns)
  expect(parts.corrections).toBeLessThan(expected.corrections)
  expect(parts.count).toBeLessThanOrEqual(4)

  // It leaves and arrives when it said it would.
  const leave = quote.legs.find(({ label }) => label.startsWith('Leave '))!
  expect(out.burns[0]!.label).toBe(leave.label)
  expect(Math.abs(out.burns[0]!.ignition - leave.time!)).toBeLessThan(600)
  expect(Math.abs(out.ended - quote.arrival)).toBeLessThan(expected.late)
  // Thinking happens in slices of a tick or so, never for long at 1×.
  expect(out.planning).toBeLessThan(600)
  expect(out.ticks).toBeLessThan(150_000)
  return parts
}

// Each journey takes a few seconds of simulation at up to 100,000×.
describe('transfers through the real flight', { timeout: 60_000 }, () => {
  it('flies from the opening orbit to the Moon, and home on what is left', () => {
    const c = cockpit()
    const out = journey(c, 'moon')
    expect(out.quote.quote!.summary).toMatch(/^Orbit at about 10\d km · \d days after departure$/)
    expect(out.quote.quote!.deltaV).toBeLessThan(4100)
    check(c, out, 'moon', { shape: 0.05, late: 2 * hour, corrections: 30 })

    // The ship cannot buy a low circle. Keep both jump fares and a
    // station approach instead of spending them on a lower far side.
    const back = journey(c, 'earth')
    expect(back.quote.quote!.summary).toMatch(
      /^Orbit about 382 × [\d,–]+ km · \d days after departure$/,
    )
    const parts = check(c, back, 'earth', { shape: 0.05, late: 2 * hour, corrections: 40 })
    // The Moon's pull bends the way home past the edge of its sphere. One
    // early push fixes that, instead of a costly one near Earth.
    expect(parts.count).toBe(1)
    expect(back.quote.quote!.fuelAfter).toBeCloseTo(1100, 4)
    expect(c.ship.fuel).toBeGreaterThanOrEqual(1100)
    expect(deltaVLeft(c.ship)).toBeGreaterThan(740)
  })

  it('flies home from the Moon to a low circle on a full tank', () => {
    const c = cockpit(parked('moon', arrivalTime + 5 * day))
    const out = journey(c, 'earth')
    expect(out.quote.quote!.summary).toMatch(/^Orbit at about 382 km · \d days after departure$/)
    const parts = check(c, out, 'earth', { shape: 0.05, late: 2 * hour, corrections: 40 })
    expect(parts.count).toBe(1)
    expect(c.flight().orbit.eccentricity).toBeLessThan(0.01)
  })

  it('reaches the Moon from an orbit that keeps it company', () => {
    // It drifts past for months. Most burns only lead back into the Moon early.
    const c = cockpit(parked('earth', arrivalTime, { height: 4e8, fuel: 1275 }))
    const out = journey(c, 'moon')
    check(c, out, 'moon', { shape: 0.3, late: 4 * hour, corrections: 30 })
  })

  it('turns the next pass of the Moon into the arrival from an orbit against its own', () => {
    const height = 4e8 - body('earth').radius
    const c = cockpit(parked('earth', arrivalTime, { height, over: [0, 240, 270] }))
    const out = journey(c, 'moon')
    const { quote } = out.quote
    expect(quote!.summary).toBe('Orbit at about 104 km · in 7 days')
    expect(out.message).toMatch(/^In orbit · 10\d km at Moon$/)
    expect(out.used).toBeLessThan(quote!.deltaV)
    expect(Math.abs(out.ended - quote!.arrival)).toBeLessThan(4 * hour)
  })

  it.each(['mars', 'venus'])('reserves fuel for the next leg when flying to %s', (id) => {
    const c = cockpit()
    const out = journey(c, id)
    expect(out.quote.quote!.fuelAfter).toBeCloseTo(1100, 4)
    expect(out.quote.quote!.summary).toMatch(
      /^Orbit about [\d,]+ × [\d,–]+ km · \d+ days after departure$/,
    )
    check(c, out, id, { shape: 0.1, late: day, corrections: 60 })
    expect(c.ship.fuel).toBeGreaterThanOrEqual(1100)
  })

  it('crosses from Ganymede to Callisto', () => {
    const c = cockpit(parked('ganymede', arrivalTime))
    const out = journey(c, 'callisto')
    expect(out.quote.quote!.summary).toMatch(/^Orbit at about 145 km · \d days after departure$/)
    check(c, out, 'callisto', {
      shape: 0.05,
      late: 8 * hour,
      corrections: 70,
      allowance: 140,
    })
  })

  it('is taken up again beside the moon that it has just left', () => {
    // Dione still pulls there. On the way in the tide of Saturn then lifts the
    // pass over Tethys, above every orbit that would hold.
    const c = cockpit(parked('dione', arrivalTime))
    const request = { program: 'transfer', targetId: 'tethys' } as const
    expect(c.quote(request).state).toBe('ready')
    c.dispatch({ type: 'engage', request })
    for (let i = 0; i < 50_000 && c.ship.frameId === 'dione'; i++) c.step()
    expect(c.ship.frameId).toBe('saturn')
    c.dispatch({ type: 'disengage' })
    const out = journey(c, 'tethys')
    const { deltaV, summary } = out.quote.quote!
    const altitude = (c.flight().orbit.periapsis - body('tethys').radius) / 1000
    expect(out.message).toMatch(/^In orbit · .* km at Tethys$/)
    expect(Math.abs(altitude - promised(summary).low)).toBeLessThan(5)
    expect(out.used).toBeLessThan(deltaV)
  })

  it('falls back to the Moon after an escape too slow to get away', () => {
    const start = parked('moon', arrivalTime, { height: 1e5, over: [0, 0, 90] })
    for (const axis of ['x', 'y', 'z'] as const) start.ship.velocity[axis] *= 1.396
    const c = cockpit(start)
    c.dispatch({ type: 'warp', factor: 1000 })
    for (let i = 0; i < 50_000 && c.ship.frameId === 'moon'; i++) c.step()
    expect(c.ship.frameId).toBe('earth')
    // The Moon takes it back within days. No departure from the Earth is due.
    const out = journey(c, 'moon')
    const { arrival, deltaV, summary } = out.quote.quote!
    expect(summary).toBe('Orbit at about 104 km · in 6 days')
    expect(out.message).toMatch(/^In orbit · 1\d\d km at Moon$/)
    expect(Math.abs(out.ended - arrival)).toBeLessThan(4 * hour)
    expect(out.used).toBeLessThan(deltaV)
  })

  it('falls from Titan to an orbit across the rings of Saturn', () => {
    const c = cockpit(parked('titan', arrivalTime))
    const out = journey(c, 'saturn')
    // About 12 m/s far out moves periapsis the 900 km that Titan's pull bent it.
    check(c, out, 'saturn', { shape: 0.05, late: 2 * hour, corrections: 25 })
    // Rings are drawn only. They neither hold an orbit back nor end one.
    const [inner, outer] = body('saturn').rings!
    const { periapsis, apoapsis } = c.flight().orbit
    expect(periapsis).toBeLessThan(inner)
    expect(apoapsis).toBeGreaterThan(outer)
  })

  it('leaves Charon from an orbit in the plane of its path for Pluto', () => {
    // A large moon in its own orbital plane: the way out bends a long way.
    const c = cockpit(parked('charon', arrivalTime, { over: [0, 0, 90] }))
    const out = journey(c, 'pluto')
    expect(out.quote.quote!.summary).toMatch(/^Orbit at about 290 km · /)
    check(c, out, 'pluto', { shape: 0.05, late: 4 * hour, corrections: 30 })
  })
})

describe('refusals through the dialog', { timeout: 20_000 }, () => {
  it.each([
    ['earth', 'sun', /^Sun is not a destination$/],
    ['moon', 'mars', /^Fly to Earth first$/],
    ['earth', 'phobos', /^Fly to Mars first$/],
    ['mars', 'phobos', /^No stable orbit at Phobos$/],
    ['earth', 'mercury', /^Needs [\d,]+ m\/s · 6,04\d available after margins$/],
    ['low', 'moon', /^Needs 3,\d\d0 m\/s · 1,7\d\d available after margins$/],
    ['high', 'venus', /^Moon passes too close before any departure · change the orbit first$/],
  ])('from %s to %s', (from, to, reason) => {
    const starts: Record<string, Parked> = {
      low: { height: 4e5, fuel: 3000 },
      // Between the Earth and the Moon, which comes round every few weeks.
      high: { height: 3.4e8 },
    }
    const around = starts[from]
    const start = parked(around ? 'earth' : from, arrivalTime, around)
    const c = cockpit(start)
    const { fuel } = c.ship
    const request = { program: 'transfer', targetId: to } as const
    const draft = c.quote(request)
    expect(draft.state).toBe('refused')
    expect(draft.reason).toMatch(reason)
    expect(draft.quote).toBeNull()
    c.dispatch({ type: 'engage', request })
    expect(c.display().engaged).toBe(false)
    expect(c.play.present(1, 1 / 60).message).toBe(draft.reason)
    expect(c.ship.fuel).toBe(fuel)
  })
})
