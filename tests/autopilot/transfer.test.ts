import { describe, expect, it } from 'vitest'
import { arrivalTime } from '../../src/flight/arrival'
import type { Passage } from '../../src/flight/journey'
import { restoredShip } from '../../src/flight/journeyOrbit'
import { trackFlight } from '../../src/flight/journeyRecord'
import { createProgression } from '../../src/game'
import { apsisSpeed, kepler } from '../../src/physics/kepler'
import { vec } from '../../src/physics/vectors'
import { engineExhaust } from '../../src/ship/burn'
import { compose, destinations, initialChoice } from '../../src/ui/autopilotPrograms'
import { transferAlternative, transferReserve } from '../../src/ui/jumpReserve'
import { cockpit, system } from './flight'
import { highOrbit } from './stormwatch'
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

    // Meridian can fill the tank, but even that cannot cover the direct
    // Jupiter departure from the actual stock return orbit.
    const request = { program: 'transfer', targetId: 'jupiter' } as const
    const draft = c.quote(request)
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    expect(draft.shortfallDeltaV).toBeGreaterThan(
      deltaVLeft({ ...c.ship, fuel: 18_000 }) - deltaVLeft(c.ship),
    )
    expect(transferAlternative(c.play.read(), 'jupiter', draft)).toContain('full tank falls short')
    const full = cockpit({ time: c.now(), ship: { ...structuredClone(c.ship), fuel: 18_000 } })
    expect(full.quote(request)).toMatchObject({ state: 'refused', needsFuel: true })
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

describe('interplanetary corrections leaving high orbit', { timeout: 60_000 }, () => {
  const request = { program: 'transfer', targetId: 'saturn' } as const
  function start(days: number) {
    const snapshot = highOrbit(days).voyage.snapshot
    return cockpit(snapshot, { level: snapshot.journal.upgrades.engine })
  }

  it.each([1600, 7800])('keeps the post-lift warning useful after steering at day %i', (days) => {
    const c = start(days)
    c.step(60)
    expect(c.ship.fuel).toBeLessThan(17_500)
    expect(c.ship.fuel).toBeGreaterThan(17_499)
    const kg = c.quote(request).quote!.fuelAfter!
    const advice = transferReserve(c.play.read(), kg)
    expect(advice.warning).toMatch(/stranded|one jump only/)
    expect(advice.warning).not.toContain('Stormwatch')
  })

  it('covers the flown corrections and high point without spending the onward fuel', () => {
    const c = start(0)
    const out = journey(c, request.targetId, 600_000)
    const quote = out.quote.quote!
    expect(out.message).toMatch(/^In orbit .* at Saturn$/)
    const { near, high } = promised(quote.summary)
    const height = (c.flight().orbit.apoapsis! - body('saturn').radius) / 1000
    expect(height).toBeGreaterThan(near)
    expect(height).toBeLessThan(high)
    expect(split(out.burns).corrections).toBeLessThan(quote.legs.at(-2)!.deltaV)
    expect(quote.fuelAfter).toBe(1100)
    expect(c.ship.fuel).toBeGreaterThan(1100)
    expect(out.used).toBeLessThan(quote.deltaV)
    expect(Math.abs(out.ended - quote.arrival)).toBeLessThan(2 * day)
  })

  // Independent whole-flight measurements in km. Avoid replaying decades
  // of ticks for every departure window on every test run.
  it.each([
    [900, 7_730_411],
    [2500, 337_805],
    [4500, 206_323],
    [6500, 898_981],
  ])('includes the observed high point after %i days', (days, height) => {
    const quote = start(days).quote(request).quote!
    const { near, high } = promised(quote.summary)
    expect(height).toBeGreaterThan(near)
    expect(height).toBeLessThan(high)
    expect(quote.fuelAfter).toBe(1100)
    expect(quote.legs.at(-1)).toMatchObject({ label: 'Steering reserve', deltaV: 25 })
  })

  it('warns when even an all-fuel capture cannot cover the corrections', () => {
    const c = start(1600)
    const quote = c.quote(request).quote!
    expect(quote.captureRisk).toBe(true)
    expect(quote.summary).toMatch(/Encounter .* after departure/)
    expect(quote.summary).toMatch(
      /Capture at risk.*too little fuel to brake.*later departure.*may use all fuel/,
    )
    expect(quote.summary).not.toContain('×')
    expect(quote.fuelAfter).toBe(0)
    expect(quote.legs.at(-1)).toMatchObject({ label: 'Steering reserve', deltaV: 25 })
    expect(quote.deltaV).toBeCloseTo(deltaVLeft(c.ship, c.game.journal.upgrades.engine), 6)
  })

  it('quotes the fare at risk but still flies for both fares when braking allows', () => {
    const c = start(7800)
    const level = c.game.journal.upgrades.engine
    const budget = deltaVLeft(c.ship, level) - deltaVLeft({ ...c.ship, fuel: 500 }, level)
    const out = journey(c, request.targetId, 600_000)
    const quote = out.quote.quote!
    expect(quote.summary).toMatch(/High point uncertain.*may cost a jump/)
    expect(quote.captureRisk).toBeUndefined()
    expect(quote.summary).toMatch(/Encounter .* after departure/)
    expect(quote.summary).not.toContain('×')
    expect(quote.fuelAfter).toBe(500)
    expect(quote.deltaV).toBeCloseTo(budget, 6)
    expect(out.message).toMatch(/^In orbit .* at Saturn$/)
    expect(c.ship.fuel).toBeGreaterThan(1100)
  })
})

describe('transfers after reopening a flight', { timeout: 60_000 }, () => {
  // Only the ship and time survive. Rebuild the computer with no program,
  // previous burn or fuel goal, as on loading a stock flight.
  const reopen = (c: Pilot) => cockpit({ ship: structuredClone(c.ship), time: c.now() })

  function flyUntil(c: Pilot, reached: () => boolean) {
    for (let i = 0; i < 200_000 && c.display().engaged && !reached(); i++) c.step()
    expect(reached(), c.last()).toBe(true)
  }

  it('offers the remaining braking from a bound Saturn checkpoint after leaving Titan', () => {
    const start = parked('titan', arrivalTime + 4 * day, { fuel: 12_000 })
    const c = cockpit(start)
    const passage = {
      ...start,
      system,
      voyage: { authority: { mode: 'sol', seed: 1, generatorVersion: 1, homeId: 'sun' } },
    } as Passage
    const log = trackFlight(passage, c.game, c.t, c.play)
    log.adopt()
    const request = { program: 'transfer', targetId: 'saturn' } as const
    expect(c.quote(request).state).toBe('ready')
    c.dispatch({ type: 'engage', request, target: 'saturn' })
    flyUntil(c, () => c.ship.frameId === 'saturn' && c.display().phase === 'coasting')
    const entry = log.snapshot()
    expect(entry.voyage.snapshot).toMatchObject({ nodes: [], targetId: 'saturn' })
    expect(Math.abs(deltaVLeft(c.ship) - 2078)).toBeLessThan(1)
    const km = (radius: number) => (radius - body('saturn').radius) / 1000
    expect(Math.abs(km(c.flight().orbit.apoapsis!) - 1_163_287)).toBeLessThan(10)
    flyUntil(c, () => c.display().label === 'Lower the orbit at Saturn')
    const approach = log.snapshot()
    log.dispose()
    flyUntil(c, () => !c.display().engaged)
    expect(c.last()).toMatch(/^In orbit .* at Saturn$/)
    expect(Math.abs(km(c.flight().orbit.apoapsis!) - 401_731)).toBeLessThan(100)

    for (const record of [entry, approach]) {
      const resumed = cockpit({
        ship: restoredShip(system, record),
        time: record.voyage.snapshot.time,
      })
      resumed.t.select(record.voyage.snapshot.targetId)
      expect(resumed.display().engaged).toBe(false)
      const flight = resumed.flight()
      expect(destinations(flight)[0]).toMatchObject({
        title: 'Here · review approach',
        bodies: [{ id: 'saturn' }],
      })
      expect(compose(initialChoice(flight, false), flight).request).toEqual(request)
      const trip = journey(resumed, 'saturn')
      const quote = trip.quote.quote!
      expect(quote.underway).toBe(true)
      expect(quote.legs.at(-3)?.label).toBe('Lower the orbit at Saturn')
      expect(quote.legs.at(-2)?.deltaV).toBeCloseTo(record === entry ? 140 : 50, 1)
      expect(quote.legs.at(-1)).toMatchObject({ label: 'Steering reserve', deltaV: 25 })
      expect(quote.fuelAfter).toBeGreaterThanOrEqual(1100)
      expect(trip.used).toBeGreaterThan(1200)
      expect(trip.used).toBeLessThan(quote.deltaV)
      expect(trip.clearance.get('saturn')).toBeGreaterThan(0)
      expect(trip.message).toMatch(/^In orbit .* at Saturn$/)
      expect(resumed.flight().orbit.apoapsis! / c.flight().orbit.apoapsis!).toBeCloseTo(1, 4)
      expect(resumed.flight().orbit.periapsis / c.flight().orbit.periapsis).toBeCloseTo(1, 4)
      expect(resumed.ship.fuel).toBeCloseTo(c.ship.fuel, 1)
      expect(resumed.quote(request).reason).toMatch(/^Already orbiting Saturn · choose/)
    }

    // Only the approach correction fits, either up front or once the
    // full allowance for corrections is reserved.
    const { journal } = createProgression('sandbox', 1)
    for (const fuel of [1100, 1450]) {
      const ship = { ...restoredShip(system, entry), fuel }
      const time = entry.voyage.snapshot.time
      const low = cockpit({ ship, time })
      const draft = low.quote(request)
      expect(draft.reason).toMatch(/no further braking/)
      expect(draft.needsFuel).toBe(true)
      // A station visit would take the ship off this approach.
      expect(transferAlternative(low.play.read(), 'saturn', draft)).toBe('')
      low.dispatch({ type: 'engage', request })
      expect(low.display().engaged).toBe(false)
      expect(low.ship.fuel).toBe(fuel)

      const level = journal.upgrades.engine
      const sandbox = cockpit({ ship: structuredClone(ship), time }, { level })
      const refusal = sandbox.quote(request)
      expect(refusal.reason).toMatch(/no further braking/)
      const advice = transferAlternative({ flight: sandbox.flight(), journal }, 'saturn', refusal)
      expect(advice).toContain('Service → Refuel')
      const full = cockpit({ ship: { ...structuredClone(ship), fuel: 18_000 }, time }, { level })
      const next = full.quote(request)
      expect(next.state).toBe('ready')
      expect(refusal.shortfallDeltaV).toBeCloseTo(next.quote!.deltaV - deltaVLeft(ship, level))
    }
  })

  it.each([
    { moon: 'hyperion', days: 1, over: undefined, warp: 100, ticks: 300 },
    { moon: 'phoebe', days: 81.07, over: [20, -23, 193] as const, warp: 10_000, ticks: 204 },
  ])(
    'explains how to resume a Saturn return while still climbing away from $moon',
    ({ moon, days, over, warp, ticks }) => {
      const c = cockpit(
        parked(moon, arrivalTime + days * day, { fuel: 12_000, ...(over && { over }) }),
      )
      const request = { program: 'transfer', targetId: 'saturn' } as const
      expect(c.quote(request).state).toBe('ready')
      c.dispatch({ type: 'engage', request, target: 'saturn' })
      flyUntil(c, () => c.ship.frameId === 'saturn' && c.display().phase === 'coasting')
      const resumed = reopen(c)
      resumed.t.select('saturn')
      const flight = resumed.flight()
      expect(destinations(flight)[0]).toMatchObject({
        title: 'Here · after apoapsis',
        bodies: [{ id: 'saturn' }],
      })
      expect(compose(initialChoice(flight, false), flight).request).toEqual(request)
      expect(resumed.quote(request).reason).toMatch(
        /^Coast past apoapsis \(about \d+ (min|h)\) using time warp · then review Saturn again$/,
      )
      resumed.dispatch({ type: 'engage', request })
      expect(resumed.display().engaged).toBe(false)

      // About seven minutes out of Hyperion, over eight hours out of Phoebe.
      // Coast under the real clock with no control input or fuel expenditure.
      const fuel = resumed.ship.fuel
      resumed.dispatch({ type: 'panel', panel: 'flight' })
      resumed.dispatch({ type: 'warp', factor: warp })
      resumed.step(ticks)
      expect(resumed.now() - c.now()).toBeCloseTo((warp * ticks) / 60, 0)
      expect(resumed.ship.fuel).toBe(fuel)
      expect(destinations(resumed.flight())[0]?.title).toBe('Here · review approach')
      const trip = journey(resumed, 'saturn')
      expect(trip.quote.quote?.underway).toBe(true)
      expect(trip.used).toBeLessThanOrEqual(trip.quote.quote!.deltaV)
      expect(trip.message).toMatch(/^In orbit .* at Saturn$/)
    },
  )

  it('distinguishes a return from Io from ordinary bound Jupiter orbits', () => {
    const { mu, radius } = body('jupiter')
    const high = body('io').orbit!.periapsis
    const low = 1.06 * radius
    const request = { program: 'transfer', targetId: 'jupiter' } as const
    function orbit(near: number, far: number, seconds: number) {
      const start = parked('jupiter', arrivalTime)
      const top = { position: vec(far), velocity: vec(0, apsisSpeed(mu, far, near)) }
      Object.assign(start.ship, kepler(top, mu, seconds))
      return cockpit(start)
    }
    const inbound = orbit(low, high, hour)
    expect(destinations(inbound.flight())[0]?.bodies[0]?.id).toBe('jupiter')
    expect(inbound.quote(request).quote?.underway).toBe(true)
    const halfPeriod = Math.PI * Math.sqrt(((low + high) / 2) ** 3 / mu)
    expect(orbit(low, high, halfPeriod - 10).quote(request).reason).toMatch(/Too late to brake/)
    const late = orbit(low, high, halfPeriod - 10)
    late.ship.fuel = 1100
    const missed = late.quote(request)
    expect(missed.reason).toBe('Too late to brake at Jupiter on this pass')
    expect(missed.needsFuel).toBeUndefined()
    expect(missed.shortfallDeltaV).toBeUndefined()
    for (const c of [
      orbit(low, high, -hour),
      orbit(low, high / 2, hour),
      orbit(low * 2, high, hour),
    ]) {
      const offered = destinations(c.flight()).flatMap((g) => g.bodies.map((b) => b.id))
      expect(offered).not.toContain('jupiter')
      expect(c.quote(request).reason).toMatch(/^Already orbiting Jupiter · choose/)
    }
  })

  it.each([
    { targetId: 'mars', fuel: 15_500, goal: 500, margin: 50 },
    { targetId: 'mars', fuel: 18_000, goal: 1100, margin: 50 },
    { targetId: 'mars', fuel: 14_000, goal: 0, margin: 50 },
    { targetId: 'earth', fuel: 18_000, goal: 1100, margin: 140 },
  ])('re-quotes at $targetId after starting with $fuel kg', ({ targetId, fuel, goal, margin }) => {
    const c = cockpit()
    c.ship.fuel = fuel
    if (targetId === 'earth') journey(c, 'moon')
    const request = { program: 'transfer', targetId } as const
    expect(c.engage(request).quote).toMatchObject({ underway: false, fuelAfter: goal })
    if (targetId === 'mars') {
      flyUntil(c, () => c.ship.frameId === 'sun')
      expect(reopen(c).quote(request).quote).toMatchObject({ underway: true, fuelAfter: goal })
    }
    flyUntil(c, () => c.ship.frameId === targetId)
    const resumed = reopen(c)
    const transfer = journey(resumed, targetId)
    const quote = transfer.quote.quote!
    expect(quote.underway).toBe(true)
    expect(quote.legs.at(-2)!.label).toBe('Corrections')
    expect(quote.legs.at(-2)!.deltaV).toBeCloseTo(margin, 1)
    expect(quote.legs.at(-1)).toMatchObject({ label: 'Steering reserve', deltaV: 25 })
    expect(quote.deltaV).toBeCloseTo(
      quote.legs.reduce((sum, leg) => sum + leg.deltaV, 0),
      8,
    )
    const remaining = deltaVLeft(c.ship) - quote.deltaV
    expect(quote.fuelAfter).toBeCloseTo(
      c.ship.dryMass * Math.expm1(remaining / engineExhaust(0)),
      5,
    )
    expect(quote.fuelAfter).toBeGreaterThanOrEqual(goal)
    expect(quote.fuelAfter).toBeLessThan(goal + 1)
    expect(quote.summary.includes('may use all fuel')).toBe(goal === 0)
    expect(transfer.message).toMatch(/^In orbit/)
    expect(transfer.used).toBeLessThan(quote.deltaV)
    expect(resumed.ship.fuel).toBeGreaterThan(quote.fuelAfter!)
    expect(resumed.ship.fuel).toBeLessThan(goal + 50)
    const { near, high } = promised(quote.summary)
    const height = (resumed.flight().orbit.apoapsis! - body(targetId).radius) / 1000
    expect(height).toBeGreaterThan(near * 0.98)
    expect(height).toBeLessThan(high)

    // An unused correction allowance can still lower the far side in flight.
    // Re-quoting must not change the propellant spent on the same approach.
    flyUntil(c, () => !c.display().engaged)
    expect(c.last()).toMatch(/^In orbit/)
    expect(resumed.ship.fuel).toBeCloseTo(c.ship.fuel, 1)
  })

  it.each([
    { fuel: 14_400, quoted: 0, retained: 500 },
    { fuel: 16_200, quoted: 500, retained: 1100 },
  ])('keeps the same extra fare at Mars from $fuel kg', ({ fuel, quoted, retained }) => {
    const c = cockpit()
    c.ship.fuel = fuel
    const request = { program: 'transfer', targetId: 'mars' } as const
    const departure = c.engage(request).quote!
    flyUntil(c, () => c.ship.frameId === 'sun')
    const solar = reopen(c).quote(request).quote!
    flyUntil(c, () => c.ship.frameId === 'mars')
    const entry = reopen(c)
    flyUntil(c, () => c.display().phase === 'burning')
    expect(c.display().label).toBe('Set the approach to Mars')
    flyUntil(c, () => c.display().phase === 'coasting')
    expect(c.ship.fuel).toBeLessThan(entry.ship.fuel)
    const approach = reopen(c)
    flyUntil(c, () => !c.display().engaged)
    expect(c.last()).toMatch(/^In orbit/)
    expect(c.ship.fuel).toBeGreaterThan(retained)
    expect(c.ship.fuel).toBeLessThan(retained + 50)
    expect(c.flight().orbit.apoapsis!).toBeLessThan(0.5 * c.flight().primary.soi)

    const quotes = [departure, solar]
    for (const resumed of [entry, approach]) {
      const trip = journey(resumed, 'mars')
      expect(trip.message).toMatch(/^In orbit/)
      expect(trip.used).toBeLessThan(trip.quote.quote!.deltaV)
      expect(trip.clearance.get('mars')).toBeGreaterThan(0)
      expect(resumed.ship.fuel).toBeCloseTo(c.ship.fuel, 1)
      expect(resumed.flight().orbit.periapsis / c.flight().orbit.periapsis).toBeCloseTo(1, 4)
      expect(resumed.flight().orbit.apoapsis! / c.flight().orbit.apoapsis!).toBeCloseTo(1, 4)
      quotes.push(trip.quote.quote!)
    }
    // The full allowance can cost a fare and put us in a much lower orbit.
    // An intermediate correction can give a higher orbit than either endpoint.
    for (const quote of quotes) {
      expect(quote.fuelAfter).toBeGreaterThanOrEqual(quoted)
      expect(quote.fuelAfter).toBeLessThan(quoted + 1)
      expect(quote.summary.includes('may use all fuel')).toBe(quoted === 0)
      expect(quote.summary).toMatch(/High point uncertain.*may cost a jump/)
      expect(quote.summary).not.toContain('×')
      expect(quote.legs.at(-2)).toMatchObject({ label: 'Corrections' })
      expect(quote.legs.at(-1)).toMatchObject({ label: 'Steering reserve', deltaV: 25 })
    }
  })

  it('replans the remaining braking after cutting a Mars capture partway through', () => {
    const c = cockpit()
    c.ship.fuel = 15_500
    const request = { program: 'transfer', targetId: 'mars' } as const
    c.engage(request)
    flyUntil(c, () => c.ship.frameId === 'mars')
    const entry = reopen(c).quote(request).quote!
    const halfway = (c.ship.fuel + entry.fuelAfter!) / 2
    flyUntil(c, () => c.ship.fuel < halfway)
    expect(c.display()).toMatchObject({ phase: 'burning', label: 'Capture at Mars' })
    c.dispatch({ type: 'disengage' })
    const partial = reopen(c)
    const trip = journey(partial, 'mars')
    const quote = trip.quote.quote!
    expect(quote.underway).toBe(true)
    expect(quote.legs[0]!.label).toBe('Late capture at Mars')
    expect(quote.deltaV).toBeLessThan(entry.deltaV * 0.7)
    expect(quote.fuelAfter).toBeGreaterThanOrEqual(500)
    expect(quote.fuelAfter).toBeLessThan(partial.ship.fuel)
    expect(trip.used).toBeLessThan(quote.deltaV)
    expect(trip.message).toMatch(/^In orbit/)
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
    expect(!!draft.needsFuel).toBe(from === 'low' || to === 'mercury')
    expect(draft.quote).toBeNull()
    c.dispatch({ type: 'engage', request })
    expect(c.display().engaged).toBe(false)
    expect(c.play.present(1, 1 / 60).message).toBe(draft.reason)
    expect(c.ship.fuel).toBe(fuel)
  })
})
