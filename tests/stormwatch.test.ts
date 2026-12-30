import { expect, it } from 'vitest'
import type { Port } from '../src/core/contracts'
import {
  collarOffset,
  highOrbitAltitude,
  highOrbitFeeKg,
  portPose,
  stagingRange,
} from '../src/core/ports'
import { arrivalTime } from '../src/flight/arrival'
import { checkOrbit } from '../src/flight/journeyOrbit'
import { copyTranslation } from '../src/flight/telemetry'
import { createEphemeris } from '../src/physics'
import { conic, kepler } from '../src/physics/kepler'
import { planMeeting } from '../src/physics/meeting'
import { makePort, seatShip } from '../src/physics/ports'
import { add, cross, inner, norm, sub, times, unit } from '../src/physics/vectors'
import { createShip } from '../src/ship'
import { cockpit, system } from './autopilot/flight'

const port = makePort(system, 'jupiter')!
const jupiter = system.bodies.find((b) => b.id === 'jupiter')!
const high = jupiter.radius + highOrbitAltitude
const low = Math.hypot(port.radius, stagingRange)
const axis = (low + high) / 2
const half = Math.PI * Math.sqrt(axis ** 3 / port.mu)
const pull = stagingRange - collarOffset // 1 m/s in the station frame
const opening = arrivalTime + 12_000

function seated(time: number, station = port) {
  const pose = portPose()
  station.sample(time, pose)
  const ship = createShip(station.bodyId, pose)
  seatShip(ship, pose)
  return ship
}

function quote(time: number, level = 0) {
  const ship = seated(time)
  const before = structuredClone(ship)
  const plan = () => planMeeting(system, port, ship, time, level, 'highOrbit')
  const result = plan()
  expect(plan()).toEqual(result)
  expect(ship).toEqual(before)
  if (!result.ok) throw new Error(result.message)
  return { ship, trip: result.trip }
}

// Reconstruct the launch independently from the moving collar and vis-viva.
function launch(time: number) {
  const pose = portPose()
  port.sample(time, pose)
  const position = add(pose.position, pose.out, stagingRange)
  const along = unit(cross(pose.spin, position))
  const velocity = times(along, Math.sqrt(port.mu * (2 / low - 1 / axis)))
  return { position, velocity }
}

it('leaves the corridor prograde and pays the service fee for both tug impulses', () => {
  const { trip } = quote(opening)
  expect(trip).toMatchObject({ highOrbit: true, departure: opening, fuel: highOrbitFeeKg })
  expect(trip.tow).toBeUndefined()
  expect(trip.arrival - opening).toBeCloseTo(pull + half, 6)
  expect(trip.periapsis).toBeCloseTo(low, 4)
  const ignition = opening + pull
  const coast = launch(ignition)
  const end = kepler(coast, port.mu, half)
  expect(norm(sub(end.position, trip.position))).toBeLessThan(0.05)
  const first = norm(coast.velocity) - (2 * Math.PI * low) / port.period
  expect(trip.deltaV).toBeCloseTo(first + norm(sub(trip.velocity, end.velocity)), 6)
  const pose = portPose()
  let nearest = Infinity
  for (const t of [0, 0.01, 1, 10, 100, 1000, 10_000, half]) {
    port.sample(ignition + t, pose)
    const offset = sub(kepler(coast, port.mu, t).position, pose.position)
    if (t <= 1) expect(inner(offset, pose.out)).toBeGreaterThan(stagingRange - 1e-5)
    nearest = Math.min(nearest, norm(offset))
  }
  expect(nearest).toBeCloseTo(stagingRange, 5)
})

it('waits at the berth when Europa would intercept the immediate ascent', () => {
  const time = 26_724_220
  const { trip } = quote(time)
  const tree = createEphemeris(system)
  const europa = tree.sources.find((s) => s.body.id === 'europa')!
  const distance = (ignition: number) => {
    const dt = 33_270
    tree.sample(ignition + dt)
    const point = kepler(launch(ignition), port.mu, dt)
    return norm(sub(point.position, europa.frame.position))
  }
  expect(distance(time + pull)).toBeLessThan(europa.soi)
  const ignition = trip.arrival - half
  expect(ignition).toBeGreaterThan(time + pull)
  expect(ignition).toBeLessThan(time + pull + port.period)
  expect(distance(ignition)).toBeGreaterThan(europa.soi)
  expect(norm(sub(kepler(launch(ignition), port.mu, half).position, trip.position))).toBeLessThan(
    0.05,
  )
})

it('preserves the station plane and a safe circular orbit across twenty epochs', () => {
  for (let i = 0; i < 20; i++) {
    const { trip, ship } = quote(opening + i * 365 * 86_400)
    const orbit = conic(trip, port.mu)
    expect(orbit.radius).toBeCloseTo(high, 3)
    expect(orbit.eccentricity).toBeLessThan(1e-9)
    expect(inner(orbit.normal, conic(ship, port.mu).normal)).toBeCloseTo(1, 10)
    copyTranslation(ship, trip)
    checkOrbit(system, ship, trip.arrival)
  }
})

it('requires a valid full ship seated at Stormwatch and a safe departure', () => {
  const ship = seated(opening)
  const request = (candidate: typeof ship, station: Port = port, time = opening) =>
    planMeeting(system, station, candidate, time, 0, 'highOrbit')
  const other = makePort(system, 'saturn')!
  expect(request(seated(opening, other), other).ok).toBe(false)
  expect(request(ship, port, opening + 1).ok).toBe(false)
  expect(request(ship, port, NaN).ok).toBe(false)
  expect(planMeeting(system, port, ship, opening, 0).ok).toBe(false)
  for (const candidate of [
    { ...ship, fuel: 17_999 },
    { ...ship, hold: 'manual' as const },
    { ...ship, integrity: 0 },
    { ...ship, position: add(ship.position, unit(ship.velocity), 0.1) },
    { ...ship, velocity: times(ship.velocity, 1.000001) },
  ]) {
    const before = structuredClone(candidate)
    expect(request(candidate).ok).toBe(false)
    expect(candidate).toEqual(before)
  }
  const broken = {
    ...port,
    sample(time, pose) {
      port.sample(time, pose)
      if (time > opening) pose.spin.x = NaN
    },
  } satisfies Port
  expect(request(ship, broken).ok).toBe(false)
  const smallSoi = {
    ...system,
    bodies: system.bodies.map((body) =>
      body === jupiter ? { ...body, mass: body.mass / 1000 } : body,
    ),
  }
  expect(planMeeting(smallSoi, port, ship, opening, 0, 'highOrbit').ok).toBe(false)
})

it.each([
  [opening, 0],
  [162520877.0795678, 3], // Exploration circuit after Meridian and Aster Vale
])('can afford the Saturn transfer from the quoted arrival after %d', (time, level) => {
  const { ship, trip } = quote(time, level)
  copyTranslation(ship, trip)
  ship.fuel -= trip.fuel
  expect(ship.fuel).toBe(17_500)
  const c = cockpit({ ship, time: trip.arrival }, { level })
  const draft = c.quote({ program: 'transfer', targetId: 'saturn' })
  expect(draft.state, draft.reason).toBe('ready')
  expect(draft.quote!.deltaV).toBeLessThan(ship.deltaV)
  expect(draft.quote!.fuelAfter).toBeGreaterThan(0)
})
