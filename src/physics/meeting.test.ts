import { expect, it } from 'vitest'
import type { Body, Meeting, Port, PortId, Ship, Vec3 } from '../core/contracts'
import { dockReading, portIds, portPose, stagingRange } from '../core/ports'
import { arrivalTime as time, arrive } from '../flight/arrival'
import { checkOrbit, insertion } from '../flight/journeyOrbit'
import { createPilot, createShip } from '../ship'
import { solarSystem } from '../universe'
import { createEphemeris } from './ephemeris'
import { conic, kepler } from './kepler'
import { lambert } from './lambert'
import { planMeeting } from './meeting'
import { makePort, readDock } from './ports'
import { add, cross, norm, sub, times, vec } from './vectors'

const sol = solarSystem()
const earth = sol.bodies.find((body) => body.id === 'earth')!

function missed(id: PortId, metres: number) {
  const port = makePort(sol, id)!
  const pose = portPose()
  port.sample(time + metres / Math.sqrt(port.mu / port.radius), pose)
  return { ship: createShip(id, pose), port }
}

function quote(port: Port, ship: Ship, epoch = time, level = 0) {
  const before = structuredClone(ship)
  const result = planMeeting(sol, port, ship, epoch, level)
  expect(planMeeting(sol, port, ship, epoch, level)).toEqual(result)
  expect(ship).toEqual(before)
  if (!result.ok) throw new Error(result.message)
  const { trip } = result
  expect(trip.tow).toBeUndefined()
  expect(trip.departure).toBe(epoch)
  expect(trip.arrival).toBeGreaterThan(epoch)
  expect(trip.deltaV).toBeGreaterThan(0)
  expect(trip.fuel).toBeGreaterThan(0)
  expect(trip.fuel).toBeLessThan(ship.fuel)
  const exhaust = (450 + 15 * level) * 9.80665
  const mass = ship.fuel + ship.dryMass
  expect(exhaust * Math.log(mass / (mass - trip.fuel))).toBeCloseTo(trip.deltaV, 8)
  const body = sol.bodies.find((body) => body.id === port.bodyId)!
  expect(trip.periapsis).toBeGreaterThan(body.radius + (body.atmosphere?.top ?? 0) + 20_000)
  expect(conic(trip, port.mu).period).toBeCloseTo(port.period, 2)
  const pose = portPose()
  const reading = dockReading()
  const waiting = { ...ship, ...trip, fuel: ship.fuel - trip.fuel }
  checkOrbit(sol, waiting, trip.arrival)
  port.sample(trip.arrival, pose)
  readDock(waiting, pose, reading)
  expect(reading.range).toBeCloseTo(stagingRange, 5)
  expect(reading.gap).toBeGreaterThan(150)
  expect(reading.offset).toBeLessThan(1e-6)
  expect(Math.hypot(reading.closing, reading.drift)).toBeLessThan(1e-8)
  expect(reading.ready).toBe(false)
  return trip
}

it.each(portIds)('rejoins a moving %s port from beyond visual range', (id) => {
  const { port, ship } = missed(id, -80_000)
  const trip = quote(port, ship)
  expect(trip.position).not.toBe(ship.position)
  expect(trip.velocity).not.toBe(ship.velocity)
  expect(trip.deltaV).toBeLessThan(15)
})

it('can pay to meet Meridian after a return jump throughout a sidereal day', () => {
  const port = makePort(sol, 'earth')!
  const destination = {
    star: sol.star,
    label: 'Sol',
    available: true,
    startId: null,
    estimates: undefined,
  }
  const pilot = createPilot()
  const day = (2 * Math.PI) / earth.spinRate
  for (let i = 0; i < 96; i++) {
    const epoch = time + 60 + (i * day) / 96
    const ship = insertion(sol, destination, epoch)
    ship.fuel = 3054 // After two 500 kg jumps on the Moon survey round trip.
    pilot.refresh(ship, 0)
    const trip = quote(port, ship, epoch)
    expect(trip.deltaV).toBeLessThan(10)
    expect(ship.fuel - trip.fuel).toBeGreaterThan(3000)
  }
  pilot.dispose()
})

it('replans from a late Earth pass and refuses an invalid future port pose', () => {
  const { ship } = arrive(earth, false)
  const port = makePort(sol, 'earth')!
  const departure = {
    position: ship.position,
    velocity: times(ship.velocity, 1 + 30 / norm(ship.velocity)),
  }
  const at = (seconds: number) => createShip('earth', kepler(departure, port.mu, seconds))
  const first = quote(port, at(300), time + 300)
  const later = at(1200)
  const second = quote(port, later, time + 1200)
  expect(second.deltaV).not.toBe(first.deltaV)
  const broken: Port = {
    ...port,
    sample(epoch, pose) {
      port.sample(epoch, pose)
      if (epoch > time + 1200) pose.spin = vec()
    },
  }
  const before = structuredClone(later)
  expect(planMeeting(sol, broken, later, time + 1200, 0).ok).toBe(false)
  expect(later).toEqual(before)
  expect(quote(port, later, time + 1200)).toEqual(second)
})

it('allows the port to lap a ship on the far side of Jupiter on a partial tank', () => {
  const port = makePort(sol, 'jupiter')!
  const { ship } = missed('jupiter', Math.PI * port.radius)
  ship.fuel = 4000
  const trip = quote(port, ship)
  expect(trip.arrival - time).toBeGreaterThan(port.period)
  expect(trip.deltaV).toBeLessThan(2200)
})

// State vectors and tank balances at the end of the seed 1 orbital round trip
// and the restored surface launch in tests/landingJourney.test.ts (706bfe56).
const launches = [
  {
    epoch: 21078286.58211897,
    position: vec(-1468109.8656, -1000716.9646, -49073.5571),
    velocity: vec(934.953825, -1371.641502, -1.104844),
    fuel: 5234.96146,
  },
  {
    epoch: 21074730.183333334,
    position: vec(-1347654.4566, 1076933.7682, 428096.7683),
    velocity: vec(-1062.70922, -1264.765288, -163.628803),
    fuel: 10049.89187,
  },
]

it.each(launches)(
  'reaches the inclined Moon station after launch at $epoch',
  ({ epoch, position, velocity, fuel }) => {
    const port = makePort(sol, 'moon')!
    const ship = createShip('moon', { position, velocity })
    ship.fuel = fuel
    const trip = quote(port, ship, epoch, 3)
    expect(trip.deltaV).toBeLessThan(1500)
    expect(fuel - trip.fuel).toBeGreaterThan(2000)
  },
)

// A small satellite on a polar track crossing one chosen point. Neither
// endpoint is in its sphere. The search must account for its motion.
function crossing(primary: Body, p: Vec3, epoch: number) {
  const obstacle: Body = {
    ...sol.bodies.find((body) => body.id === 'moon')!,
    id: 'crossing',
    name: 'Crossing',
    parentId: primary.id,
    radius: 1000,
    mass: primary.mass * 2e-6,
    mu: primary.mu * 2e-6,
    orbit: {
      epoch,
      periapsis: norm(p),
      inclination: Math.PI / 2,
      ascendingNode: Math.atan2(p.y, p.x),
      argumentOfPeriapsis: Math.atan2(p.z, Math.hypot(p.x, p.y)),
      meanAnomaly: 0,
      eccentricity: 0,
    },
  }
  const system = { ...sol, bodies: [...sol.bodies, obstacle] }
  const tree = createEphemeris(system)
  tree.sample(epoch)
  expect(norm(sub(tree.frame('crossing').position, p))).toBeLessThan(1e-6)
  return system
}

it('checks the initial parking coast while waiting for a cheaper launch window', () => {
  const port = makePort(sol, 'moon')!
  const { epoch, position, velocity, fuel } = launches[0]!
  const ship = createShip('moon', { position, velocity })
  ship.fuel = fuel
  const original = quote(port, ship, epoch, 3)
  const moon = sol.bodies.find((body) => body.id === 'moon')!
  const p = kepler(ship, moon.mu, 400).position
  const changed = crossing(moon, p, epoch + 400)
  const other = planMeeting(changed, port, ship, epoch, 3)
  if (!other.ok) throw Error(other.message)
  expect(other.trip.arrival).toBeLessThan(original.arrival)
  expect(other.trip.deltaV).toBeGreaterThan(original.deltaV)
})

it('crosses the orbital band of Phobos from low Mars orbit and rejects an actual SOI overlap', () => {
  const port = makePort(sol, 'mars')!
  // Seed 1 Sandbox practice, 0.5 m/s down to contact, launch and climb to orbit.
  const ship = createShip('mars', {
    position: vec(308040.3882, -3292090.4797, -1372600.2158),
    velocity: vec(3101.132985, 826.665442, -1286.832763),
  })
  ship.fuel = 3457.0125
  const trip = quote(port, ship, 21074779.541375913, 3)
  expect(ship.fuel - trip.fuel).toBeGreaterThan(500)
  const tree = createEphemeris(sol)
  tree.sample(time)
  const inside = createShip('mars', tree.frame('phobos'))
  expect(planMeeting(sol, port, inside, time, 3)).toMatchObject({
    ok: false,
    message: expect.stringMatching(/Phobos/),
  })
})

it('rechecks fuel and uses a longer coast when the direct burns would spend the approach reserve', () => {
  const { port, ship } = missed('earth', 20_000)
  const quick = quote(port, ship)
  ship.fuel = 35
  // The cached display still shows a full tank. Price from actual mass.
  const slow = quote(port, ship)
  expect(slow.arrival).toBeGreaterThan(quick.arrival)
  expect(slow.deltaV).toBeLessThan(quick.deltaV)
  const available = 450 * 9.80665 * Math.log1p(ship.fuel / ship.dryMass)
  expect(available - slow.deltaV).toBeGreaterThanOrEqual(25)
  expect(available - quick.deltaV).toBeLessThan(25)
  ship.fuel = 34
  const assisted = planMeeting(sol, port, ship, time, 0)
  expect(assisted).toMatchObject({
    ok: true,
    trip: { ...slow, fuel: 0, tow: { required: slow.deltaV + 25, supply: 6 } },
  })
})

it.each(portIds)('uses the same verified coast and staging at %s with an empty tank', (id) => {
  const { port, ship } = missed(id, -80_000)
  const paid = quote(port, ship)
  ship.fuel = 0
  const before = structuredClone(ship)
  expect(planMeeting(sol, port, ship, time, 0)).toMatchObject({
    ok: true,
    trip: { ...paid, fuel: 0, tow: { required: paid.deltaV + 25, available: 0, supply: 40 } },
  })
  expect(ship).toEqual(before)
})

it('supplies no extra fuel when stranded with enough for the last leg', () => {
  const { port, ship } = missed('jupiter', 1e8)
  ship.fuel = 100
  expect(planMeeting(sol, port, ship, time, 0)).toMatchObject({
    ok: true,
    trip: { fuel: 0, tow: { supply: 0 } },
  })
})

/** Replay the two impulses and the entire short recovery, independently
 * sampling the ship's distance from the moving hull along the way. */
function replay(port: Port, ship: Ship, trip: Meeting) {
  const seconds = trip.arrival - time
  const pose = portPose()
  port.sample(trip.arrival, pose)
  const arc = lambert(port.mu, ship.position, trip.position, seconds, pose.spin)!
  const launch = norm(sub(arc.departure, ship.velocity))
  const brake = norm(sub(trip.velocity, arc.arrival))
  const coast = { position: ship.position, velocity: arc.departure }
  let closest = Infinity
  for (let i = 0; i <= 1024; i++) {
    const dt = (i / 1024) * seconds
    port.sample(time + dt, pose)
    const point = kepler(coast, port.mu, dt)
    closest = Math.min(closest, norm(sub(point.position, pose.position)))
  }
  return { launch, brake, coast, closest }
}

it('declines the cheaper pass through the hull and charges both safe impulses at current wet mass', () => {
  const { port, ship } = missed('earth', 20_000)
  ship.dryMass -= 13
  ship.fuel = 3820
  const trip = quote(port, ship, time, 2)
  const { launch, brake, closest } = replay(port, ship, trip)
  expect(closest).toBeGreaterThan(Math.hypot(55, 42) + 12)
  expect(launch + brake).toBeCloseTo(trip.deltaV, 8)
  const initial = ship.dryMass + ship.fuel
  const exhaust = 480 * 9.80665
  const afterLaunch = initial * Math.exp(-launch / exhaust)
  expect(initial - afterLaunch * Math.exp(-brake / exhaust)).toBeCloseTo(trip.fuel, 8)
  const upgraded = quote(port, ship, time, 3)
  expect(upgraded.deltaV).toBe(trip.deltaV)
  expect(upgraded.fuel).toBeLessThan(trip.fuel)
  const pose = portPose()
  const arrival = time + port.period
  port.sample(arrival, pose)
  const unsafe = replay(port, ship, {
    ...trip,
    arrival,
    position: add(pose.position, pose.out, stagingRange),
    velocity: add(pose.velocity, cross(pose.spin, pose.out), stagingRange),
  })
  expect(unsafe.launch + unsafe.brake).toBeLessThan(trip.deltaV)
  expect(unsafe.closest).toBeLessThan(30)
})

it('reroutes around a satellite crossing between otherwise clear endpoints', () => {
  const { port, ship } = missed('earth', 20_000)
  const original = quote(port, ship)
  const { coast } = replay(port, ship, original)
  const half = (original.arrival - time) / 2
  const p = kepler(coast, port.mu, half).position
  const changed = crossing(earth, p, time + half)
  checkOrbit(changed, ship, time)
  checkOrbit(changed, { ...ship, ...original }, original.arrival)
  const other = planMeeting(changed, port, ship, time, 0)
  if (!other.ok) throw Error(other.message)
  expect(other.trip.arrival).not.toBe(original.arrival)
  expect(other.trip.deltaV).toBeGreaterThan(original.deltaV)
})

it('never advances the last kilometre or accepts an unsafe starting state', () => {
  const { port, ship } = missed('earth', 25_000)
  const near = arrive(earth, false).ship
  for (const [candidate, reason] of [
    [near, /approach/],
    [{ ...ship, landed: true }, /free flight/],
    [{ ...ship, integrity: 0 }, /Hull/],
    [{ ...ship, frameId: 'moon' }, /orbit/],
    [{ ...ship, velocity: times(ship.velocity, 1.5) }, /Too fast for the tug/],
    [{ ...ship, velocity: times(ship.position, 0.002) }, /Too fast for the tug/],
    [{ ...ship, velocity: times(ship.velocity, 0.9) }, /Too low for the tug/],
    [{ ...ship, velocity: vec() }, /Too low for the tug/],
    [{ ...ship, fuel: -0.2 }, /fuel/],
    [{ ...ship, fuel: NaN }, /fuel/],
    [{ ...ship, angularVelocity: vec(Infinity) }, /Invalid/],
  ] as const) {
    const before = structuredClone(candidate)
    expect(planMeeting(sol, port, candidate, time, 0)).toMatchObject({
      ok: false,
      message: expect.stringMatching(reason),
    })
    if (candidate.fuel > 0)
      expect(planMeeting(sol, port, { ...candidate, fuel: 0 }, time, 0)).toMatchObject({
        ok: false,
        message: expect.stringMatching(reason),
      })
    expect(candidate).toEqual(before)
  }
  expect(planMeeting(sol, port, ship, time, 4).ok).toBe(false)
  expect(planMeeting(sol, port, ship, Infinity, 1).ok).toBe(false)
  expect(planMeeting(sol, { ...port, mu: 1 }, ship, time, 1).ok).toBe(false)
})
