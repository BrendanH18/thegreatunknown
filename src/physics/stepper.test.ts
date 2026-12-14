import { expect, it } from 'vitest'
import type { Body, Propulsion, StarSystem, State, StepResult, Vec3 } from '../core/contracts'
import { solarSystem } from '../universe'
import { switchFrame } from './ephemeris'
import { createEphemeris, createForecast, createOrbitStepper, propagate } from './index'

const sphere = { height: () => 0 }
const idle: Propulsion = {
  active: false,
  accelerationAt: () => {
    throw new Error('inactive')
  },
}
const vec = (x = 0, y = 0, z = 0) => ({ x, y, z })
const state = (x: number, vx = 0, y = 0, vy = 0): State => ({
  position: vec(x, y),
  velocity: vec(vx, vy),
})
const result = (): StepResult => ({ frameId: '', seconds: 0, rails: false, reason: 'normal' })
const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const sol = solarSystem()
const star = {
  ...sol.bodies[0]!,
  radius: 10,
  mu: 1e-18,
  mass: 1,
  pole: vec(0, 0, 1),
  spinRate: 0,
  primeMeridian: 0,
}
const circle = {
  periapsis: 10000,
  epoch: 0,
  eccentricity: 0,
  inclination: 0,
  ascendingNode: 0,
  argumentOfPeriapsis: 0,
  meanAnomaly: 0,
}
function system(...bodies: Body[]): StarSystem {
  return { star: { ...sol.star, mass: bodies[0]!.mass }, bodies, companions: [] }
}
const planet: Body = {
  ...star,
  kind: 'rocky',
  id: 'planet',
  parentId: 'sun',
  orbit: circle,
  mass: 0.1 ** 2.5,
}
const moon: Body = {
  ...planet,
  id: 'moon',
  parentId: 'planet',
  orbit: { ...circle, periapsis: 500 },
  mass: planet.mass * 0.1 ** 2.5,
}
const mu = 3.986004418e14
const single = system({ ...star, mu })

it('keeps numerical energy and phase for 100 orbits at 1,000×', () => {
  const stepper = createOrbitStepper(single, sphere)
  const r = 7e6,
    v = Math.sqrt(mu / r)
  const duration = (100 * 2 * Math.PI * r) / v
  const ship = state(r, 0, 0, v),
    expected = state(0),
    out = result()
  let maxEnergy = 0,
    maxPosition = 0,
    maxVelocity = 0
  for (let t = 0; t < duration;) {
    const h = Math.min(1000 / 60, duration - t)
    stepper.advance(ship, 'sun', idle, t, h, false, out)
    if (out.seconds !== h || out.rails || out.reason !== 'normal')
      throw new Error('Interrupted coast')
    t += h
    const { position: p, velocity: u } = ship
    const energy = (u.x * u.x + u.y * u.y) / 2 - mu / Math.hypot(p.x, p.y)
    maxEnergy = Math.max(maxEnergy, Math.abs(1 + (2 * energy * r) / mu))
    propagate({ ...circle, periapsis: r }, mu, t, expected)
    maxPosition = Math.max(maxPosition, distance(p, expected.position))
    maxVelocity = Math.max(maxVelocity, distance(u, expected.velocity))
  }
  console.info({ maxEnergy, maxPosition, maxVelocity })
  expect(maxEnergy).toBeLessThan(1e-4)
  expect(maxPosition).toBeLessThan(10)
  expect(maxVelocity).toBeLessThan(0.01)
})

it.each([0, 0.5, 1 - 1e-12, 1, 1 + 1e-12, 2.5])(
  'agrees with conics for a tilted 100,000× coast, e=%d',
  (eccentricity) => {
    const stepper = createOrbitStepper(single, sphere)
    const orbit = { ...circle, periapsis: 7e6, inclination: 2, ascendingNode: 1, eccentricity }
    const ship = state(0),
      expected = state(0),
      out = result()
    propagate(orbit, mu, -400, ship)
    const h = 1e5 / 60
    stepper.advance(ship, 'sun', idle, -400, h, true, out)
    propagate(orbit, mu, h - 400, expected)
    expect(out).toEqual({ frameId: 'sun', reason: 'normal', seconds: h, rails: true })
    expect(stepper.stats().evaluations).toBe(0)
    expect(distance(ship.position, expected.position)).toBeLessThan(1e-6)
    expect(distance(ship.velocity, expected.velocity)).toBeLessThan(1e-9)
  },
)

it('includes all direct and indirect terms at a non-root origin, isolating presentation', () => {
  const stepper = createOrbitStepper(
    system({ ...star, mu: 1e8 }, { ...planet, mu: 1e5 }, { ...moon, mu: 1e4 }),
    sphere,
  )
  const ship = state(100),
    out = result(),
    dt = 1e-6
  const before = structuredClone(stepper.presentation.sources)
  stepper.advance(ship, 'planet', idle, 0, dt, false, out)
  const ax =
    -1e5 / 100 ** 2 + 1e8 * (1 / 10000 ** 2 - 1 / 10100 ** 2) + 1e4 * (1 / 400 ** 2 - 1 / 500 ** 2)
  expect(ship.velocity.x / dt).toBeCloseTo(ax, 11)
  expect(stepper.presentation.sources).toEqual(before)
  expect(stepper.frame('moon').position.y).toBeGreaterThan(0)
})

it('integrates only the powered interval including a discontinuity on the last stage', () => {
  const stepper = createOrbitStepper(system(star), sphere)
  for (const cutoff of [0, 0.001, 0.25, 0.5, 1, 2, Infinity, undefined]) {
    const ship = state(1000, 5),
      out = result()
    const profile: Propulsion = {
      active: cutoff !== 0,
      ...(cutoff !== undefined && { cutoffSeconds: cutoff }),
      accelerationAt(t, a) {
        a.x = t >= (cutoff ?? Infinity) ? 0 : 2 + 4 * t
        a.y = a.z = 0
      },
    }
    stepper.advance(ship, 'sun', profile, 11, 1, cutoff !== 0, out)
    const c = Math.min(1, cutoff ?? Infinity)
    const dv = 2 * c + 2 * c * c
    expect(out).toEqual({
      frameId: 'sun',
      reason: c ? 'thrust' : 'normal',
      seconds: 1,
      rails: false,
    })
    expect(ship.velocity.x).toBeCloseTo(5 + dv, 12)
    expect(ship.position.x).toBeCloseTo(1005 + dv - c * c - (4 * c ** 3) / 3, 10)
  }
})

it('rejects invalid trials before mutation and fails closed on nonfinite forces', () => {
  const stepper = createOrbitStepper(system(star, planet), sphere)
  const ship = state(100),
    out = result()
  const before = structuredClone(stepper.sources)
  for (const cutoffSeconds of [NaN, -Infinity, -1, 0])
    expect(() =>
      stepper.advance(ship, 'sun', { ...idle, active: true, cutoffSeconds }, 50, 1, false, out),
    ).toThrow(RangeError)
  expect(stepper.sources).toEqual(before)
  for (const h of [0, -1, Infinity, NaN])
    expect(() => stepper.advance(ship, 'sun', idle, 0, h, false, out)).toThrow(RangeError)
  expect(() => stepper.advance(ship, 'galaxy', idle, 0, 1, false, out)).toThrow(RangeError)
  expect(() =>
    stepper.advance(
      ship,
      'sun',
      {
        active: true,
        accelerationAt: (_, a) => {
          a.x = NaN
        },
      },
      0,
      1,
      false,
      out,
    ),
  ).toThrow(RangeError)
  stepper.dispose()
  expect(() => stepper.advance(ship, 'sun', idle, 0, 1, false, out)).toThrow(RangeError)
  expect(ship).toEqual(state(100))
  expect(out).toEqual(result())
})

it('drops 100,000× before a full nested pass and switches both vectors at the accepted epoch', () => {
  const stepper = createOrbitStepper(system(star, planet, { ...moon, mu: 1000 }), sphere)
  const ship = state(300, 1000),
    out = result()
  stepper.advance(ship, 'planet', idle, 0, 1e5 / 60, true, out)
  expect(out).toMatchObject({ frameId: 'planet', reason: 'approach', rails: true })
  expect(out.seconds).toBeCloseTo(0.1375, 5)
  const warning = out.seconds
  stepper.advance(ship, out.frameId, idle, warning, 1, false, out)
  expect(out).toMatchObject({ frameId: 'moon', reason: 'approach' })
  const t = warning + out.seconds
  expect(t).toBeCloseTo(0.15, 5)
  const frame = stepper.frame('moon')
  expect(Math.hypot(ship.position.x, ship.position.y)).toBeCloseTo(50, 10)
  expect(ship.position.x + frame.position.x).toBeCloseTo(300 + 1000 * t, 4)
  expect(ship.velocity.x + frame.velocity.x).toBeCloseTo(1000.004, 3)
  expect(ship.velocity.y + frame.velocity.y).toBeCloseTo(0, 4)
  stepper.advance(ship, out.frameId, idle, t, 1, false, out)
  expect(out.reason).toBe('surface')
  expect(out.seconds).toBeCloseTo(0.04, 5)
})

it('chooses the smallest containing SOI then stable ID and exits into a sibling without bouncing', () => {
  const sibling = {
    ...planet,
    id: 'a',
    mass: planet.mass / 10,
    orbit: { ...circle, periapsis: 10100 },
  }
  const other = { ...sibling, id: 'z', orbit: { ...sibling.orbit, meanAnomaly: 0.01 } }
  for (const pair of [
    [sibling, other],
    [other, sibling],
  ]) {
    const stepper = createOrbitStepper(system(star, planet, ...pair), sphere)
    const ship = state(10200, 50),
      out = result()
    stepper.advance(ship, 'sun', idle, 0, 1, true, out)
    expect(out).toEqual({ frameId: 'a', seconds: 0, reason: 'approach', rails: false })
    stepper.advance(ship, out.frameId, idle, 0, 10, false, out)
    expect(out.frameId).toBe('planet')
    expect(out.seconds).toBeGreaterThan(5)
    stepper.advance(ship, out.frameId, idle, out.seconds, 0.01, false, out)
    expect(out.reason).toBe('normal')
    expect(out.seconds).toBe(0.01)
  }
})

it('detects brief grazing atmosphere and surface contacts without repeating the entry', () => {
  const air = {
    ...star,
    atmosphere: { top: 2, density: 1, scaleHeight: 1, pressure: 1, composition: 'gas' },
  }
  const stepper = createOrbitStepper(system(air), sphere)
  const ship = state(-100, 1000, 12 - 1e-6),
    out = result()
  stepper.advance(ship, 'sun', idle, 0, 100, true, out)
  expect(out.reason).toBe('atmosphere')
  expect(out.rails).toBe(true)
  expect(out.seconds).toBeCloseTo((100 - Math.sqrt(144 - ship.position.y ** 2)) / 1000, 11)
  stepper.advance(ship, 'sun', idle, out.seconds, 0.01, false, out)
  expect(out.reason).toBe('atmosphere')
  expect(out.seconds).toBeGreaterThan(0.000009)
  const bare = createOrbitStepper(system(star), sphere)
  bare.advance(state(10), 'sun', idle, 0, 10, true, out)
  expect(out).toEqual({ reason: 'surface', frameId: 'sun', rails: false, seconds: 0 })
  bare.advance(state(-100, 1000, 10), 'sun', idle, 0, 10, false, out)
  expect(out.reason).toBe('surface')
  expect(out.seconds).toBeCloseTo(0.1, 7)
  bare.advance(state(-100, 1000, 10.0001), 'sun', idle, 0, 1, false, out)
  expect(out.reason).toBe('normal')
})

it('uses a rotating body-fixed height at contact and prioritizes terrain above a buried SOI', () => {
  const stub = { ...planet, mass: 1e-10, spinRate: Math.PI / 2 }
  const stepper = createOrbitStepper(system(star, stub), {
    height: (body, d) => (body.id === 'planet' ? 2 * d.y : 0),
  })
  const ship = state(9978, 10),
    out = result()
  stepper.advance(ship, 'sun', idle, 0, 10, false, out)
  expect(out).toMatchObject({ frameId: 'sun', reason: 'approach' })
  const t = out.seconds
  stepper.advance(ship, 'sun', idle, t, 10, false, out)
  expect(out).toMatchObject({ frameId: 'sun', reason: 'surface' })
  expect(t + out.seconds).toBeCloseTo(1, 8)
  expect(ship.position.x).toBeCloseTo(9988, 8)
})

it('stops at Phobos in the Mars frame even though the SOI is underground', () => {
  const stepper = createOrbitStepper(sol, sphere)
  const phobos = createEphemeris(sol).sources.find((s) => s.body.id === 'phobos')!
  expect(phobos.soi).toBeLessThan(phobos.body.radius)
  const ship = structuredClone({ position: phobos.frame.position, velocity: phobos.frame.velocity })
  ship.position.z += phobos.body.radius + 1000
  ship.velocity.z -= 10000
  const out = result()
  stepper.advance(ship, 'mars', idle, 0, 10, false, out)
  expect(out).toMatchObject({ frameId: 'mars', reason: 'surface' })
  expect(out.seconds).toBeCloseTo(0.1, 5)
  expect(distance(ship.position, stepper.frame('phobos').position)).toBeCloseTo(
    phobos.body.radius,
    6,
  )
})

it('adapts a numerical near-parabolic passage with rails disabled', () => {
  const stepper = createOrbitStepper(single, sphere)
  const orbit = { ...circle, periapsis: 7e6, eccentricity: 1, inclination: 0.82 }
  const ship = state(0),
    expected = state(0),
    out = result()
  propagate(orbit, mu, -800, ship)
  stepper.advance(ship, 'sun', idle, -800, 1600, false, out)
  propagate(orbit, mu, 800, expected)
  const position = distance(ship.position, expected.position)
  const velocity = distance(ship.velocity, expected.velocity)
  console.info({ position, velocity, ...stepper.stats() })
  expect(stepper.stats().retries).toBeGreaterThan(0)
  expect(position).toBeLessThan(0.01)
  expect(velocity).toBeLessThan(1e-5)
})

it('refuses atmospheric warp once and advances numerically on the same side at 1×', () => {
  const air = {
    ...star,
    atmosphere: { top: 2, pressure: 1, density: 1, scaleHeight: 1, composition: 'gas' },
  }
  const stepper = createOrbitStepper(system(air, planet), sphere)
  const ship = state(11, 1),
    out = result()
  stepper.advance(ship, 'sun', idle, 0, 1e5 / 60, true, out)
  expect(out).toEqual({ frameId: 'sun', seconds: 0, rails: false, reason: 'atmosphere' })
  stepper.advance(ship, 'sun', idle, 0, 1 / 60, false, out)
  expect(out).toEqual({ frameId: 'sun', seconds: 1 / 60, rails: false, reason: 'normal' })
  expect(stepper.stats().evaluations).toBeGreaterThan(0)
})

it('detects rotating relief during a whole spin at nearly constant radius', () => {
  const stepper = createOrbitStepper(system({ ...star, spinRate: 2 * Math.PI }), {
    height: (_, d) => -2 * d.y,
  })
  const out = result()
  stepper.advance(state(11), 'sun', idle, 0, 1, true, out)
  expect(out.reason).toBe('surface')
  expect(out.seconds).toBeCloseTo(1 / 12, 12)
})

it('matches the log impulse and position of a depleting constant-thrust engine', () => {
  const stepper = createOrbitStepper(system(star), sphere)
  const ship = state(1000),
    out = result()
  const profile = {
    active: true,
    cutoffSeconds: 1,
    accelerationAt(t: number, a: Vec3) {
      a.x = t < 1 ? 50 / (2 - t) : 0
      a.y = a.z = 0
    },
  }
  stepper.advance(ship, 'sun', profile, 0, 3, false, out)
  expect(ship.velocity.x).toBeCloseTo(50 * Math.LN2, 7)
  expect(ship.position.x).toBeCloseTo(1000 + 50 * (1 + Math.LN2), 7)
})

it('orders simultaneous candidates by time before SOI size', () => {
  // A smaller sphere is tested first but its warning lies 25 m farther along.
  const later = {
    ...planet,
    id: 'later',
    mass: (580 / 9500) ** 2.5,
    orbit: { ...circle, periapsis: 9500 },
  }
  const stepper = createOrbitStepper(system(star, later, planet), sphere)
  const ship = state(8000, 1000),
    out = result()
  stepper.advance(ship, 'sun', idle, 0, 100, true, out)
  expect(out.reason).toBe('approach')
  expect(out.seconds).toBeCloseTo(0.75, 10)
  expect(stepper.stats().encounter).toBe('planet')
})

// Match the root's compensated clock, including the resample after a switch.
function flight(ship: State, id: string, time: number) {
  const sim = createOrbitStepper(sol, sphere)
  const preview = createOrbitStepper(sol, sphere)
  const out = result()
  let rounding = 0
  function tick(seconds: number, rails: boolean) {
    const initial = structuredClone(ship)
    sim.advance(ship, id, idle, time, seconds, rails, out)
    const corrected = out.seconds - rounding
    const end = time + corrected
    rounding = end - time - corrected
    const slip = end - (time + out.seconds)
    sim.sample(end)
    if (end - time > 8) {
      // I107 replays long arcs in the starting frame with the integrator
      // used up to the boundary, even when the next tick is at 1×.
      const part = result()
      const saved = structuredClone(sim.sources)
      const final = state(0)
      switchFrame(ship, sim.frame(out.frameId), sim.frame(id), final)
      for (const alpha of [0.000001, 0.75, 0.999999]) {
        const partial = structuredClone(initial)
        const dt = alpha * (end - time)
        sim.presentation.sample(time + dt)
        preview.advance(partial, id, idle, time, dt, out.rails, part)
        expect(part).toEqual({ seconds: dt, frameId: id, reason: 'normal', rails: out.rails })
        if (alpha === 0.75) continue
        const endpoint = alpha < 0.5 ? initial : final
        const speed = distance(endpoint.velocity, vec())
        const remaining = Math.min(dt, end - time - dt)
        expect(distance(partial.position, endpoint.position)).toBeLessThan(
          1.01 * speed * remaining + 0.01,
        )
      }
      expect(sim.sources).toEqual(saved)
    }
    time = end
    id = out.frameId
    return slip
  }
  return { sim, tick, out, now: () => time }
}

it.each([
  // The original failure froze on tick 1512 and repeated for the next 600.
  [800000000, 0.2734375, -15000, 2111],
  // Compensated resampling straddles the warning in this shallower pass.
  [800232183, 0.00125, -750, 200],
  [0, 0.2734375, -15000, 1500],
  [-800000000, 0.5, -15000, 1400],
])('advances through a grazing warning exactly once at epoch %d', (time, depth, y, count) => {
  const tree = createEphemeris(sol)
  tree.sample(time)
  const moon = tree.sources.find((s) => s.body.id === 'moon')!
  const ship = structuredClone({ position: moon.frame.position, velocity: moon.frame.velocity })
  ship.position.x += 1.25 * moon.soi - depth
  ship.position.y += y
  ship.velocity.y += 500
  const { tick, out, now, sim } = flight(ship, 'earth', time)
  const dt = 1 / 60
  let warnings = 0
  for (let i = 0; i < count; i++) {
    const before = now()
    tick(dt, false)
    if (now() <= before || out.frameId !== 'earth' || out.rails)
      throw new Error(`Invalid grazing tick ${i + 1} at ${before}`)
    if (out.reason === 'approach') {
      warnings++
      const centre = sim.frame('moon')
      expect(distance(ship.position, centre.position)).toBeCloseTo(1.25 * moon.soi, 3)
      const { x, y, z } = centre.position
      const v = centre.velocity
      const u = ship.velocity
      expect(
        (ship.position.x - x) * (u.x - v.x) +
          (ship.position.y - y) * (u.y - v.y) +
          (ship.position.z - z) * (u.z - v.z),
      ).toBeLessThan(0)
    } else if (out.reason !== 'normal' || out.seconds !== dt) throw new Error('Short coast')
  }
  expect(warnings).toBe(1)
  expect(now() - time).toBeGreaterThan((count - 1) * dt)
})

it.each([false, true])(
  'distinguishes a tangent from a complete shallow warning pass with rails=%s',
  (rails) => {
    const sim = createOrbitStepper(
      system(star, { ...planet, mu: 1e-30 }, { ...moon, mu: 1e-30 }),
      sphere,
    )
    const out = result()
    // The synthetic moon has a 50 m SOI. The entire transit fits in one request.
    for (const height of [62.5, 62.5001, 62.4999]) {
      const ship = state(400, 1000, height)
      sim.advance(ship, 'planet', idle, 0, 0.2, rails, out)
      if (height >= 62.5) expect(out).toMatchObject({ reason: 'normal', seconds: 0.2 })
      else {
        expect(out.reason).toBe('approach')
        expect(out.seconds).toBeCloseTo((100 - Math.sqrt(62.5 ** 2 - height ** 2)) / 1000, 8)
        sim.advance(ship, 'planet', idle, out.seconds, 0.1, false, out)
        expect(out).toMatchObject({ reason: 'normal', seconds: 0.1 })
      }
    }
  },
)

it('rearms after a clear departure on the same trajectory', () => {
  const sim = createOrbitStepper(system(star, planet, moon), sphere)
  const ship = state(400, 1000, 60)
  const out = result()
  const reverse: Propulsion = {
    active: true,
    accelerationAt(_, a) {
      a.x = -10000
      a.y = a.z = 0
    },
  }
  // The two entries are 17.5 m either side of the moon along this chord.
  sim.advance(ship, 'planet', idle, 0, 0.2, false, out)
  expect(out.reason).toBe('approach')
  expect(out.seconds).toBeCloseTo(0.0825, 9)
  sim.advance(ship, 'planet', idle, out.seconds, 0.2 - out.seconds, false, out)
  expect(out.reason).toBe('normal')
  sim.advance(ship, 'planet', reverse, 0.2, 0.2, false, out)
  expect(out.reason).toBe('thrust')
  sim.advance(ship, 'planet', idle, 0.4, 0.2, false, out)
  expect(out.reason).toBe('approach')
  expect(out.seconds).toBeCloseTo(0.0825, 9)
})

it.each([3000, -3000])(
  'uses all-body forces at 1.1 lunar SOI with radial speed %d m/s',
  (speed) => {
    const moon = createEphemeris(sol).sources.find((s) => s.body.id === 'moon')!
    const ship = structuredClone({ position: moon.frame.position, velocity: moon.frame.velocity })
    ship.position.x += 1.1 * moon.soi
    ship.velocity.x += speed
    const reference = structuredClone(ship)
    const numeric = createOrbitStepper(sol, sphere)
    const { sim, tick, out } = flight(ship, 'earth', 0)
    const dt = 100000 * (1 / 60)
    tick(dt, true)
    expect(out).toEqual({ seconds: dt, frameId: 'earth', reason: 'normal', rails: false })
    expect(sim.stats().evaluations).toBeGreaterThan(0)
    numeric.advance(reference, 'earth', idle, 0, dt, false, result())
    expect(ship).toEqual(reference)
  },
)

it.each([
  ['moon', false, 0],
  ['earth', false, 0],
  ['moon', true, 0],
  ['earth', true, 22],
] as const)('stays outside %s after a Kahan-rounded exit with rails=%s', (id, rails, index) => {
  const epoch = 800000000 + index * 101000
  const tree = createEphemeris(sol)
  tree.sample(epoch)
  const child = tree.sources.find((s) => s.body.id === id)!
  const parent = child.body.parentId!
  const { x, y, z } = child.frame.velocity
  const speed = Math.hypot(x, y, z)
  const along = (m: number) => vec((m * x) / speed, (m * y) / speed, (m * z) / speed)
  const dt = 1 / 60
  // Outbound parallel to the child's motion. Three fixed ticks leave a
  // negative rounding carry, pushing the accepted epoch forward by one ulp.
  const exit = (rails ? 10 : 0.002) + index * 0.00012231
  const ship = { position: along(child.soi - 3000 * (3 * dt + exit)), velocity: along(3000) }
  const { sim, tick, out, now } = flight(ship, id, epoch)
  for (let i = 0; i < 3; i++) tick(dt, false)
  expect(tick(rails ? 100000 * dt : dt, rails)).toBe(2 ** -23)
  expect(out).toMatchObject({ frameId: parent, reason: 'approach', rails })
  const apparentDepth = child.soi - distance(ship.position, sim.frame(id).position)
  expect(apparentDepth).toBeGreaterThan(0.0001)
  expect(apparentDepth).toBeLessThan(0.004)
  // Both forecast paths must retain the parent at the compensated epoch.
  const { dynamics, beginPrediction } = createForecast(sol, sphere)
  const args = [ship, parent, now(), id, []] as const
  const batch = dynamics.predict(...args)
  expect(batch.points[1]!.frameId).toBe(parent)
  for (const budget of [1, 16]) {
    const job = beginPrediction(...args)
    let path = job.step(budget)
    for (let i = 0; !path && i < 20000; i++) path = job.step(budget)
    expect(path).toStrictEqual(batch)
  }
  dynamics.dispose()
  tick(dt, false)
  expect(out).toEqual({ frameId: parent, reason: 'normal', seconds: dt, rails: false })
  tick(1000 * dt, true)
  expect(out).toEqual({ frameId: parent, reason: 'normal', seconds: 1000 * dt, rails: false })
})

it('preserves an inbound millimetre of travel before changing into the Earth frame', () => {
  const tree = createEphemeris(sol)
  const time = 800000000
  tree.sample(time)
  const earth = tree.sources.find((s) => s.body.id === 'earth')!
  const ship = structuredClone({ position: earth.frame.position, velocity: earth.frame.velocity })
  ship.position.x += earth.soi + 0.001
  ship.velocity.x -= 3000
  const { tick, out } = flight(ship, 'sun', time)
  const dt = 1 / 60
  tick(dt, false)
  expect(out).toMatchObject({ reason: 'approach', frameId: 'earth' })
  expect(out.seconds).toBeGreaterThan(0)
  expect(out.seconds).toBeLessThan(1e-6)
  tick(dt, false)
  expect(out).toEqual({ frameId: 'earth', reason: 'normal', seconds: dt, rails: false })
})

it('warns only inbound and crosses both lunar SOI boundaries in one continuous flyby', () => {
  const tree = createEphemeris(sol)
  const time = 800000000
  tree.sample(time)
  const moon = tree.sources.find((s) => s.body.id === 'moon')!
  const ship = structuredClone({ position: moon.frame.position, velocity: moon.frame.velocity })
  ship.position.x -= 1.3 * moon.soi
  ship.position.y += 0.75 * moon.soi
  ship.velocity.x += 10000
  const { tick, out } = flight(ship, 'earth', time)
  const events = []
  // Re-enable warp after each drop. Uninterrupted requests must echo the
  // exact duration even on the two numerical portions of the flyby.
  const dt = 100000 * (1 / 60)
  for (let i = 0; i < 16; i++) {
    tick(dt, true)
    expect(out.seconds).toBeGreaterThan(0)
    if (out.reason === 'normal') expect(out.seconds).toBe(dt)
    else events.push([out.reason, out.frameId, out.rails])
  }
  expect(events).toEqual([
    ['approach', 'earth', true],
    ['approach', 'moon', false],
    ['approach', 'earth', true],
  ])
  expect(out.rails).toBe(true)
})
