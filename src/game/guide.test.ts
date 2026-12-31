import { expect, it } from 'vitest'
import { plot } from '../autopilot/departureCourse'
import type { Flight, GravitySource, Progression, Situation, Trajectory } from '../core/contracts'
import { telemetry } from '../flight/telemetry'
import { describe, propagate } from '../physics'
import { createEphemeris } from '../physics/ephemeris'
import { solarSystem } from '../universe'
import {
  complete,
  considerDetour,
  flightWarning,
  fuelWarning,
  returnHint,
  stationHint,
  type GuideSession,
} from './guide'
import { createProgression } from './index'

const sol = solarSystem()
const vec = (x = 0, y = 0, z = 0) => ({ x, y, z })
function source(id: string, soi: number, parent: GravitySource | null, x: number): GravitySource {
  const body = sol.bodies.find((b) => b.id === id)!
  const frame = { id, parent: parent?.frame ?? null, position: vec(x), velocity: vec() }
  return { body, frame, soi }
}
const earth = source('earth', 925e6, null, 0)
const moon = source('moon', 66e6, earth, 384e6)

function circular(primary = earth, altitude = 400_000) {
  const { id, radius, mu } = primary.body
  const r = radius + altitude
  const speed = Math.sqrt(mu / r)
  return {
    time: 100,
    warp: 1,
    paused: false,
    rails: false,
    ship: {
      position: vec(r),
      velocity: vec(0, 0, -speed),
      attitude: { ...vec(), w: 1 },
      angularVelocity: vec(),
      hold: 'manual',
      frameId: id,
      landed: false,
      dryMass: 6000,
      fuel: 18000,
      heat: 0,
      integrity: 1,
      deltaV: 6100,
    },
    controls: { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 },
    primary,
    target: primary,
    sources: [earth, moon],
    orbit: {
      periapsis: r,
      apoapsis: r,
      energy: -mu / (2 * r),
      period: (2 * Math.PI * r) / speed,
      eccentricity: 0,
    },
    altitude,
    density: 0,
    trajectory: null,
    nodes: [],
  } satisfies Flight
}

it('distinguishes ridge risk from actual contact in a lunar valley', () => {
  const p = departure()
  for (const altitude of [500, 1500, -250]) {
    const f = { ...circular(moon, altitude), clearance: 180, reliefBound: 14000 }
    expect(hint(p, f)).toContain('Terrain risk')
    expect(hint(p, { ...f, clearance: 0 })).toContain('At surface')
  }
})

it('warns of impact below every possible valley floor', () => {
  const f = circular(moon, 500)
  f.orbit.periapsis = moon.body.radius - 15_000
  expect(hint(departure(), { ...f, clearance: 100, reliefBound: 14_000 })).toContain('Impact risk')
})

it('qualifies coast risks during powered flight while preserving immediate warnings', () => {
  const f = { ...circular(moon, 500), clearance: 180, reliefBound: 14_000 }
  expect(flightWarning(f, 'powered')).toBe('Terrain risk without thrust')
  f.orbit.periapsis = moon.body.radius - 15_000
  expect(flightWarning(f, 'powered')).toBe('Impact risk without thrust')
  expect(flightWarning(f, 'unpowered')).toBe('Impact risk · Thrust off')
  expect(flightWarning(f)).toBe('Impact risk · Check periapsis')
  expect(flightWarning({ ...f, clearance: 0 }, 'powered')).toContain('At surface')
  expect(flightWarning({ ...f, density: 1 }, 'powered')).toContain('In atmosphere')
  expect(flightWarning({ ...f, ship: { ...f.ship, landed: true } }, 'powered')).toBeUndefined()
})

it('reads terrain only near the surface and clears the reading when the ship climbs', () => {
  const f = circular(moon, 500)
  const tree = createEphemeris(sol)
  tree.sample(f.time)
  let samples = 0
  const nav = { ...f, target: moon.body.id }
  const { read } = telemetry(tree, nav, f.ship, {
    reliefBound: () => 14000,
    height(_, direction) {
      samples++
      expect(Math.hypot(direction.x, direction.y, direction.z)).toBeCloseTo(1, 10)
      return -100
    },
  })
  const near = read(f.ship, f.time)
  expect(near.altitude).toBeCloseTo(500)
  expect(near.clearance).toBeCloseTo(600)
  expect(hint(departure(), near)).toContain('Terrain risk')
  expect(read(circular(moon).ship, f.time).clearance).toBeUndefined()
  expect(samples).toBe(1)
})

it('drops the periapsis warning once a bound path is on its way out for good', () => {
  const f = circular(moon, 60_000)
  const { mu, radius } = moon.body
  const r = radius + 60_000
  const up = (apoapsis: number) => ({
    ...f,
    ship: { ...f.ship, velocity: vec(100) },
    orbit: { ...f.orbit, periapsis: 0, apoapsis, energy: -mu / apoapsis },
  })
  expect(flightWarning(up(moon.soi * 1.1))).toBeUndefined()
  expect(flightWarning(up(moon.soi * 0.9))).toContain('Impact risk')
  const inbound = up(moon.soi * 1.1)
  inbound.ship.velocity = vec(-100)
  expect(inbound.ship.position.x).toBe(r)
  expect(flightWarning(inbound)).toContain('Impact risk')
})

function predict(f: Flight, end = f.primary, distance?: number): Trajectory {
  const { time, ship } = f
  const point = { position: ship.position, velocity: ship.velocity }
  return {
    points: [
      { ...point, time, frameId: ship.frameId },
      { ...point, time: time + 1000, frameId: end.body.id },
    ],
    closest: distance === undefined ? null : { time: time + 900, distance },
  }
}

function passage(primary: GravitySource, outbound = false) {
  const f = circular(primary)
  const r = f.ship.position.x
  const q = r - 100_000
  const energy = 1e6
  const v = (Math.sqrt(2 * (energy + primary.body.mu / q)) * q) / r
  const radial = Math.sqrt(2 * (energy + primary.body.mu / r) - v * v)
  f.ship.velocity = vec(outbound ? radial : -radial, 0, -v)
  const eccentricity = 1 + (2 * energy * q) / primary.body.mu
  return { ...f, orbit: { periapsis: q, apoapsis: null, period: null, energy, eccentricity } }
}

function hint(p: Progression, f: Flight) {
  p.advance(f, 0)
  expect(p.journal.objective.length).toBeLessThanOrEqual(42)
  return p.journal.objective
}

function scan(p: Progression, f: Flight) {
  expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
  p.advance(f, 4)
}

function departure() {
  const p = createProgression('sol', 5)
  const f = circular()
  scan(p, f)
  expect(p.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(p.journal.objective).toBe('Target the Moon')
  return p
}

function arrival(primary: GravitySource, fuel: number) {
  const f = circular(primary)
  f.ship.fuel = fuel
  const tree = createEphemeris(sol)
  tree.sample(f.time)
  return telemetry(tree, { ...f, target: primary.body.id }, f.ship).read(f.ship, f.time)
}

it('checks actual thrust, fuel and intent before warning of a departing orbit', () => {
  const flight = arrival(earth, 6000)
  const { ship, primary } = flight
  const orbit = { ...flight.orbit }
  const { mu } = primary.body
  const edge = Math.sqrt(2 * mu * (1 / ship.position.x - 1 / (primary.soi + ship.position.x)))
  const fast = { ...ship, velocity: vec(0, 0, 70 - edge) }
  describe(fast, mu, orbit)
  const s: GuideSession = {
    journal: createProgression('sol', 1).journal,
    panel: 'flight',
    scanProgress: 0,
    flight: { ...flight, ship: fast, orbit },
  }
  const burn = (change: Partial<Flight>) =>
    fuelWarning({ ...s, flight: { ...s.flight, ...change } }, 1)
  expect(burn({})).toBe('Leaving Earth · Cut engine')
  expect(burn({ target: null })).toBe('Leaving Earth · Cut engine')
  // A path to a moon comes close to an escape. Wait until it is well past.
  expect(burn({ target: moon })).toBeUndefined()
  const past = { ...ship, velocity: vec(0, 0, 20 - edge) }
  const wide = { ...flight.orbit }
  describe(past, mu, wide)
  expect(burn({ target: moon, ship: past, orbit: wide })).toBe('Leaving Earth · Cut engine')
  const jupiter = source('jupiter', 48e9, null, 0)
  expect(burn({ target: jupiter, ship: past, orbit: wide })).toBeUndefined()
  // Losing the tow doesn't end a warned burn. Turning back does.
  const lost = { ...flight, ship: fast, orbit: { ...orbit, apoapsis: null } }
  const away = (change: Partial<Flight>, warned = true) =>
    fuelWarning({ ...s, flight: { ...lost, ...change } }, 1, warned)
  expect(away({}, false)).toBeUndefined()
  expect(away({})).toBe('Leaving Earth · Cut engine')
  expect(away({ target: moon })).toBe('Leaving Earth · Cut engine')
  expect(away({ target: jupiter })).toBeUndefined()
  expect(away({ ship: { ...fast, attitude: { ...vec(0, 1), w: 0 } } })).toBeUndefined()
  const sandbox = createProgression('sandbox', 1).journal
  expect(fuelWarning({ ...s, journal: sandbox }, 1)).toBeUndefined()
  expect(burn({ ship: { ...fast, attitude: { ...vec(0, 1), w: 0 } } })).toBeUndefined()
  expect(burn({ ship: { ...fast, fuel: 4 } })).toContain('Low fuel')
  expect(burn({ orbit: { ...orbit, periapsis: primary.body.radius } })).toBeUndefined()
  expect(burn({ nodes: [{ time: 200, prograde: 100, normal: 0, radial: 0 }] })).toBeUndefined()
  expect(fuelWarning(s, 0.1)).toBeUndefined()
  const planner = { guidance: { phase: 'burning' } } as NonNullable<GuideSession['planner']>
  expect(fuelWarning({ ...s, planner }, 1)).toBeUndefined()
  const autopilot = { engaged: true, phase: 'burning' } as NonNullable<GuideSession['autopilot']>
  expect(fuelWarning({ ...s, autopilot }, 1)).toBeUndefined()
})

it('offers a lunar fuel stop after sampling and preserves the durable return marker', () => {
  const p = departure()
  const flight = arrival(moon, 3907)
  const session = { journal: p.journal, panel: 'flight' as const, scanProgress: 0, flight }
  hint(p, flight)
  expect(stationHint(session)).toBeUndefined()
  scan(p, flight)
  expect(stationHint(session)).toBeUndefined()
  expect(p.act({ type: 'collect' }, flight).accepted).toBe(true)
  expect(stationHint(session)).toBe('Fuel for Earth · Flights → Space stations')
  expect(p.journal.objective).toBe('Target Earth')
  expect(stationHint({ ...session, flight: arrival(moon, 17995) })).toBeUndefined()
  const home = arrival(earth, 32)
  expect(hint(p, home)).toBe(complete)
  const restored = createProgression('sol', 5, p.journal)
  const loaded = { ...session, journal: restored.journal, flight: home }
  expect(stationHint(loaded)).toBe('Low fuel · Flights → Space stations')
  for (const fuel of [1100, 1137.95, 1140.93]) {
    expect(stationHint({ ...loaded, flight: arrival(earth, fuel) })).toContain('Space stations')
  }
  expect(stationHint({ ...loaded, flight: arrival(earth, 1800) })).toBeUndefined()
  expect(stationHint({ ...loaded, flight })).toBeUndefined()
  expect(restored.journal.objective).toBe(complete)
})

it('names the way home while the ship is still parked at the Moon', () => {
  const p = departure()
  const near = arrival(moon, 17_950)
  scan(p, near)
  expect(p.act({ type: 'collect' }, near).accepted).toBe(true)
  const parked = { ...near, target: near.sources.find((s) => s.body.id === 'earth')! }
  const at = (fuel: number, change: Partial<Flight> = {}) =>
    hint(p, { ...parked, ...change, ship: { ...parked.ship, fuel } })
  expect(at(17_950)).toBe('Autopilot → Fly to… → Earth')
  expect(at(9000)).toBe('Autopilot → Fly to… → Earth')
  expect(at(8999)).toBe('Check fuel · Flights → Space stations')
  expect(at(0)).toBe('Check fuel · Flights → Space stations')
  // A ship that has really left coasts home. Keep the range in view.
  const { ship, orbit } = passage(moon, true)
  const leaving = { ...parked, ship: { ...ship, fuel: 12_000 }, orbit }
  expect(hint(p, leaving)).toBe('Track Earth range for return')
})

it('rounds out an orbit that Fly to refuses before naming the transfer', () => {
  const p = departure()
  const near = arrival(moon, 17_950)
  scan(p, near)
  expect(p.act({ type: 'collect' }, near).accepted).toBe(true)
  // The first is the reviewer's saved lunar orbit. Ask Fly to as well.
  const from = (
    crew: Progression,
    primary: GravitySource,
    to: string,
    low: number,
    high: number,
  ) => {
    const { mu, radius } = primary.body
    const position = vec(radius + low)
    const speed = Math.sqrt((2 * mu * (radius + high)) / (position.x * (2 * radius + low + high)))
    const ship = { ...near.ship, frameId: primary.body.id, position, velocity: vec(0, 0, -speed) }
    const flight = circular(primary, low)
    const { orbit } = flight
    describe(ship, mu, orbit)
    const target = near.sources.find((s) => s.body.id === to)!
    const tree = { sources: near.sources }
    const course = plot(
      { ship, tree, terrain: null, time: 100, level: 0 } as unknown as Situation,
      to,
    )
    return [hint(crew, { ...flight, ship, target }), typeof course === 'string' ? course : 'quoted']
  }
  for (const [low, high] of [
    [104e3, 37_782e3],
    [104e3, 50_000e3],
    [60_000e3, 60_000e3],
  ] as const)
    expect(from(p, moon, 'earth', low, high)).toEqual([
      'Autopilot → Change altitude, then Earth',
      'Circularize first',
    ])
  expect(from(p, moon, 'earth', 104e3, 1000e3)).toEqual(['Autopilot → Fly to… → Earth', 'quoted'])
  const outbound = departure()
  expect(from(outbound, earth, 'moon', 200e3, 200_000e3)).toEqual([
    'Autopilot → Change altitude, then Moon',
    'Circularize first',
  ])
  expect(from(outbound, earth, 'moon', 400e3, 5000e3)[0]).toBe('Autopilot → Fly to… → Moon')
})

it('keeps the Mars fuel stop ahead of an Earth quote until the ship is serviced', () => {
  const p = departure()
  const mars = source('mars', 577e6, null, 0)
  const arrived = arrival(mars, 1138.36)
  expect(hint(p, arrived)).toContain('Flights → Space stations')
  const flight = { ...arrived, target: arrived.sources.find((s) => s.body.id === 'earth')! }
  expect(hint(p, flight)).toContain('Flights → Space stations')
  const session = { journal: p.journal, panel: 'flight' as const, scanProgress: 0, flight }
  expect(stationHint(session)).toBe('Low fuel · Flights → Space stations')
  expect(hint(p, { ...flight, ship: { ...flight.ship, fuel: 0 } })).toContain('Space stations')
  const serviced = arrival(mars, 17_953)
  expect(stationHint({ ...session, flight: serviced })).toBeUndefined()
  expect(hint(p, serviced)).toBe('Target Earth')
  expect(hint(p, { ...serviced, target: earth })).toBe('Check Autopilot → Fly to… → Earth')
})

it('guides an early Venus arrival through a low pass, survey, purchase and paid way back', () => {
  const p = createProgression('sol', 5)
  const venus = source('venus', 616e6, null, 0)
  const f = arrival(venus, 1139.31)
  expect(hint(p, { ...f, target: earth })).toBe('Target Venus → Scan')
  const high = circular(venus, 20_199_000)
  high.ship.fuel = f.ship.fuel
  high.orbit.periapsis = venus.body.radius + 386_000
  expect(hint(p, high)).toBe('Scan near periapsis')
  expect(hint(p, f)).toBe('Scan for jump drive data')
  expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
  expect(hint(p, f)).toBe('Keep the scan target in range')
  const unsafe = { ...f, orbit: { ...f.orbit, periapsis: venus.body.radius - 1 } }
  expect(hint(p, unsafe)).toContain('Impact risk')
  p.advance(f, 4)
  expect(hint(p, high)).toBe('Collect dust near periapsis')
  expect(hint(p, f)).toBe('Collect dust for the jump drive')
  expect(p.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(hint(p, f)).toBe('Flights → Upgrades → Jump drive 1')
  expect(p.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
  const resumed = createProgression('sol', 5, p.journal)
  expect(hint(resumed, { ...f, target: earth })).toMatch(/Galaxy.*another star.*Sol/)
  expect(hint(resumed, { ...f, warp: 10 })).toContain('Coast at 1×')
  expect(hint(resumed, unsafe)).toContain('Impact risk')
  expect(hint(resumed, circular())).toBe('Scan Earth')
})

it('only offers each drive level once both fares and the whole upgrade chain can be paid', () => {
  const p = departure()
  const venus = arrival(source('venus', 616e6, null, 0), 500)
  expect(hint(p, venus)).toBe('Scan for jump drive data')
  scan(p, venus)
  expect(hint(p, venus)).toContain('Collect dust')
  expect(p.act({ type: 'collect' }, venus).accepted).toBe(true)
  for (const level of [1, 2]) {
    expect(hint(p, venus)).toBe('Flights → Upgrades → Jump drive ' + level)
    expect(p.act({ type: 'upgrade', item: 'jump' }, venus).accepted).toBe(true)
  }
  expect(hint(p, venus)).toContain('another star')
  expect(hint(p, { ...venus, ship: { ...venus.ship, fuel: 499.99 } })).toContain('No station')
})

it('does not promise two jumps on one fare or assume another survey can pay twice', () => {
  const p = createProgression('sol', 5)
  const f = arrival(source('venus', 616e6, null, 0), 1000)
  scan(p, f)
  expect(p.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(p.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
  expect(hint(p, f)).toContain('another star')
  expect(hint(p, { ...f, ship: { ...f.ship, fuel: 999.99 } })).toContain('No station')
  const cooling = createProgression('sol', 5, { ...p.journal, cooldown: 1 })
  expect(hint(cooling, f)).toContain('Drive cooling')
  cooling.advance(f, 1)
  expect(hint(cooling, f)).toContain('another star')
})

it('keeps solar coasts, other moons and the two Jupiter departures distinct', () => {
  const p = createProgression('sol', 5)
  const sun = source('sun', Infinity, null, 0)
  const mars = source('mars', 577e6, sun, 0)
  const coast = { ...circular(sun, 150e9), target: mars }
  expect(hint(p, coast)).toMatch(/Review course/)
  expect(hint(p, { ...coast, controls: { ...coast.controls, throttle: 1 } })).toContain('Prograde')
  expect(hint(p, { ...coast, controls: { ...coast.controls, strafe: 1 } })).toContain('translation')
  expect(hint(p, { ...coast, ship: { ...coast.ship, fuel: 0 } })).toContain('Check fuel')
  expect(hint(p, { ...passage(mars), target: mars })).toMatch(/Review course/)
  const jupiter = source('jupiter', 48e9, sun, 0)
  const io = source('io', 7800e3, jupiter, 0)
  expect(hint(p, { ...circular(io), target: earth })).toBe('Return to the parent planet')
  const low = { ...circular(jupiter, 176_176_000), target: earth }
  const high = { ...circular(jupiter, 6_000_000_000), target: earth }
  expect(hint(p, low)).toMatch(/Stormwatch/)
  expect(hint(p, high)).toBe('Check Autopilot → Fly to… → Callisto')
  const saturn = source('saturn', 54e9, sun, 0)
  expect(hint(p, { ...circular(saturn, 290e6), target: earth })).toMatch(/Check a stop at Jupiter/)
  const funded = departure()
  expect(hint(funded, low)).toBe('Flights → Upgrades → Jump drive 1')
  expect(funded.act({ type: 'upgrade', item: 'jump' }, low).accepted).toBe(true)
  for (const flight of [low, high]) expect(hint(funded, flight)).toMatch(/Galaxy.*star.*Sol/)
  expect(hint(createProgression('sandbox', 5), low)).toContain('Sandbox')
})

it.each(['callisto', 'ganymede'])('respects a selected %s survey and a paid Earth return', (id) => {
  const p = departure()
  const lunar = circular(moon)
  scan(p, lunar)
  expect(p.act({ type: 'collect' }, lunar).accepted).toBe(true)
  expect(hint(p, circular())).toBe(complete)
  const flight = arrival(source(id, 25e6, null, 0), 1138)
  expect(p.act({ type: 'upgrade', item: 'jump' }, flight).accepted).toBe(true)
  const s = { journal: p.journal, flight, panel: 'flight' as const, scanProgress: 0 }
  expect(considerDetour(flight)).toBe(true)
  expect(returnHint(s)).toBe('Scan ' + flight.primary.body.name)
  expect(returnHint({ ...s, flight: { ...flight, target: null } })).toContain('another star')
  expect(returnHint({ ...s, flight: { ...flight, target: moon } })).toBeUndefined()
  scan(p, flight)
  expect(returnHint(s)).toBe('Collect orbital dust')
  expect(p.act({ type: 'collect' }, flight).accepted).toBe(true)
  expect(returnHint(s)).toContain('another star')
  expect(p.journal.objective).toBe(complete)
  const inbound = { ...flight, orbit: { ...flight.orbit, apoapsis: null } }
  expect(considerDetour(inbound)).toBe(false)
  expect(returnHint({ ...s, flight: inbound })).toBeUndefined()
})

it('keeps hazards, missions, controls and active plans ahead of a fuel stop', () => {
  const journal = departure().journal
  const flight = arrival(earth, 0)
  const session = { journal, flight, panel: 'flight' as const, scanProgress: 0 }
  const { orbit, primary, controls, ship } = flight
  expect(stationHint(session)).toContain('Flights → Space stations')
  expect(stationHint({} as GuideSession)).toBeUndefined()
  expect(stationHint({ ...session, assignment: 'Dock at Meridian' })).toBeUndefined()
  expect(stationHint({ ...session, scanProgress: 0.2 })).toBeUndefined()
  expect(stationHint({ ...session, panel: 'orbit' })).toBeUndefined()
  expect(
    stationHint({ ...session, journal: createProgression('sandbox', 5).journal }),
  ).toBeUndefined()
  const autopilot = { engaged: true, phase: 'coasting' } as NonNullable<GuideSession['autopilot']>
  expect(stationHint({ ...session, autopilot })).toBeUndefined()
  const floor = primary.body.radius + primary.body.atmosphere!.top + 20_000
  const blocked: Partial<Flight>[] = [
    { sources: [primary] },
    { warp: 10 },
    { rails: true },
    { paused: true },
    { nodes: [{ time: 500, prograde: 1, radial: 0, normal: 0 }] },
    { controls: { ...controls, throttle: 1 } },
    { controls: { ...controls, yaw: 1 } },
    { ship: { ...ship, landed: true } },
    { ship: { ...ship, hold: 'pilot' } },
    { ship: { ...ship, heat: 1 } },
    { orbit: { ...orbit, periapsis: floor } },
    { orbit: { ...orbit, apoapsis: primary.soi } },
    { orbit: { ...orbit, energy: 1, period: null, apoapsis: null } },
    { trajectory: predict(flight, primary, primary.body.radius) },
  ]
  for (const change of blocked)
    expect(stationHint({ ...session, flight: { ...flight, ...change } })).toBeUndefined()
})

it.each([
  { primary: earth, expected: 'Autopilot → Fly to… → Moon' },
  { primary: moon, expected: 'Lunar orbit · Scan the Moon' },
])(
  'keeps guidance stable over a full circular orbit of $primary.body.name',
  ({ primary, expected }) => {
    const p = departure()
    const f = { ...circular(primary), target: moon }
    const { period, periapsis } = f.orbit
    const elements = {
      epoch: f.time,
      periapsis,
      eccentricity: 0,
      inclination: 0,
      ascendingNode: 0,
      argumentOfPeriapsis: 0,
      meanAnomaly: 0,
    }
    // Recompute osculating elements at every phase, including the closing point.
    const intervals = 8192
    let unexpected = 0
    for (let i = 0; i <= intervals; i++) {
      f.time = elements.epoch + (i * period) / intervals
      propagate(elements, primary.body.mu, f.time, f.ship)
      describe(f.ship, primary.body.mu, f.orbit)
      p.advance(f, 0)
      if (p.journal.objective !== expected) unexpected++
    }
    expect(unexpected).toBe(0)
  },
)

it('allows at most one millimetre of apsis inversion even when both radii fit the position', () => {
  const p = departure()
  const f = circular(moon)
  const r = f.ship.position.x
  f.orbit.apoapsis = r - 0.001
  expect(hint(p, f)).toBe('Lunar orbit · Scan the Moon')
  f.orbit.periapsis = r + 0.0005
  expect(hint(p, f)).toBe('Check orbit telemetry')
})

it('starts with the selected world and recovers from wrong targets, failed and interrupted scans', () => {
  const p = createProgression('sol', 5)
  const f = circular()
  expect(hint(p, { ...f, target: null })).toBe('Target Earth')
  expect(p.act({ type: 'scan' }, { ...f, target: moon }).accepted).toBe(false)
  expect(p.journal.objective).toBe('Target Earth')
  expect(hint(p, f)).toBe('Scan Earth')
  p.act({ type: 'scan' }, f)
  p.advance(f, 1)
  expect(p.journal.objective).toContain('in range')
  expect(hint(p, circular(earth, 1_000_001))).toContain('range')
  expect(p.scanProgress).toBe(0)
  p.act({ type: 'scan' }, f)
  p.advance({ ...f, paused: true }, 4)
  expect(p.journal.objective).toBe('Scan Earth')
  expect(p.journal.data).toBe(0)
  scan(p, f)
  const restored = createProgression('sol', 5, p.journal)
  expect(hint(restored, f)).toBe('Collect Earth dust')
  expect(restored.journal.data).toBe(4)
  expect(restored.act({ type: 'scan' }, f).accepted).toBe(false)
})

it('previews only with a current forecast and gives time and budget checks without firing a node', () => {
  const p = departure()
  const f = { ...circular(), target: moon }
  const node = { time: 300, prograde: 3100, normal: 0, radial: 0 }
  const planned = { ...f, nodes: [node] }
  const path = predict(f)
  const idle = hint(p, planned)
  expect(idle).toContain('range to the Moon')
  expect(hint(p, { ...planned, trajectory: { ...path, points: [] } })).toBe(idle)
  expect(hint(p, { ...planned, time: 1200, trajectory: path })).toBe(idle)
  expect(hint(p, { ...f, trajectory: path })).toContain('raise apoapsis')
  const flight = { ...planned, trajectory: path }
  const before = structuredClone(flight)
  expect(hint(p, flight)).toContain('time')
  expect(flight).toEqual(before)
  flight.time = 250
  expect(hint(p, { ...flight, warp: 100 })).toContain('1×')
  expect(hint(p, flight)).toContain('prograde')
  node.prograde = -400
  expect(hint(p, flight)).toContain('retrograde')
  node.normal = 100
  expect(hint(p, flight)).toContain('direction')
  node.radial = 6200
  expect(hint(p, flight)).toContain('delta-v')
  flight.time = 301
  expect(hint(p, flight)).toContain('expired')
  expect(p.journal.sampled).toEqual(['earth'])
})

it('compares actual thrust with velocity even when hold disagrees, and prioritizes impact risk', () => {
  const p = departure()
  const f = { ...circular(), target: moon }
  f.controls.throttle = 1
  const ship = { ...f.ship, hold: 'retrograde' as const }
  expect(hint(p, { ...f, ship })).toContain('Prograde')
  f.ship.attitude = { ...vec(0, 1), w: 0 }
  expect(hint(p, f)).toContain('Retrograde')
  f.ship.attitude = { ...vec(0, Math.SQRT1_2), w: Math.SQRT1_2 }
  expect(hint(p, f)).toContain('direction')
  f.orbit.periapsis = earth.body.radius
  expect(hint(p, f)).toContain('Impact')
  f.orbit.periapsis += 100
  expect(hint(p, f)).toContain('Air entry')
  expect(hint(p, { ...f, altitude: 0 })).toContain('surface')
})

it('withholds manoeuvre guidance on broken telemetry and ignores a stale path after load', () => {
  const p = departure()
  const f = { ...circular(), target: moon }
  const planned = { ...f, trajectory: predict(f) }
  expect(hint(p, planned)).toContain('prograde')
  const resumed = createProgression('sol', 5, p.journal)
  expect(resumed.journal.objective).not.toContain('prograde')
  expect(hint(resumed, { ...planned, time: NaN })).toContain('telemetry')
  expect(hint(resumed, { ...planned, ship: { ...f.ship, velocity: vec() } })).toContain('telemetry')
  expect(hint(resumed, { ...planned, trajectory: predict(circular(moon)) })).toContain('Autopilot')
  f.orbit.apoapsis = f.orbit.periapsis - 1
  expect(hint(resumed, planned)).toContain('telemetry')
  expect(resumed.journal.sampled).toEqual(['earth'])
})

it('distinguishes a predicted encounter, escape, lunar capture, sampling and a bound return', () => {
  const p = departure()
  const f = { ...circular(), target: moon }
  const r = moon.body.radius
  expect(hint(p, { ...f, trajectory: predict(f, moon, r) })).toContain('Impact')
  expect(hint(p, { ...f, trajectory: predict(f, moon, r + 400_000) })).toContain('Coast')
  const flyby = passage(moon)
  expect(hint(p, flyby)).toContain('Unbound')
  const forecast = { ...flyby, trajectory: predict(flyby) }
  expect(hint(p, forecast)).toContain('Preview retrograde')
  expect(hint(p, { ...forecast, ship: { ...flyby.ship, fuel: 0 } })).toContain('fuel')
  const leaving = passage(moon, true)
  leaving.orbit.periapsis = r - 1
  expect(hint(p, leaving)).toContain('Outbound')
  const captured = circular(moon)
  expect(hint(p, { ...captured, orbit: { ...captured.orbit, apoapsis: moon.soi } })).toContain(
    'apoapsis',
  )
  expect(hint(p, captured)).toContain('Lunar orbit')
  scan(p, captured)
  expect(p.journal.objective).toBe('Collect Moon dust')
  expect(p.act({ type: 'collect' }, captured).accepted).toBe(true)
  expect(p.journal.objective).toBe('Target Earth')
  const returning = createProgression('sol', 5, p.journal)
  expect(hint(returning, { ...captured, target: earth })).toBe('Autopilot → Fly to… → Earth')
  const low = predict(captured, earth, earth.body.radius + 500)
  expect(hint(returning, { ...captured, target: earth, trajectory: low })).toContain('Air entry')
  expect(hint(returning, passage(earth))).toContain('Unbound')
  expect(hint(returning, circular(earth, 1000))).toContain('atmosphere')
  const done = hint(returning, circular())
  expect(done).toContain('complete')
  const restored = createProgression('sol', 5, returning.journal)
  expect(hint(restored, captured)).toBe(done)
  expect(restored.act({ type: 'collect' }, captured).accepted).toBe(false)
  expect(restored.journal).toMatchObject({ data: 10, resources: 4, sampled: ['earth', 'moon'] })
})

it('honours scanner range, distinguishes dust range and keeps a flyby scan on reload', () => {
  const p = departure()
  const f = circular(moon, 1_500_000)
  expect(p.act({ type: 'scan' }, f).accepted).toBe(false)
  expect(p.act({ type: 'upgrade', item: 'scanner' }, f).accepted).toBe(true)
  expect(p.journal.objective).toContain('Scan the Moon')
  scan(p, passage(moon))
  const restored = createProgression('sol', 5, p.journal)
  expect(hint(restored, f)).toContain('500 km')
  f.orbit.periapsis = moon.body.radius + 500_000
  expect(hint(restored, f)).toContain('Watch for dust')
  expect(hint(restored, circular(moon, 500_000))).toBe('Collect Moon dust')
  expect(restored.journal.data).toBe(8)
})

it('keeps seeded and sandbox goals separate and avoids rewriting stable tick state', () => {
  const f = circular()
  expect(hint(createProgression('unknown', 5), f)).toBe('Scan your starting world')
  expect(hint(createProgression('sandbox', 5), f)).toContain('Sandbox')
  const p = departure()
  Object.freeze(p.journal)
  for (let i = 0; i < 100; i++) p.advance(f, 1 / 60)
  expect(p.journal.objective).toBe('Target the Moon')
})
