import { describe, expect, it } from 'vitest'
import type {
  AutopilotDisplay,
  AutopilotRequest,
  Body,
  GravitySource,
  State,
} from '../core/contracts'
import { createProgram } from '../autopilot'
import { finish } from '../autopilot/arrival.fixture'
import { portPose, stagingRange, stationFenderRadius } from '../core/ports'
import { arrive } from '../flight/arrival'
import { sandboxStart } from '../flight/journeyOrbit'
import { createEphemeris, describe as elements } from '../physics'
import { makePort } from '../physics/ports'
import { add, norm, sub } from '../physics/vectors'
import { createShip } from '../ship'
import { flightReliefBound } from '../planet/flightGround'
import { solarSystem } from '../universe'
import {
  altitudeRange,
  apsisIssue,
  blocked,
  compose,
  describe as explain,
  destinations,
  duration,
  firstHop,
  initialChoice,
  ownBurns,
  planes,
  progress,
  sameRequest,
  speed,
  stationDeparture,
  suggestAltitude,
  timeToFly,
  titleOf,
  whereabouts,
  type Local,
} from './autopilotPrograms'

const tree = createEphemeris(solarSystem())
const source = (id: string) => tree.sources.find((s) => s.body.id === id)!
const body = (id: string) => source(id).body

function local(id: string, state: State, target: string | null = null): Local {
  const primary = source(id)
  const orbit = { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 }
  elements(state, primary.body.mu, orbit)
  return {
    time: 0,
    ship: { ...createShip(id, state), deltaV: 8480 },
    primary,
    sources: tree.sources,
    target: target === null ? null : source(target),
    orbit,
    reliefBound: flightReliefBound(primary.body),
    nodes: [],
  }
}

/** On the x axis at a height, with a multiple of the local circular speed. */
function orbiting(id: string, height: number, factor = 1, target: string | null = null, rise = 0) {
  const { radius, mu } = body(id)
  const r = radius + height
  const speed = Math.sqrt(mu / r)
  const velocity = { x: rise * speed, y: factor * speed, z: 0 }
  return local(id, { position: { x: r, y: 0, z: 0 }, velocity }, target)
}

it('describes the flight with the clearance the other instruments use', () => {
  const hover = orbiting('moon', -896, 0.01)
  expect(whereabouts(hover)).toBe('Suborbital over Moon · -896.0\u00a0m up')
  expect(whereabouts({ ...hover, clearance: 25 })).toBe('Suborbital over Moon · 25.0\u00a0m AGL')
  const landed = { ...hover, clearance: 8, ship: { ...hover.ship, landed: true } }
  expect(whereabouts(landed)).toBe('Landed on Moon')
  // Straight up and out of the Moon's reach, so there is no suborbital arc.
  const climb = orbiting('moon', 50_000, 0.1, null, 1.6)
  expect(whereabouts(climb)).toBe('Leaving Moon · 50.0\u00a0km up')
  expect(whereabouts(orbiting('moon', 50_000, 0.1, null, -1.6))).toContain('Suborbital over')
  expect(whereabouts(orbiting('moon', 50_000))).toMatch(/^Moon orbit · Pe.* · Ap/)
  expect(whereabouts(orbiting('moon', 50_000, 1.5))).toMatch(/^Passing Moon · Pe/)
})

const names = (flight: Local) =>
  Object.fromEntries(destinations(flight).map((g) => [g.title, g.bodies.map((b) => b.name)]))

describe('station clearance on an altitude quote', () => {
  const system = solarSystem()
  const { ship, time } = sandboxStart(system, 'sandbox', 'moon')
  const pose = portPose()
  makePort(system, 'moon')!.sample(time, pose)
  const request = { program: 'altitude', altitude: 104_000 } as const
  const level = 3
  const result = finish(
    createProgram(request, system.bodies).quote({
      time,
      ship,
      level,
      nodes: [],
      tree,
      terrain: null,
    }),
  )
  if (!result.ok) throw new Error(result.reason)
  const leg = result.quote.legs[0]!

  function near(offset = 0, ahead = stagingRange, drift = 0, opening = 0) {
    const position = add(add(ship.position, pose.right, offset), pose.out, ahead - stagingRange)
    const velocity = add(add(ship.velocity, pose.right, drift), pose.out, opening)
    const range = norm(sub(position, pose.position))
    const station = {
      id: 'moon',
      pose,
      range,
      selected: false,
      docked: false,
      ready: false,
    } as const
    return { ...local('moon', { position, velocity }), station, time }
  }

  it('stops the opening 104 km departure but leaves later burns and climbs available', () => {
    const flight = near()
    expect(stationDeparture(flight, request, leg, level)).toEqual({ id: 'moon', blocked: true })
    expect(stationDeparture(flight, request, { ...leg, time: time + 900 }, level)).toBeNull()
    expect(stationDeparture(flight, { ...request, altitude: 5e6 }, leg, level)).toBeNull()
    expect(stationDeparture(flight, { program: 'plan' }, leg, level)).toBeNull()
  })

  it('leaves a marginal pass or small burn to the pilot', () => {
    expect(stationDeparture(near(stationFenderRadius - 5), request, leg, level)?.blocked).toBe(
      false,
    )
    expect(stationDeparture(near(), request, { ...leg, deltaV: 2 }, level)?.blocked).toBe(false)
  })

  it('checks transverse motion at the collar crossing, after ignition and before cutoff', () => {
    // From the centre, 1 m/s clears the fender by cutoff, 1.1 m/s just
    // before the crossing. A ship drifting back across the axis can hit it too.
    for (const flight of [near(0, stagingRange, 1), near(20, stagingRange, -1.2)])
      expect(stationDeparture(flight, request, leg, level)?.blocked).toBe(false)
    expect(stationDeparture(near(0, stagingRange, 1.1), request, leg, level)).toBeNull()
  })

  it('only cautions on a faster opening if the burn can catch the station', () => {
    const flight = near(0, stagingRange, 0, 2.5)
    expect(stationDeparture(flight, request, leg, level)?.blocked).toBe(false)
    expect(stationDeparture(flight, request, { ...leg, deltaV: 2 }, level)).toBeNull()
  })

  it('checks for a return to the lane or a crossing before ignition', () => {
    for (const flight of [near(0, 110, 0, -2.5), near(117, stagingRange, -1)])
      expect(stationDeparture(flight, request, leg, level)?.blocked).toBe(false)
    expect(stationDeparture(near(117, stagingRange, 1), request, leg, level)).toBeNull()
    expect(stationDeparture(near(0, 110, 2, -2.5), request, leg, level)).toBeNull()
  })

  it('accounts for the side of the station while aligning, only up to the rear face', () => {
    // Cross the front at 20 s and the rear at about 45 s. The ship
    // clears the collar in both cases but drifts into the side in one.
    expect(stationDeparture(near(112, 50, -1.25, -2.5), request, leg, level)?.blocked).toBe(false)
    expect(stationDeparture(near(112, 50, -1, -2.5), request, leg, level)).toBeNull()
  })

  it('stays quiet after Move clear, behind the station, passing across it or far away', () => {
    for (const flight of [near(125), near(0, -160), near(0, stagingRange, 3), near(0, 20_000)])
      expect(stationDeparture(flight, request, leg, level)).toBeNull()
    expect(stationDeparture({ ...near(), station: null }, request, leg, level)).toBeNull()
  })
})

describe('destinations one hop away', () => {
  it('previews the lesson transfer without changing the flight target or future choices', () => {
    const flight = orbiting('earth', 4e5, 1, 'earth')
    const choice = initialChoice(flight, false, 'moon')
    expect(compose(choice, flight).request).toEqual({ program: 'transfer', targetId: 'moon' })
    expect(flight.target?.body.id).toBe('earth')
    expect(initialChoice(flight, false).destination).toBeNull()
    expect(initialChoice(flight, false, 'io').destination).toBeNull()
  })

  it('lists moons and then planets from a planet, without the Sun or the planet itself', () => {
    const earth = orbiting('earth', 4e5)
    expect(destinations(earth).map((g) => g.title)).toEqual(['Moons of Earth', 'Planets'])
    expect(names(earth)).toEqual({
      'Moons of Earth': ['Moon'],
      Planets: ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'],
    })
    const jupiter = names(orbiting('jupiter', 5e6))
    expect(jupiter['Moons of Jupiter']).toEqual(['Io', 'Europa', 'Ganymede', 'Callisto'])
    expect(jupiter.Planets).toContain('Earth')
    expect(jupiter.Planets).not.toContain('Jupiter')
  })
  it('offers the parent and the sister moons from a moon', () => {
    expect(names(orbiting('moon', 1e5))).toEqual({ Planet: ['Earth'] })
    expect(names(orbiting('ganymede', 2e5))).toEqual({
      Planet: ['Jupiter'],
      'Moons of Jupiter': ['Io', 'Europa', 'Callisto'],
    })
  })
  it('offers only planets around the Sun, never their moons', () => {
    const groups = destinations(orbiting('sun', 1.5e11))
    expect(groups).toHaveLength(1)
    expect(groups[0]!.title).toBe('Planets')
    expect(groups[0]!.bodies).toHaveLength(9)
  })
  it('names the moons that cannot hold an orbit instead of offering them', () => {
    const [moons] = destinations(orbiting('mars', 4e5))
    expect(moons).toMatchObject({ title: 'Moons of Mars', tooSmall: ['Phobos', 'Deimos'] })
    expect(moons!.bodies).toEqual([])
    const [saturn] = destinations(orbiting('saturn', 1e7))
    expect(saturn!.bodies.map((b) => b.name)).toContain('Titan')
    expect(saturn!.tooSmall).toContain('Mimas')
  })
  it('offers to brake here only while passing through', () => {
    const passing = orbiting('moon', 1e6, 2, 'moon', -0.5)
    expect(destinations(passing)[0]).toMatchObject({ title: 'Here · enter orbit', tooSmall: [] })
    expect(initialChoice(passing, false)).toMatchObject({
      program: 'transfer',
      destination: 'moon',
    })
    expect(names(orbiting('moon', 1e6))).toEqual({ Planet: ['Earth'] })
    // Home from the Moon, still out where it could carry the ship off again.
    const home = names(orbiting('earth', 4e5, 1.4))
    expect(home['Here · enter orbit']).toEqual(['Earth'])
    expect(names(orbiting('sun', 1.5e11, 2))).not.toHaveProperty('Here · enter orbit')
    expect(names(orbiting('deimos', 1000, 3))).not.toHaveProperty('Here · enter orbit')
  })
  it('ignores the identity of borrowed sources', () => {
    const flight = orbiting('earth', 4e5)
    const copy: GravitySource = { ...source('earth') }
    expect(names({ ...flight, primary: copy })).toEqual(names(flight))
  })
})

describe('first hop', () => {
  const hop = (from: string, to: string) => firstHop(orbiting(from, 4e5, 1, to))?.body.id ?? null
  it.each([
    ['earth', 'moon', 'moon'],
    ['earth', 'mars', 'mars'],
    ['earth', 'callisto', 'jupiter'],
    ['moon', 'earth', 'earth'],
    ['moon', 'callisto', 'earth'],
    ['io', 'callisto', 'callisto'],
    ['io', 'moon', 'jupiter'],
    ['sun', 'titan', 'saturn'],
    ['jupiter', 'io', 'io'],
    ['earth', 'earth', null],
    ['earth', 'sun', null],
    ['moon', 'sun', null],
  ])('from %s towards %s is %s', (from, to, expected) => {
    expect(hop(from, to)).toBe(expected)
  })
  it('has no suggestion without a target', () => {
    expect(firstHop(orbiting('earth', 4e5))).toBeNull()
  })
})

describe('limits and defaults', () => {
  it('keeps clear of air and relief, but not of drawn rings', () => {
    expect(altitudeRange(orbiting('earth', 4e5))!.min).toBe(140)
    const moon = orbiting('moon', 1e5)
    expect(altitudeRange({ ...moon, reliefBound: 0 })!.min).toBe(20)
    expect(altitudeRange(moon)!.min).toBe(20)
    expect(altitudeRange({ ...moon, reliefBound: 24_000 })!.min).toBe(30)
    const saturn = altitudeRange(orbiting('saturn', 1e7))!
    const { radius, rings } = body('saturn')
    // Ring particles are massless tracers. Orbits may cross them.
    expect(radius + saturn.max * 1000).toBeGreaterThan(rings![1])
    expect(saturn.min).toBe(740)
    expect(altitudeRange(orbiting('deimos', 1000))).toBeNull()
  })
  it('suggests round heights inside the range and away from the present orbit', () => {
    const start = orbiting('earth', 4e5)
    expect(suggestAltitude(start, 'ascend')).toBe(400)
    expect(suggestAltitude(start, 'altitude')).toBe(1000)
    expect(suggestAltitude(orbiting('earth', 2e7), 'altitude')).toBe(400)
    expect(suggestAltitude(orbiting('moon', 3e4), 'ascend')).toBe(150)
    // A climb ends above the ship.
    expect(suggestAltitude(orbiting('moon', 2e5, 0.5), 'ascend')).toBe(300)
    expect(suggestAltitude(orbiting('deimos', 1000), 'altitude')).toBeNaN()
    for (const { body: b, soi } of tree.sources) {
      if (b.kind === 'star' || b.radius + 1e5 > soi) continue
      const flight = orbiting(b.id, 1e5)
      const range = altitudeRange(flight)
      if (!range) continue
      for (const program of ['altitude', 'ascend'] as const) {
        const height = suggestAltitude(flight, program)
        expect(height, b.name).toBeGreaterThanOrEqual(range.min)
        expect(height, b.name).toBeLessThanOrEqual(range.max)
      }
    }
  })
  it('opens on the target, or on the first hop towards it, without inventing one', () => {
    const at = (target: string | null) => initialChoice(orbiting('earth', 4e5, 1, target), false)
    expect(at('moon')).toMatchObject({ program: 'transfer', destination: 'moon', plane: 'moon' })
    expect(at('callisto')).toMatchObject({ destination: 'jupiter' })
    expect(at(null)).toMatchObject({ program: 'transfer', destination: null, plane: null })
    expect(at('sun').destination).toBeNull()
    expect(initialChoice(orbiting('mars', 4e5, 1, 'phobos'), false).destination).toBeNull()
    expect(initialChoice(orbiting('earth', 4e5, 1, 'moon'), true).program).toBeNull()
  })
  it('prefers the far end of the orbit and the near one on an escape path', () => {
    expect(initialChoice(orbiting('earth', 4e5, 1.1), false).circularize).toBe('apoapsis')
    const inbound = orbiting('earth', 4e8, 12, null, -12)
    expect(inbound.orbit.apoapsis).toBeNull()
    expect(initialChoice(inbound, false)).toMatchObject({
      circularize: 'periapsis',
      coast: 'periapsis',
    })
  })
})

describe('programs that cannot help now', () => {
  it('knows the opening orbit', () => {
    const { ship } = arrive(body('earth'), false)
    const flight = local('earth', ship, 'moon')
    expect(blocked('transfer', flight)).toBe('')
    expect(blocked('altitude', flight)).toBe('')
    expect(blocked('plane', flight)).toBe('')
    expect(blocked('circularize', flight)).toBe('Already circular')
    expect(blocked('coast', flight)).toBe('A circular orbit has no apsides')
    expect(blocked('plan', flight)).toBe('No burns planned')
    expect(blocked('descend', flight)).toBe('Airless worlds only')
    expect(blocked('ascend', flight)).toBe('Airless worlds only')
  })
  it('needs solid, airless ground for the descent', () => {
    expect(blocked('descend', orbiting('moon', 1e5))).toBe('')
    for (const id of ['titan', 'jupiter'])
      expect(blocked('descend', orbiting(id, 5e5))).toBe('Airless worlds only')
    expect(blocked('descend', orbiting('sun', 1e9))).toBe('No solid ground here')
    expect(blocked('descend', { ...orbiting('moon', 1e5), reliefBound: 0 })).toBe(
      'No solid ground here',
    )
    expect(blocked('descend', orbiting('deimos', 2000))).toBe('No stable orbit here')
  })
  it('descends only from a low, closed orbit', () => {
    expect(blocked('descend', orbiting('moon', 1e5, 1.2))).toBe(
      'Lower the orbit first · below 313 km',
    )
    expect(blocked('descend', orbiting('tethys', 80e3))).toBe('Lower the orbit first · below 75 km')
    expect(blocked('descend', orbiting('moon', 1e5, 1.5))).toBe('Enter orbit first')
    expect(blocked('ascend', orbiting('moon', 1e5, 1.5))).toBe('Enter orbit first')
  })
  it('climbs only from below a safe orbit', () => {
    expect(blocked('ascend', orbiting('moon', 1e5))).toBe('Already in orbit')
    expect(blocked('ascend', orbiting('moon', 500, 0.01))).toBe('')
    expect(blocked('ascend', { ...orbiting('moon', 25e3), reliefBound: 24_000 })).toBe('')
  })
  it('checks each end of the orbit', () => {
    const low = orbiting('earth', 4e5, 0.97)
    for (const program of ['circularize', 'coast'] as const) {
      expect(apsisIssue('periapsis', program, low)).toBe('Periapsis is below a safe height')
      expect(apsisIssue('apoapsis', program, low)).toBe('')
      expect(blocked(program, low)).toBe('')
    }
    const leaving = orbiting('earth', 4e5, 1.5, null, 0.1)
    expect(apsisIssue('apoapsis', 'coast', leaving)).toBe('No apoapsis on an escape path')
    expect(apsisIssue('periapsis', 'coast', leaving)).toBe('Periapsis is behind you')
    expect(blocked('circularize', leaving)).toBe('Periapsis is behind you')
    expect(blocked('altitude', leaving)).toBe('Path leaves Earth · use Fly to Earth first')
    const far = orbiting('earth', 4e5, 1.4141)
    expect(far.orbit.apoapsis).toBeGreaterThan(source('earth').soi)
    expect(apsisIssue('apoapsis', 'coast', far)).toBe('Leaves Earth before apoapsis')
  })
  it('lets a coast reach heights where no orbit would last', () => {
    const skim = orbiting('earth', 4e5, 0.98)
    const low = { ...skim, orbit: { ...skim.orbit, periapsis: skim.primary.body.radius + 125e3 } }
    expect(apsisIssue('periapsis', 'coast', low)).toBe('')
    expect(apsisIssue('periapsis', 'circularize', low)).toBe('Periapsis is below a safe height')
    const high = {
      ...skim,
      orbit: { ...skim.orbit, apoapsis: 0.6 * skim.primary.soi },
    }
    expect(apsisIssue('apoapsis', 'coast', high)).toBe('')
    expect(apsisIssue('apoapsis', 'circularize', high)).toBe('Apoapsis is too far out to stay')
    expect(initialChoice(high, false)).toMatchObject({
      circularize: 'periapsis',
      coast: 'apoapsis',
    })
  })
  it('needs propellant for everything but a coast, and flight for anything', () => {
    const flight = orbiting('moon', 1e5, 1.05)
    const empty = { ...flight, ship: { ...flight.ship, deltaV: 0 } }
    expect(blocked('transfer', empty)).toBe('No Δv left')
    expect(blocked('coast', empty)).toBe('')
    const down = { ...flight, ship: { ...flight.ship, landed: true } }
    expect(blocked('coast', down)).toBe('On the ground')
    expect(initialChoice(down, false).program).toBeNull()
  })
  it('flies a plan only while its first burn lies ahead', () => {
    const nodes = [{ time: 600, prograde: 300, normal: 0, radial: -400 }]
    const flight = { ...orbiting('earth', 4e5), nodes }
    expect(blocked('plan', flight)).toBe('')
    expect(explain('plan', flight)).toBe('1 burn · Δv 500 m/s · first in ' + duration(600))
    expect(blocked('plan', { ...flight, time: 600 })).toBe('The next burn is in the past')
  })
})

describe('requests', () => {
  const flight = orbiting('earth', 4e5, 1.05, 'moon')
  const choice = initialChoice(flight, false)
  const ask = (patch: Partial<typeof choice>) => compose({ ...choice, ...patch }, flight)
  it('converts the fields to the contract in metres', () => {
    expect(ask({}).request).toEqual({ program: 'transfer', targetId: 'moon' })
    expect(ask({ program: 'altitude', altitude: 1000 }).request).toEqual({
      program: 'altitude',
      altitude: 1e6,
    })
    expect(ask({ program: 'plane', plane: null }).request).toEqual({
      program: 'plane',
      targetId: null,
    })
    const moon = orbiting('moon', 1e5)
    const hover = compose({ ...choice, program: 'descend', clearance: 500 }, moon)
    expect(hover.request).toEqual({ program: 'descend', clearance: 500 })
  })
  it('asks for what is missing and never sends numbers out of range', () => {
    expect(ask({ destination: null })).toEqual({ request: null, prompt: 'Choose a destination' })
    expect(ask({ program: null }).prompt).toBe('Choose a program')
    for (const altitude of [NaN, 139, 1e9, Infinity, -400]) {
      const { request, prompt } = ask({ program: 'altitude', altitude })
      expect(request).toBeNull()
      expect(prompt).toMatch(/^Enter 140 to 4\d\d,\d{3} km$/)
    }
    expect(ask({ program: 'descend' })).toEqual({ request: null, prompt: 'Airless worlds only' })
  })
  it('compares requests by value', () => {
    const a: AutopilotRequest = { program: 'plane', targetId: null }
    expect(sameRequest(a, { targetId: null, program: 'plane' })).toBe(true)
    expect(sameRequest(a, { program: 'plane', targetId: 'moon' })).toBe(false)
    expect(sameRequest(a, null)).toBe(false)
    expect(sameRequest(null, null)).toBe(true)
    expect(sameRequest({ program: 'plan' }, a)).toBe(false)
  })
  it('uses the titles of the programs themselves', () => {
    const bodies = tree.sources.map((s) => s.body)
    const requests: AutopilotRequest[] = [
      { program: 'transfer', targetId: 'moon' },
      { program: 'circularize', at: 'periapsis' },
      { program: 'altitude', altitude: 1.5e6 },
      { program: 'plane', targetId: null },
      { program: 'plane', targetId: 'moon' },
      { program: 'coast', to: 'apoapsis' },
      { program: 'plan' },
      { program: 'descend', clearance: 1200 },
      { program: 'ascend', altitude: 1.1e5 },
    ]
    for (const request of requests)
      expect(titleOf(request, tree.sources)).toBe(createProgram(request, bodies).title)
  })
})

it('offers only the planes of bodies directly around the primary', () => {
  const ids = (id: string) => planes(orbiting(id, 4e5)).map((b: Body) => b.id)
  expect(ids('earth')).toEqual(['moon'])
  expect(ids('moon')).toEqual([])
  expect(ids('sun')).toEqual([
    'mercury',
    'venus',
    'earth',
    'mars',
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
    'pluto',
  ])
})

it('reads times and speeds at every scale', () => {
  const read = (seconds: number) => duration(seconds).replaceAll('\u00a0', ' ')
  expect([0, 59.6, 725, 11_100, 266_400, 9e6, 9e8].map(read)).toEqual([
    '0 s',
    '1 min 00 s',
    '12 min 05 s',
    '3 h 05 min',
    '3 d 02 h',
    '104 d',
    '28.5 yr',
  ])
  expect(duration(NaN)).toBe('—')
  expect([3142.6, 4.25, 0].map(speed)).toEqual(['3,143 m/s', '4.3 m/s', '0 m/s'])
})

describe('real time in the Autopilot quote', () => {
  const flight = orbiting('earth', 400_000)
  const legs = [
    { label: 'Leave Earth', deltaV: 3500, time: 8e6 },
    { label: 'Capture at Mars', deltaV: 1800, time: 32e6 },
    { label: 'Corrections', deltaV: 50, time: null },
    { label: 'Steering reserve', deltaV: 25, time: null },
  ]
  const trip = { legs, deltaV: 5375, arrival: 32e6, summary: '' }

  it('prices the lighter second burn, default coasts and five minutes for corrections', () => {
    expect(timeToFly(flight, 'transfer', trip, 0)).toBe('13–19 min without Fast')
    expect(timeToFly(flight, 'transfer', trip, 3)).toBe('14–20 min without Fast')
    expect(flight.ship.fuel).toBe(18_000)
  })

  it('counts nearby waits at 1× and does not charge five minutes for steering', () => {
    const legs = [
      { label: 'Burn 1', deltaV: 5, time: 105 },
      { label: 'Steering reserve', deltaV: 25, time: null },
    ]
    const plan = { legs, deltaV: 30, arrival: 105.25, summary: '' }
    expect(timeToFly(flight, 'plan', plan, 0)).toBe('1–2 min')
    const coast = [{ label: 'Coast to apoapsis', deltaV: 0, time: 2500 }]
    expect(timeToFly(flight, 'coast', { ...plan, legs: coast }, 0)).toBe('Under 1 min')
  })

  it('omits estimates for live steering, doubtful capture or missing burn times', () => {
    expect(timeToFly(flight, 'descend', trip, 0)).toBe('')
    expect(timeToFly(flight, 'ascend', trip, 0)).toBe('')
    expect(timeToFly(flight, 'transfer', { ...trip, captureRisk: true }, 0)).toBe('')
    expect(timeToFly(flight, 'transfer', { ...trip, legs: legs.slice(2) }, 0)).toBe('')
  })
})

it('describes the running program', () => {
  const display = {
    engaged: true,
    request: null,
    title: 'Fly to Moon',
    phase: 'coasting',
    label: 'Capture at Moon',
    until: 7500,
    steering: null,
    cap: 100_000,
    draft: null,
  } as const
  expect(progress(display, 0)).toBe('Coasting · Capture at Moon · for\u00a0' + duration(7500))
  const planning = { ...display, phase: 'planning', label: '', until: null } as const
  expect(progress(planning, 0)).toBe('Planning the next leg')
  const burn = { ...display, phase: 'burning', until: 75 } as const
  const guidance = {
    phase: 'aligning',
    requested: 161,
    ignition: 75,
    duration: 16,
    mainKg: 0,
    error: 161,
    axial: 0,
    pointing: 0.1,
    spin: 0,
  } as const
  expect(progress(burn, 0, guidance)).toBe(
    'Aligning · Capture at Moon · ignition in\u00a0' + duration(75),
  )
  expect(progress(burn, 70, { ...guidance, phase: 'burning' })).toBe(
    'Burning · Capture at Moon · ' + duration(5) + '\u00a0left',
  )
  expect(progress(burn, 80, { ...guidance, phase: 'burning' })).toBe('Burning · Capture at Moon')
})

it("tells the pilot's burns from those of a running program", () => {
  const nodes = [{ time: 60, prograde: 1, normal: 0, radial: 0 }]
  const display: AutopilotDisplay = {
    engaged: false,
    request: null,
    title: '',
    phase: 'idle',
    label: '',
    until: null,
    steering: null,
    cap: 100_000,
    draft: null,
  }
  expect(ownBurns(nodes, undefined)).toBe(nodes)
  expect(ownBurns(nodes, display)).toBe(nodes)
  const plan = { ...display, engaged: true, request: { program: 'plan' } } as const
  expect(ownBurns(nodes, plan)).toBe(nodes)
  const coast = { program: 'coast', to: 'apoapsis' } as const
  expect(ownBurns(nodes, { ...plan, request: coast })).toEqual([])
})
