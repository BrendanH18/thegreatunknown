import { describe, expect, it } from 'vitest'
import type { AutopilotLeg, Steering } from '../core/contracts'
import { conic } from '../physics/kepler'
import { cross, inner, norm, times, unit, vec } from '../physics/vectors'
import { reserve } from './arrival'
import { createSurface, type SurfaceRequest } from './surface'
import { createDescent } from './surfaceDescent'
import { bodyOf, finish, inOrbit, terrain } from './surfaceFlight.fixture'
import { createGround } from './surfaceGround'
import { accelerationOf, climbCost } from './surfaceThrust'

type Flight = ReturnType<typeof inOrbit>
const minute = 60
const degrees = Math.PI / 180

function steering(leg: AutopilotLeg): Steering {
  if (leg.kind !== 'steer') throw new Error('Expected to steer: ' + JSON.stringify(leg))
  return leg.steering
}

function ends(flight: Flight) {
  const body = bodyOf(flight.ship.frameId)
  const orbit = conic(flight.ship, body.mu)
  return [orbit.periapsis - body.radius, orbit.apoapsis! - body.radius] as const
}

/** Angle in degrees between the hull's axis and straight up. */
function tilt({ ship }: Flight) {
  const { x, y, z, w } = ship.attitude
  const nose = vec(-2 * (x * z + w * y), -2 * (y * z - w * x), -(1 - 2 * (x * x + y * y)))
  return Math.acos(Math.min(1, inner(nose, unit(ship.position)))) / degrees
}

function quoted(flight: Flight, program: ReturnType<typeof createSurface>) {
  const result = flight.quote(program)
  if (!result.ok) throw new Error(result.reason)
  return result.quote
}

/** Fly the descent leg to the hover. Every tick is measured with the flight's
 * own contact reader, independent of what the steering believes. */
function settle(flight: Flight, steer: Steering, height: number) {
  const { ship } = flight
  const start = { time: flight.time, deltaV: ship.deltaV }
  let lowest = Infinity
  let soonest = Infinity
  flight.steer(steer, (throttle) => {
    const { phase, clearance, vertical, lateral } = steer.status()
    // A tenth of the engine stays in hand, whatever happens.
    expect(throttle).toBeLessThan(0.901)
    const measured = flight.clearance()
    lowest = Math.min(lowest, measured)
    // One tick apart.
    expect(Math.abs(measured - clearance)).toBeLessThan(40)
    if (vertical < -1) soonest = Math.min(soonest, measured / -vertical)
    // Never low and fast at once.
    if (lateral > 100) expect(measured).toBeGreaterThan(0.6 * height + 0.5 * lateral)
    return phase.startsWith('Hover')
  })
  expect(steer.outcome).toBe('flying')
  expect(lowest).toBeGreaterThan(0.95 * height)
  expect(soonest).toBeGreaterThan(2.5)
  return { seconds: flight.time - start.time, deltaV: start.deltaV - ship.deltaV, lowest, soonest }
}

function hover(flight: Flight, steer: Steering, height: number, seconds: number) {
  const { ship } = flight
  const start = { time: flight.time, deltaV: ship.deltaV }
  const seen = { low: Infinity, high: 0, drift: 0, tilt: 0, jump: 0 }
  let last = 0
  flight.steer(steer, (throttle) => {
    const age = flight.time - start.time
    const { clearance, lateral } = steer.status()
    if (age > 1) {
      const measured = flight.clearance()
      seen.low = Math.min(seen.low, measured)
      seen.high = Math.max(seen.high, measured)
      seen.drift = Math.max(seen.drift, lateral)
      seen.tilt = Math.max(seen.tilt, tilt(flight))
      seen.jump = Math.max(seen.jump, Math.abs(throttle - last))
    }
    last = throttle
    expect(Math.abs(clearance - height)).toBeLessThan(3)
    return age >= seconds
  })
  expect(steer.outcome).toBe('flying')
  expect(flight.time - start.time).toBeGreaterThanOrEqual(seconds)
  return { ...seen, deltaV: start.deltaV - ship.deltaV }
}

function toOrbit(flight: Flight, program: ReturnType<typeof createSurface>) {
  const start = flight.ship.deltaV
  let lowest = Infinity
  const log: string[] = []
  for (let i = 0; i < 5; i++) {
    const leg = flight.toSteering(program, log)
    if (leg.kind !== 'steer') return { leg, log, lowest, deltaV: start - flight.ship.deltaV }
    flight.steer(leg.steering, () => {
      lowest = Math.min(lowest, flight.clearance())
    })
    expect(leg.steering).toMatchObject({ outcome: 'done', message: 'Climb complete' })
  }
  throw new Error('No orbit')
}

describe('ground', () => {
  it('measures like the contact test of the flight, at any epoch and place', () => {
    const body = bodyOf('moon')
    const ground = createGround(body, terrain)
    for (let i = 0; i < 40; i++) {
      // A sidereal month in all.
      const time = 21_074_220 + 59_000 * i
      const place = [4 * i - 80, 37 * i, 20 * i] as const
      const flight = inOrbit('moon', 3_000 + 900 * i, ...place, 18_000, 0, terrain, time)
      const now = ground.read(flight.ship, flight.time)
      expect(now.clearance).toBeCloseTo(flight.clearance(), 5)
      expect(now.vertical).toBeCloseTo(0, 8)
      expect(now.load).toBeCloseTo(0, 8)
      // The heading of the surface velocity differs from the inertial one.
      const spin = times(body.pole, body.spinRate)
      const below = cross(spin, flight.ship.position)
      const { x, y, z } = flight.ship.velocity
      expect(now.lateral).toBeCloseTo(norm(vec(x - below.x, y - below.y, z - below.z)), 8)
    }
  })

  it('flies no trial that the flight computer would reject', () => {
    const controls = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
    const lost: Steering = {
      outcome: 'flying',
      message: '',
      plan: () => ({ controls, target: vec(NaN, 1, 0), seconds: 1 / 60 }),
      status: () => ({ phase: '', clearance: 0, vertical: 0, lateral: 0 }),
    }
    const flight = inOrbit('moon', 104e3, 0, 0, 90)
    expect(() => flight.steer(lost, () => true)).toThrow('Target is not a unit vector')
  })
})

describe('descend', () => {
  // Altitude, latitude, longitude, heading, fuel, clearance.
  const sites = [
    ['moon', 104e3, 0, 0, 90, 18_000, 250],
    ['moon', 104e3, 30, 120, 10, 10_000, 50],
    ['moon', 60e3, -60, 250, 300, 12_000, 1000],
    ['europa', 94e3, 5, 70, 80, 9_000, 250],
  ] as const

  for (const [id, altitude, latitude, longitude, heading, fuel, height] of sites)
    it(`hovers ${height} m over ${id} at ${latitude}° and returns`, () => {
      const flight = inOrbit(id, altitude, latitude, longitude, heading, fuel)
      const { ship } = flight
      const { mu, radius } = bodyOf(id)
      const program = createSurface({ program: 'descend', clearance: height })
      const quote = quoted(flight, program)
      const [lower, brake, wait, reserve] = quote.legs
      expect(quote.legs.map((leg) => leg.label)).toEqual([
        'Lower periapsis',
        'Brake to a hover',
        'Hover · each minute',
        'Reserve for the climb',
      ])

      const before = ship.deltaV
      const log: string[] = []
      const descent = steering(flight.toSteering(program, log))
      expect([...new Set(log)]).toEqual(['Lower periapsis', 'Coast to braking', 'steer'])
      expect(before - ship.deltaV).toBeCloseTo(lower!.deltaV, -1)
      // Low, yet clear of everything measured under the braking arc.
      expect(ends(flight)[0]).toBeGreaterThan(height + 1_500)
      expect(ends(flight)[0]).toBeLessThan(height + 8_000)

      const arrival = settle(flight, descent, height)
      expect(Math.abs(arrival.deltaV / brake!.deltaV - 1)).toBeLessThan(0.05)
      expect(Math.abs(flight.time - quote.arrival)).toBeLessThan(120)
      // Little above the orbital speed that has to go.
      expect(arrival.deltaV).toBeLessThan(1.1 * Math.sqrt(mu / radius))

      const still = hover(flight, descent, height, minute)
      expect(still.low).toBeGreaterThan(height - 1)
      expect(still.high).toBeLessThan(height + 1)
      expect(still.drift).toBeLessThan(0.1)
      expect(still.tilt).toBeLessThan(3)
      expect(still.jump).toBeLessThan(0.002)
      expect(still.deltaV / wait!.deltaV).toBeCloseTo(1, 1)

      const home = createSurface({ program: 'ascend', altitude })
      const climb = quoted(flight, home)
      const back = toOrbit(flight, home)
      expect(back.leg).toMatchObject({ kind: 'done' })
      expect(Math.abs(back.deltaV / climb.deltaV - 1)).toBeLessThan(0.05)
      expect(back.lowest).toBeGreaterThan(0.95 * height)
      for (const end of ends(flight)) expect(Math.abs(end - altitude)).toBeLessThan(5_000)
      // The promised reserve covers the way back with a tenth to spare.
      expect(reserve!.deltaV).toBeGreaterThan(1.09 * back.deltaV)
      expect(before - ship.deltaV).toBeLessThan(quote.deltaV)
      console.info(
        `${id} ${latitude}° ${height} m: quote ${quote.deltaV.toFixed(0)}, brake ` +
          `${arrival.deltaV.toFixed(0)} m/s in ${arrival.seconds.toFixed(0)} s, hover ` +
          `${still.low.toFixed(2)}–${still.high.toFixed(2)} m, drift ${still.drift.toFixed(3)} m/s, ` +
          `climb ${back.deltaV.toFixed(0)} m/s`,
      )
    }, 20_000)

  it('climbs back by itself into the plane it came from when fuel runs down', () => {
    const flight = inOrbit('moon', 104e3, 40, 200, 340, 8_900)
    const { ship } = flight
    const normal = conic(ship, bodyOf('moon').mu).normal
    const program = createSurface({ program: 'descend', clearance: 250 })
    const { legs } = quoted(flight, program)
    expect(legs.map(({ label }) => label)).toContain('Hover · each minute')
    const descent = steering(flight.toSteering(program))
    settle(flight, descent, 250)
    const started = flight.time
    flight.steer(descent)
    expect(descent).toMatchObject({ outcome: 'done', message: 'Fuel reserve · climbing' })
    expect(descent.plan(ship, flight.time, 1 / 60, 0)).toBeNull()
    // A quote that was accepted left at least the minute it promised.
    expect(flight.time - started).toBeGreaterThan(minute)

    const back = toOrbit(flight, program)
    expect(back.log[0]).toBe('steer')
    expect(back.log).toContain('Circularize')
    expect(back.leg).toMatchObject({
      kind: 'done',
      message: expect.stringMatching(/^In orbit · 10\d × 10\d km$/) as string,
    })
    expect(inner(conic(ship, bodyOf('moon').mu).normal, normal)).toBeGreaterThan(0.999)
    expect(ship.deltaV).toBeGreaterThan(100)
  }, 20_000)

  it('corrects what the tide of the parent does to a coast at low warp', () => {
    // Saturn moves the far end of this orbit by kilometres.
    const flight = inOrbit('dione', 34e3, 20, 0, 120, 2_500)
    const program = createSurface({ program: 'descend', clearance: 60 })
    const log: string[] = []
    const descent = steering(flight.toSteering(program, log, true))
    expect(log.filter((label) => label === 'Coast to braking').length).toBeGreaterThan(1)
    expect(log).toContain('Trim periapsis')
    expect(flight.clearance()).toBeGreaterThan(500)
    expect(flight.clearance()).toBeLessThan(8_000)
    settle(flight, descent, 60)

    // Nor may it take back a start just below the highest orbit allowed.
    const high = inOrbit('tethys', 74.9e3, 20, 0, 120)
    const limit = createSurface({ program: 'descend', clearance: 60 })
    expect(high.quote(limit).ok).toBe(true)
    expect(high.toSteering(limit, [], true).kind).toBe('steer')
  }, 20_000)

  it('returns to orbit before it brakes when the fuel no longer covers the visit', () => {
    const flight = inOrbit('dione', 34e3, 15, 60, 120, 1_230)
    const program = createSurface({ program: 'descend', clearance: 250 })
    expect(flight.quote(program).ok).toBe(true)
    const log: string[] = []
    // On the way down the tide leaves it with a longer burn to the hover.
    expect(flight.toSteering(program, log, true)).toMatchObject({
      kind: 'stop',
      reason: expect.stringMatching(/^Too little Δv left to hover · In orbit · /) as string,
    })
    expect(log).toContain('Coast to braking')
    expect(ends(flight)[0]).toBeGreaterThan(20e3)
  }, 20_000)

  it('moves between heights from a hover without leaving it', () => {
    const flight = inOrbit('moon', 104e3, 10, 30, 60, 12_000)
    settle(
      flight,
      steering(flight.toSteering(createSurface({ program: 'descend', clearance: 400 }))),
      400,
    )
    for (const height of [60, 700]) {
      const program = createSurface({ program: 'descend', clearance: height })
      const quote = quoted(flight, program)
      expect(quote.legs[0]!.label).toBe('Brake to a hover')
      const low = Math.min(height, flight.clearance())
      const steer = steering(flight.next(program))
      let lowest = Infinity
      flight.steer(steer, () => {
        lowest = Math.min(lowest, flight.clearance())
        return steer.status().phase.startsWith('Hover')
      })
      expect(lowest).toBeGreaterThan(low - 2)
      expect(flight.clearance()).toBeGreaterThan(height - 2)
      expect(flight.clearance()).toBeLessThan(height + 2)
    }
  }, 20_000)

  it('waits for the next pass and lowers an eccentric orbit at its far end', () => {
    const flight = inOrbit('moon', 30e3, 12, 80, 100)
    const { ship } = flight
    // Up to 200 km on the other side, just past periapsis.
    const { mu, radius } = bodyOf('moon')
    const far = radius + 200e3
    const r = norm(ship.position)
    Object.assign(
      ship.velocity,
      times(ship.velocity, Math.sqrt((2 * mu * far) / (r * (r + far))) / norm(ship.velocity)),
    )
    const program = createSurface({ program: 'descend', clearance: 250 })
    const log: string[] = []
    const quote = quoted(flight, program)
    const descent = steering(flight.toSteering(program, log))
    const coast = 'Coast to braking'
    expect(log).toEqual(['Lower periapsis', 'Lower periapsis', coast, coast, 'steer'])
    const arrival = settle(flight, descent, 250)
    expect(arrival.deltaV + quote.legs[0]!.deltaV).toBeLessThan(1_900)
  }, 20_000)

  it('clears a wall anywhere across the braking path', () => {
    const body = bodyOf('moon')
    // A smooth world, but for a ridge along one meridian with 25° slopes.
    for (const distance of [15e3, 35e3, 55e3, 75e3, 90e3]) {
      const world = {
        reliefBound: () => 2_500,
        height: (_: unknown, { x, y }: { x: number; y: number }) =>
          Math.max(0, 2_500 - 0.47 * Math.abs(Math.atan2(y, x) * body.radius - distance)),
      }
      const flight = inOrbit('moon', 6_000, 0, 0, 90, 10_000, 0, world)
      const { ship, time } = flight
      const home = body.radius + 104e3
      const { normal } = conic(ship, body.mu)
      const steer = createDescent(body, world, 100, home, normal, time)
      let lowest = Infinity
      let top = -Infinity
      flight.steer(steer, () => {
        const clearance = flight.clearance()
        lowest = Math.min(lowest, clearance)
        top = Math.max(top, norm(ship.position) - body.radius - clearance)
        return steer.status().phase.startsWith('Hover')
      })
      expect(top, String(distance)).toBeGreaterThan(2_000)
      expect(lowest, String(distance)).toBeGreaterThan(95)
    }
  }, 20_000)

  it('does the same on every run, however finely it is sliced', () => {
    const flight = inOrbit('moon', 104e3, 0, 0, 90)
    const ask = () => createSurface({ program: 'descend', clearance: 250 })
    const quote = flight.quote(ask())
    const situation = flight.situation()
    const work = ask().quote(situation)
    let step = work.next()
    let slices = 0
    while (!step.done) {
      // Another program may restamp the shared tree across a yield.
      situation.tree.sample(1e6 * slices++)
      step = work.next()
    }
    expect(step.value).toEqual(quote)
    expect(slices).toBeGreaterThan(100)
  })
})

describe('ascend', () => {
  /** At rest, or falling, over a site that a real descent would leave behind. */
  function over(
    id: string,
    height: number,
    latitude: number,
    fall: number,
    along: number,
    fuel: number,
  ) {
    const flight = inOrbit(id, 1_000, latitude, 33, 90, fuel)
    const { ship } = flight
    const body = bodyOf(id)
    const up = unit(ship.position)
    const east = unit(cross(body.pole, up))
    const ground = createGround(body, terrain)
    const { altitude, clearance } = ground.read(ship, flight.time)
    Object.assign(ship.position, times(up, body.radius + altitude - clearance + height))
    const wind = cross(times(body.pole, body.spinRate), ship.position)
    for (const axis of ['x', 'y', 'z'] as const)
      ship.velocity[axis] = wind[axis] - fall * up[axis] + along * east[axis]
    // Shortest turn from -Z to straight up.
    const size = Math.hypot(up.y, -up.x, 1 - up.z)
    Object.assign(ship.attitude, { x: up.y / size, y: -up.x / size, z: 0, w: (1 - up.z) / size })
    expect(tilt(flight)).toBeLessThan(1e-5)
    expect(flight.clearance()).toBeCloseTo(height, 3)
    return flight
  }

  it('stops a fall of 100 m/s at 500 m before it climbs', () => {
    const flight = over('moon', 500, 20, 100, 0, 8_000)
    const program = createSurface({ program: 'ascend', altitude: 104e3 })
    const quote = quoted(flight, program)
    const back = toOrbit(flight, program)
    expect(back.lowest).toBeGreaterThan(100)
    expect(back.leg.kind).toBe('done')
    expect(Math.abs(back.deltaV / quote.deltaV - 1)).toBeLessThan(0.05)
  }, 20_000)

  it('leaves eastward from rest', () => {
    const { mu, pole } = bodyOf('callisto')
    const flight = over('callisto', 80, -35, 0, 0, 10_000)
    const back = toOrbit(flight, createSurface({ program: 'ascend', altitude: 145e3 }))
    expect(back.leg.kind).toBe('done')
    expect(inner(conic(flight.ship, mu).normal, pole)).toBeCloseTo(Math.cos(35 * degrees), 2)
  }, 20_000)

  it('keeps the direction of a descent given up halfway', () => {
    const flight = inOrbit('moon', 104e3, 30, 120, 250, 14_000)
    const { mu } = bodyOf('moon')
    const { normal } = conic(flight.ship, mu)
    const descent = steering(
      flight.toSteering(createSurface({ program: 'descend', clearance: 250 })),
    )
    flight.steer(descent, () => descent.status().lateral < 700)
    const spent = flight.ship.deltaV
    const back = toOrbit(flight, createSurface({ program: 'ascend', altitude: 104e3 }))
    expect(back.leg.kind).toBe('done')
    expect(back.lowest).toBeGreaterThan(250)
    expect(spent - flight.ship.deltaV).toBeLessThan(1_300)
    expect(inner(conic(flight.ship, mu).normal, normal)).toBeGreaterThan(0.999)
  }, 20_000)

  it('only rounds out a low pass that already reaches the goal', () => {
    const flight = inOrbit('moon', 104e3, 30, 120, 250)
    flight.toSteering(createSurface({ program: 'descend', clearance: 250 }))
    const program = createSurface({ program: 'ascend', altitude: 104e3 })
    const quote = quoted(flight, program)
    expect(quote.legs.map((leg) => leg.label)).toEqual(['Circularize', 'Steering reserve'])
    const back = toOrbit(flight, program)
    expect(back.log).toEqual(['Circularize', 'Circularize', 'done'])
    expect(back.deltaV).toBeLessThan(40)
  }, 20_000)

  it('reaches the same orbit from any suborbital arc', () => {
    // Share of the goal height, of the orbital speed sideways, and upward.
    for (const [id, goal, high, sideways, rise] of [
      ['moon', 104e3, 0.6, 0.985, 0.06],
      ['moon', 104e3, 0.9, 0.5, 0.06],
      ['moon', 104e3, 0.97, 0.985, -0.06],
      ['dione', 34e3, 0.8, 0.9, -0.06],
      ['dione', 34e3, 0.9, 0, 0],
      ['dione', 34e3, 0.97, 0.9, 0.06],
    ] as const) {
      const flight = inOrbit(id, high * goal, 25, 80, 70, 9_000)
      const { ship } = flight
      const speed = norm(ship.velocity)
      const up = unit(ship.position)
      for (const axis of ['x', 'y', 'z'] as const)
        ship.velocity[axis] = sideways * ship.velocity[axis] + rise * speed * up[axis]
      const label = [id, high, sideways, rise].join(' ')
      const program = createSurface({ program: 'ascend', altitude: goal })
      const quote = quoted(flight, program)
      const back = toOrbit(flight, program)
      expect(back.leg.kind, label).toBe('done')
      for (const end of ends(flight))
        expect(Math.abs(end - goal), label).toBeLessThan(0.05 * goal + 1_000)
      const burnt = quote.deltaV - reserve
      expect(Math.abs(back.deltaV - burnt), label).toBeLessThan(0.05 * burnt + 5)
    }
  }, 20_000)

  it('spends the last fuel on an orbit that clears the ground, or says it cannot', () => {
    const mass = (deltaV: number) => 6_000 * Math.expm1(deltaV / (450 * 9.80665))
    // Share of the insertion that the climb left in the tank.
    const insert = (share: number) => {
      const flight = over('moon', 50, 10, 0, 0, 18_000)
      const program = createSurface({ program: 'ascend', altitude: 1e6 })
      const { legs } = quoted(flight, program)
      flight.steer(steering(flight.toSteering(program)))
      flight.ship.fuel = mass(share * legs[1]!.deltaV)
      const log: string[] = []
      return { leg: flight.toSteering(program, log), log, low: ends(flight)[0] }
    }
    const enough = insert(0.9)
    expect(enough.log).toContain('Raise periapsis')
    expect(enough.leg.kind).toBe('done')
    expect(enough.low).toBeGreaterThan(20e3)
    const little = insert(0.03)
    expect(little.log).toEqual(['stop'])
    expect(little.leg).toEqual({ kind: 'stop', reason: 'Not enough fuel to reach orbit' })
  }, 20_000)

  it('keeps a true reserve: the estimate is never below a whole climb', () => {
    for (const [id, altitude] of [
      ['moon', 104e3],
      ['europa', 94e3],
      ['mercury', 146e3],
      ['rhea', 46e3],
      ['hyperion', 30e3],
    ] as const)
      for (const [height, fuel] of [
        [50, 18_000],
        [3_000, 9_500],
      ] as const) {
        const flight = over(id, height, 10, 0, 0, fuel)
        const { ship } = flight
        const { mu, radius } = bodyOf(id)
        const quote = quoted(flight, createSurface({ program: 'ascend', altitude }))
        const start = norm(ship.velocity)
        const r = norm(ship.position)
        const cost = climbCost(mu, r, radius + altitude, 0, start, accelerationOf(ship))
        const burnt = quote.deltaV - reserve
        expect(cost, id).toBeGreaterThan(burnt)
        expect(cost, id).toBeLessThan(1.04 * burnt + 12)
      }
  }, 20_000)
})

describe('refusals', () => {
  const descend = { program: 'descend', clearance: 250 } as const
  const ascend = { program: 'ascend', altitude: 104e3 } as const

  /** The quote and the first leg have to agree. */
  function refused(flight: Flight, request: SurfaceRequest, change = {}) {
    const situation = { ...flight.situation(), ...change }
    const quote = finish(createSurface(request).quote(situation))
    const leg = finish(createSurface(request).next(situation))
    if (quote.ok) throw new Error('Accepted')
    expect(leg).toEqual({ kind: 'stop', reason: quote.reason })
    return quote.reason
  }

  it('needs airless solid ground with room for an orbit', () => {
    const above = (id: string, altitude: number) => inOrbit(id, altitude, 10, 20, 90)
    for (const request of [descend, ascend]) {
      expect(refused(above('earth', 400e3), request)).toBe('Airless worlds only')
      expect(refused(above('mars', 400e3), request)).toBe('Airless worlds only')
      expect(refused(above('titan', 400e3), request)).toBe('Airless worlds only')
      expect(refused(above('jupiter', 2e6), request)).toBe('No solid ground here')
      expect(refused(above('sun', 5e9), request)).toBe('No solid ground here')
      expect(refused(above('mimas', 20e3), request)).toBe('No stable orbit here')
      const moon = above('moon', 104e3)
      expect(refused(moon, request, { terrain: null })).toBe('No solid ground here')
      const landed = { ...moon.situation().ship, landed: true }
      expect(refused(moon, request, { ship: landed })).toBe('On the ground')
    }
  })

  it('only comes down from a low orbit', () => {
    expect(refused(inOrbit('moon', 900e3, 0, 0, 90), descend)).toBe(
      'Lower the high point first · below 313 km',
    )
    // Tethys has room for less than three times the parking height.
    expect(refused(inOrbit('tethys', 80e3, 0, 0, 90), descend)).toBe(
      'Lower the high point first · below 75 km',
    )
    const eccentric = inOrbit('moon', 104e3, 0, 0, 90)
    Object.assign(eccentric.ship.velocity, times(eccentric.ship.velocity, 1.1))
    expect(refused(eccentric, descend)).toMatch(/^Lower the high point first/)
    const escaping = inOrbit('moon', 104e3, 0, 0, 90)
    Object.assign(escaping.ship.velocity, times(escaping.ship.velocity, 1.5))
    expect(refused(escaping, descend)).toBe('Enter orbit first')
    expect(refused(escaping, ascend)).toBe('Enter orbit first')
  })

  it('only comes down with the fuel to return', () => {
    const ask = (id: string, altitude: number, fuel: number) =>
      inOrbit(id, altitude, 0, 0, 90, fuel).quote(createSurface(descend))
    const short = ask('moon', 104e3, 4_000)
    expect(short).toMatchObject({
      ok: false,
      reason: expect.stringMatching(
        /^Needs Δv 3,\d{3} m\/s to hover and return · 2,254 m\/s left$/,
      ) as string,
    })
    expect(ask('mercury', 146e3, 18_000)).toMatchObject({ ok: false })
    // The limit itself: what the quote asks for is enough to get it accepted.
    const quote = quoted(inOrbit('moon', 104e3, 0, 0, 90, 9_000), createSurface(descend))
    const mass = (deltaV: number) => 6_000 * Math.exp(deltaV / (450 * 9.80665)) - 6_000
    expect(ask('moon', 104e3, mass(quote.deltaV + 20)).ok).toBe(true)
    expect(ask('moon', 104e3, mass(quote.deltaV - 20)).ok).toBe(false)
  })

  it('names the heights and orbits it can reach', () => {
    const flight = inOrbit('moon', 104e3, 0, 0, 90)
    // As low as a finished climb may end. There is nothing to burn.
    expect(refused(inOrbit('moon', 19.5e3, 0, 0, 90), { program: 'ascend', altitude: 20e3 })).toBe(
      'Already in orbit · use Change altitude',
    )
    for (const clearance of [0, 19, 5_001, NaN])
      expect(
        finish(createSurface({ program: 'descend', clearance }).quote(flight.situation())),
      ).toEqual({
        ok: false,
        reason: 'Choose a height of 20 to 5,000 m',
      })
    expect(refused(flight, ascend)).toBe('Already in orbit · use Change altitude')
    const low = inOrbit('moon', 8e3, 0, 0, 90)
    for (const altitude of [10e3, 1e9, NaN])
      expect(finish(createSurface({ program: 'ascend', altitude }).quote(low.situation()))).toEqual(
        {
          ok: false,
          reason: 'Choose an altitude of 20 to 31,384 km',
        },
      )
    const empty = inOrbit('moon', 8e3, 0, 0, 90, 1)
    Object.assign(empty.ship.velocity, times(empty.ship.velocity, 0.2))
    expect(empty.quote(createSurface(ascend)).ok).toBe(false)
  })
})
