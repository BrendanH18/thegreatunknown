import { beforeAll, describe, expect, it } from 'vitest'
import type { GravitySource, Situation, State } from '../core/contracts'
import { relativeState } from '../core/frames'
import { circularStart, arrive, arrivalTime } from '../flight/arrival'
import { flightSurface } from '../flight/journeyOrbit'
import { createEphemeris } from '../physics'
import { empty } from '../physics/integration'
import { apsisSpeed, conic, kepler } from '../physics/kepler'
import { add, cross, inner, norm, sub, times, unit } from '../physics/vectors'
import { solarSystem } from '../universe'
import { available, reserve } from './arrival'
import { translunar } from './arrival.fixture'
import { nearby, passage } from './arrivalPath'
import { refineDeparture, searchDeparture } from './departure'
import { asymptote, escapeVelocity, fallWithin, parking } from './departureArcs'
import { clearBefore } from './departureClearance'
import { fly, obstruction, plot } from './departureCourse'
import { flyBurn } from './finiteBurn'
import { engineOf, ignitionOf, lead } from './legs'
import { bodyState, floorRadius, hazardRadius, parkingRadius, sourceOf } from './orbits'
import type { RoutePlan } from './route'

const system = solarSystem()
const terrain = flightSurface(1)
const full = 8480
const day = 86_400
const body = (id: string) => system.bodies.find((item) => item.id === id)!

function finish<T>(search: Generator<void, T, void>): T {
  for (;;) {
    const step = search.next()
    if (step.done) return step.value
  }
}

const moment = (): Omit<Situation, 'time' | 'ship'> => ({
  level: 0,
  nodes: [],
  tree: createEphemeris(system),
  terrain,
})

const home = (): Situation => ({ ...arrive(body('earth'), false), ...moment() })

function around(id: string, height: number, latitude = 0, heading = 90): Situation {
  const ship = circularStart(body(id), arrivalTime, height, latitude, 40, heading)
  return { time: arrivalTime, ship, ...moment() }
}

/** The same flight later on, optionally displaced along and across its path. */
function later(from: Situation, time: number, slip = 0, push = 0): Situation {
  const { mu } = body(from.ship.frameId)
  const state = kepler(from.ship, mu, time + slip - from.time)
  const normal = unit(cross(state.position, state.velocity))
  state.velocity = add(state.velocity, add(normal, unit(state.velocity), 0.3), push)
  return { ...from, time, ship: { ...from.ship, ...state } }
}

interface Track {
  readonly visited: readonly string[]
  /** At the target, or NaN when the path never got there. */
  readonly periapsis: number
  readonly time: number
  /** As the flight arrives, which is a little faster than patched conics. */
  readonly excess: number
  /** Lowest radius around the body it left, after the burn and during it. */
  readonly lowest: number
  readonly burnLowest: number
}

/** Patched conics in small steps from the finite burn onwards. Shares no code
 * with the solver under test beyond the two-body coast and the burn. */
function follow(situation: Situation, plan: RoutePlan): Track {
  const tree = createEphemeris(system)
  let frame = sourceOf(tree, situation.ship.frameId)
  const burn = flyBurn(
    situation.ship,
    situation.time,
    frame.body.mu,
    plan.departure,
    plan.deltaV,
    engineOf(situation),
  )
  let state: State = burn.state
  let time = burn.time
  let lowest = norm(state.position)
  const visited = [frame.body.id]
  const limit = plan.arrival + 0.1 * (plan.arrival - plan.departure)
  const relative = (source: GravitySource, to: GravitySource, at: number) => {
    tree.sample(at)
    const out = empty()
    relativeState(source.frame, to.frame, out)
    return out
  }
  const bisect = (inside: (seconds: number) => boolean, span: number) => {
    let low = 0
    let high = span
    for (let i = 0; i < 60; i++) {
      const middle = (low + high) / 2
      if (inside(middle)) high = middle
      else low = middle
    }
    return high
  }
  while (time < limit) {
    const { mu } = frame.body
    if (frame.body.id === plan.targetId) {
      const orbit = conic(state, mu)
      // Coming from the parent, the flight feels the target from 1.25 spheres on.
      const early = visited.at(-2) === frame.body.parentId ? (0.4 * mu) / frame.soi : 0
      const free = 2 * orbit.energy + early
      const excess = Math.sign(free) * Math.sqrt(Math.abs(free))
      return {
        visited,
        periapsis: orbit.periapsis,
        time: time - orbit.sincePeriapsis,
        excess,
        lowest,
        burnLowest: burn.lowest,
      }
    }
    const current = frame
    const start = state
    const began = time
    const r = norm(state.position)
    if (visited.length === 1) lowest = Math.min(lowest, r)
    let seconds = (0.04 * r) / Math.max(norm(state.velocity), Math.sqrt(mu / r))
    const moons = tree.sources.filter(
      (source) => source.body.parentId === current.body.id && source.body.id !== visited.at(-2),
    )
    const depth = (moon: GravitySource, after: number) =>
      norm(
        sub(kepler(start, mu, after).position, relative(moon, current, began + after).position),
      ) - moon.soi
    for (const moon of moons) {
      const pace = norm(sub(state.velocity, relative(moon, frame, time).velocity)) + 100
      seconds = Math.min(seconds, Math.max(0.3 * depth(moon, 0), 0.05 * moon.soi) / pace)
    }
    const met = moons.find((moon) => depth(moon, seconds) < 0)
    if (met) {
      seconds = bisect((after) => depth(met, after) < 0, seconds)
      const at = relative(met, frame, time + seconds)
      const own = kepler(state, mu, seconds)
      state = {
        position: sub(own.position, at.position),
        velocity: sub(own.velocity, at.velocity),
      }
      frame = met
      visited.push(met.body.id)
    } else if (norm(kepler(state, mu, seconds).position) > frame.soi) {
      seconds = bisect((after) => norm(kepler(start, mu, after).position) > current.soi, seconds)
      const parent = sourceOf(tree, frame.body.parentId!)
      const at = relative(frame, parent, time + seconds)
      const own = kepler(state, mu, seconds)
      state = {
        position: add(own.position, at.position),
        velocity: add(own.velocity, at.velocity),
      }
      frame = parent
      visited.push(parent.body.id)
    } else state = kepler(state, mu, seconds)
    time += seconds
  }
  return { visited, periapsis: NaN, time: NaN, excess: NaN, lowest, burnLowest: burn.lowest }
}

function expectArrival(situation: Situation, plan: RoutePlan, via: readonly string[]) {
  const { ship, tree } = situation
  const track = follow(situation, plan)
  const target = sourceOf(tree, plan.targetId)
  const wanted = parkingRadius(target, terrain)!
  expect(track.visited).toEqual(via)
  expect(track.periapsis / wanted).toBeGreaterThan(0.98)
  expect(track.periapsis / wanted).toBeLessThan(1.02)
  expect(track.periapsis).toBeGreaterThan(floorRadius(target.body, terrain))
  expect(Math.abs(track.time - plan.arrival)).toBeLessThan(60)
  expect(Math.abs(track.excess - plan.excess)).toBeLessThan(0.1)
  const left = sourceOf(tree, ship.frameId).body
  expect(track.lowest).toBeGreaterThan(floorRadius(left, terrain))
  expect(track.burnLowest).toBeGreaterThan(hazardRadius(left, terrain))
}

function search(situation: Situation, target: string, budget = full): RoutePlan {
  const result = finish(searchDeparture(situation, target, budget))
  if (!result.ok) throw new Error(result.reason)
  return result.plan
}

function refusal(situation: Situation, target: string, budget = full) {
  const result = finish(searchDeparture(situation, target, budget))
  return result.ok ? 'accepted' : result.reason
}

const eccentric = (situation: Situation, e: number): Situation => ({
  ...situation,
  ship: { ...situation.ship, velocity: times(situation.ship.velocity, Math.sqrt(1 + e)) },
})

type Case = readonly [
  name: string,
  situation: () => Situation,
  via: readonly string[],
  deltaV: readonly [number, number],
  wait: number,
  flight: readonly [number, number],
]

// Expected speeds come from the coplanar two-body transfers, plus room for
// the tilt of the starting orbit.
const cases: readonly Case[] = [
  ['the start to the Moon', home, ['earth', 'moon'], [3050, 3300], 29, [2, 7]],
  ['the start to Mars', home, ['earth', 'sun', 'mars'], [3500, 4500], 806, [150, 350]],
  ['the start to Venus', home, ['earth', 'sun', 'venus'], [3300, 4200], 620, [80, 220]],
  [
    'a high orbit to the Moon',
    () => around('earth', 2e7, 20),
    ['earth', 'moon'],
    [1350, 1550],
    29,
    [2, 7],
  ],
  [
    'an ellipse to the Moon',
    () => eccentric(around('earth', 6e5, 10, 70), 0.3),
    ['earth', 'moon'],
    [1900, 3200],
    29,
    [2, 7],
  ],
  [
    'a stretched ellipse to the Moon',
    () => eccentric(around('earth', 6e5, 10, 70), 0.75),
    ['earth', 'moon'],
    [580, 2500],
    29,
    [2, 8],
  ],
  ['low lunar orbit home', () => around('moon', 1.04e5), ['moon', 'earth'], [750, 900], 29, [2, 7]],
  [
    'polar lunar orbit home',
    () => around('moon', 1.04e5, 0, 0),
    ['moon', 'earth'],
    [750, 950],
    29,
    [2, 7],
  ],
  [
    'a lunar ellipse home',
    () => eccentric(around('moon', 1.04e5, 30), 0.3),
    ['moon', 'earth'],
    [500, 900],
    29,
    [2, 7],
  ],
  ['Titan to Saturn', () => around('titan', 8e5), ['titan', 'saturn'], [2600, 3000], 17, [2, 5]],
  // A large moon, and the way out in the plane of its own path. Leaving its
  // sphere takes half a day and bends the path a long way.
  ['Charon to Pluto', () => around('charon', 3.64e4), ['charon', 'pluto'], [150, 220], 7, [1, 3]],
  [
    'Mars to Earth',
    () => around('mars', 3e5),
    ['mars', 'sun', 'earth'],
    [2000, 4000],
    806,
    [150, 400],
  ],
  [
    'Ganymede to Callisto',
    () => around('ganymede', 1.6e5),
    ['ganymede', 'jupiter', 'callisto'],
    [900, 1600],
    14,
    [3, 10],
  ],
  [
    'a wide Jupiter orbit to Europa',
    () => around('jupiter', 4.3e8),
    ['jupiter', 'europa'],
    [1000, 2500],
    8,
    [0.5, 3],
  ],
  [
    'a solar orbit to Earth',
    () => around('sun', 1.3e11, 7.25),
    ['sun', 'earth'],
    [500, 6000],
    806,
    [60, 400],
  ],
]

describe('searching for a departure', () => {
  // Opening flights at 1d4c8030 with the unpruned survey, vector RK4 and
  // full encounter checks. Compare the unrounded plan, not only its price.
  it.each([
    {
      target: 'moon',
      yields: 3390,
      departure: 21891433.878699817,
      arrival: 22335069.761748977,
      deltaV: { x: 777.9196423400954, y: -2537.7562567000696, z: -1578.2217496018081 },
      excess: 812.066478540889,
    },
    {
      target: 'mars',
      yields: 1401,
      departure: 40986495.93947469,
      arrival: 57548403.12536299,
      deltaV: { x: -3740.2091804961206, y: -715.1823806227393, z: 45.38517736947196 },
      excess: 3521.251070585779,
    },
    {
      target: 'venus',
      yields: 2509,
      departure: 31184962.53904802,
      arrival: 42996894.1465874,
      deltaV: { x: 2047.9010267589867, y: -2266.198829394574, z: -1689.051795197157 },
      excess: 4021.469985538336,
    },
  ])('keeps the stock $target plan and yield count', ({ target, yields, ...plan }) => {
    const start = home()
    const work = searchDeparture(start, target, available(start) - reserve - 50)
    let step = work.next()
    let count = 0
    while (!step.done) {
      if (++count % 17 === 0) start.tree.sample(count * day)
      step = work.next()
    }
    expect(count).toBe(yields)
    expect(step.value).toMatchObject({ ok: true, plan: { ...plan, targetId: target } })
  })

  it.each(cases)('flies from %s', (_, start, via, [least, most], wait, [quick, slow]) => {
    const situation = start()
    const plan = search(situation, via.at(-1)!)
    expectArrival(situation, plan, via)
    const size = norm(plan.deltaV)
    expect(plan).toMatchObject({ fromId: via[0], targetId: via.at(-1) })
    expect(size).toBeGreaterThan(least)
    expect(size).toBeLessThan(most)
    expect(plan.departure - situation.time).toBeLessThan(wait * day)
    expect((plan.arrival - plan.departure) / day).toBeGreaterThan(quick)
    expect((plan.arrival - plan.departure) / day).toBeLessThan(slow)
    const { ignition, duration } = ignitionOf(situation, plan.departure, size)
    expect(ignition - situation.time).toBeGreaterThan(lead)
    expect(plan.departure - situation.time).toBeGreaterThan(lead + duration / 2)
  })

  it('gives the same answer however it is sliced and whatever the tree shows', () => {
    const situation = home()
    const first = searchDeparture(situation, 'moon', full)
    const second = searchDeparture(home(), 'moon', full)
    let slices = 0
    let step = first.next()
    while (!step.done) {
      situation.tree.sample(slices * 1e5)
      slices++
      step = first.next()
    }
    expect(slices).toBeGreaterThan(500)
    expect(step.value).toEqual(finish(second))
  })

  it('counts the capture against the budget and says what is missing', () => {
    const situation = home()
    const plan = search(situation, 'moon')
    const target = sourceOf(situation.tree, 'moon')
    const { mu } = target.body
    const low = parkingRadius(target, terrain)!
    const peak = Math.sqrt(plan.excess ** 2 + (2 * mu) / low)
    const spent = norm(plan.deltaV) + peak - apsisSpeed(mu, low, 0.5 * target.soi)
    const reason = refusal(situation, 'moon', 3000)
    expect(reason).toMatch(/^Needs 3,\d\d0 m\/s · 3,000 available after margins$/)
    const needs = Number(reason.slice(6, 11).replace(',', ''))
    expect(needs).toBeLessThan(spent + 10)
    expect(needs).toBeGreaterThan(spent - 100)
    // A tight budget trades the date for the price instead of giving up.
    const tight = search(situation, 'moon', needs + 5)
    expectArrival(situation, tight, ['earth', 'moon'])
    expect(refusal(situation, 'jupiter', 5000)).toMatch(
      /^Needs \d,\d\d0 m\/s · 5,000 available after margins$/,
    )
    expect(refusal(situation, 'moon', 0)).toMatch(/ · 0 available after margins$/)
  })

  it('keeps the burn itself clear of the ground it leaves', () => {
    // Slow to climb out of a low orbit, and bound for a distant moon.
    const situation = around('enceladus', 22_000, 20, 140)
    const { departure, deltaV } = search(situation, 'titan')
    const { mu } = body('enceladus')
    const { ship, time } = situation
    const { lowest } = flyBurn(ship, time, mu, departure, deltaV, engineOf(situation))
    expect(lowest - hazardRadius(body('enceladus'), terrain)).toBeGreaterThan(4000)
  })

  it('refuses what one hop cannot reach', () => {
    const start = home()
    expect(refusal(start, 'sun')).toBe('Sun is not a destination')
    expect(refusal(start, 'earth')).toBe('Already at Earth')
    expect(refusal(start, 'europa')).toBe('Fly to Jupiter first')
    expect(refusal(around('moon', 1e5), 'mars')).toBe('Fly to Earth first')
    expect(refusal(around('moon', 1e5), 'titan')).toBe('Fly to Earth first')
    expect(refusal(around('jupiter', 4e8), 'titan')).toBe('Fly to Saturn first')
    expect(refusal(around('saturn', 4e8), 'mimas')).toBe('Mimas has no stable orbit')
    expect(refusal(start, 'phobos')).toBe('Phobos has no stable orbit')
    expect(refusal(start, 'vulcan')).toBe('Unknown destination')
  })

  it('refuses a start that is no parking orbit', () => {
    const start = home()
    const { ship } = start
    const faster = (scale: number): Situation => ({
      ...start,
      ship: { ...ship, velocity: times(ship.velocity, scale) },
    })
    expect(refusal({ ...start, ship: { ...ship, landed: true } }, 'moon')).toBe('Take off first')
    expect(refusal(faster(1.5), 'moon')).toBe('Path leaves Earth · use Fly to Earth first')
    expect(refusal(faster(0), 'moon')).toBe('Enter orbit first')
    expect(refusal(faster(0.9), 'moon')).toBe('Raise the orbit first')
    expect(refusal(faster(1.39), 'moon')).toBe('Circularize first')
    // Above the datum but not above the hills, it would not survive the wait.
    const moon = around('moon', 1e5)
    const low = { ...moon.ship, velocity: times(moon.ship.velocity, 0.986) }
    expect(refusal({ ...moon, ship: low }, 'earth')).toBe('Raise the orbit first')
  })
})

describe('refining a departure', () => {
  const routes: readonly [string, () => Situation, readonly string[]][] = [
    ['to the Moon', home, ['earth', 'moon']],
    ['to Mars', home, ['earth', 'sun', 'mars']],
    ['home from the Moon', () => around('moon', 1.04e5, 0, 0), ['moon', 'earth']],
    ['between moons', () => around('ganymede', 1.6e5), ['ganymede', 'jupiter', 'europa']],
    ['from an ellipse', () => eccentric(around('earth', 6e5, 10, 70), 0.6), ['earth', 'moon']],
  ]

  describe.each(routes)('%s', (_, start, via) => {
    let situation: Situation
    let plan: RoutePlan
    let ignition: number
    beforeAll(() => {
      situation = start()
      plan = search(situation, via.at(-1)!)
      ignition = ignitionOf(situation, plan.departure, norm(plan.deltaV)).ignition
    })

    it.each([
      ['on schedule', 0, 0],
      ['a few seconds ahead', 6, 0],
      ['a few seconds behind', -6, 0.2],
      ['most of a minute behind', -50, -0.5],
    ])('aims again just before ignition, %s', (_, slip, push) => {
      const now = later(situation, ignition - 90, slip, push)
      const once = finish(refineDeparture(now, plan))!
      expectArrival(now, once, via)
      const size = norm(once.deltaV)
      expect(ignitionOf(now, once.departure, size).ignition - now.time).toBeGreaterThanOrEqual(lead)
      expect(Math.abs(once.departure - plan.departure)).toBeLessThan(70)
      expect(Math.abs(once.arrival - plan.arrival)).toBeLessThan(60)
      expect(size).toBeLessThan(1.02 * norm(plan.deltaV))
      let again = once
      for (let i = 0; i < 3; i++) again = finish(refineDeparture(now, again))!
      expect(Math.abs(again.departure - once.departure)).toBeLessThan(0.5)
      expect(norm(sub(again.deltaV, once.deltaV))).toBeLessThan(0.5)
    })

    it('follows a phase that drifted by many minutes', () => {
      const now = later(situation, plan.departure - 9000, -1100)
      const next = finish(refineDeparture(now, plan))!
      expectArrival(now, next, via)
      expect(Math.abs(next.departure - plan.departure - 1100)).toBeLessThan(30)
      expect(norm(next.deltaV)).toBeLessThan(1.01 * norm(plan.deltaV))
    })

    it('takes the next revolution after a missed ignition', () => {
      const now = later(situation, plan.departure + 60)
      const next = finish(refineDeparture(now, plan))!
      const { period } = conic(now.ship, body(now.ship.frameId).mu)
      expectArrival(now, next, via)
      expect(next.departure).toBeGreaterThan(now.time + lead)
      expect(next.departure - plan.departure).toBeLessThan(1.1 * period!)
      expect(norm(next.deltaV)).toBeLessThan(1.05 * norm(plan.deltaV))
    })
  })

  it('gives up once the orbit or the primary is another', () => {
    const situation = home()
    const plan = search(situation, 'moon')
    const { ship } = situation
    const lost = { ...ship, velocity: times(ship.velocity, 1.5) }
    expect(finish(refineDeparture({ ...situation, ship: lost }, plan))).toBeNull()
    expect(finish(refineDeparture(around('mars', 4e5), plan))).toBeNull()
  })
})

describe('departure geometry', () => {
  const mu = body('earth').mu

  it('proves a clear lunar approach but never skips an earlier pass between distant endpoints', () => {
    const course = plot(home(), 'moon')
    if (typeof course === 'string') throw Error(course)
    const { home: primary, to } = course
    const { time: from, state } = translunar(arrivalTime + 6 * day, 4 * day)
    const orbit = conic(state, mu)
    const entry = passage(state, from, primary, to, from + 4 * day)
    expect(entry.entered).toBe(true)
    const clear = (until: number) =>
      clearBefore(course, { state, from, until, primary }, orbit, until - 0.05 * (until - from))
    expect(clear(entry.time)).toBe(true)
    expect(clear(from + (entry.time - from) / 0.95)).toBe(false)
    const after = from + 6 * day
    for (const time of [from, after]) {
      const ship = kepler(state, mu, time - from)
      expect(norm(sub(ship.position, course.goal(time).position))).toBeGreaterThan(nearby(to))
    }
    expect(clear(after)).toBe(false)
    expect(clear(from + orbit.period! * 2)).toBe(false)
  })

  it.each([0, 0.25, 0.6])('times every place on an orbit with e = %d', (e) => {
    const { ship } = eccentric(around('earth', 5e5, 15, 60), e)
    const start = kepler(ship, mu, 1234)
    const orbit = parking(start, mu)!
    for (let angle = -3; angle < 3; angle += 0.7) {
      const there = orbit.state(angle)
      const coast = kepler(start, mu, orbit.delay(angle))
      expect(norm(sub(there.position, coast.position))).toBeLessThan(100)
      expect(norm(sub(there.velocity, coast.velocity))).toBeLessThan(0.1)
      const error = orbit.angleOf(there.position) - angle
      expect(Math.atan2(Math.sin(error), Math.cos(error))).toBeCloseTo(0, 9)
    }
  })

  it('escapes along the wanted asymptote', () => {
    const excess = { x: 2100, y: -900, z: 700 }
    const position = { x: -5e6, y: 4.5e6, z: 1e6 }
    const velocity = escapeVelocity(position, excess, mu)!
    expect(norm(sub(asymptote({ position, velocity }, mu)!, excess))).toBeLessThan(1e-6)
    const far = kepler({ position, velocity }, mu, 5e9)
    expect(norm(sub(far.velocity, excess)) / norm(excess)).toBeLessThan(1e-3)
    expect(inner(unit(far.position), unit(excess))).toBeGreaterThan(0.999999)
    expect(escapeVelocity(position, times(position, -1e-3), mu)).toBeNull()
  })

  it('falls to a periapsis on time, also past the highest point', () => {
    for (const seconds of [1e5, 3e5, 4.3e5, 7e5]) {
      const path = fallWithin(mu, 3.8e8, 6.6e6, 7e8, seconds)!
      const state = {
        position: { x: 3.8e8, y: 0, z: 0 },
        velocity: { x: path.radial, y: path.tangential, z: 0 },
      }
      const low = kepler(state, mu, seconds)
      expect(norm(low.position) / 6.6e6).toBeCloseTo(1, 6)
    }
    expect(fallWithin(mu, 3.8e8, 6.6e6, 7e8, 1e8)).toBeNull()
  })

  it('reports every moon that the cruise would run into', () => {
    const situation = around('jupiter', 4.3e8)
    const course = plot(situation, 'callisto')
    if (typeof course === 'string') throw new Error(course)
    let hits = 0
    let clear = 0
    for (let i = 0; i < 48; i++) {
      const departure = situation.time + 4000 + i * 0.16 * day
      const flight = finish(fly(course, departure, departure + 4.4 * day, 0))
      if (!flight) continue
      const obstacle = finish(obstruction(course, flight))
      const { visited } = follow(situation, {
        hop: 'child',
        fromId: 'jupiter',
        targetId: 'callisto',
        departure,
        deltaV: flight.deltaV,
        arrival: flight.arrival,
        excess: flight.excess,
      })
      if (!obstacle) {
        clear++
        expect(visited).toEqual(['jupiter', 'callisto'])
      } else if (visited[1] !== 'callisto') {
        hits++
        expect(obstacle.body.id).toBe(visited[1])
      }
    }
    expect(clear).toBeGreaterThan(5)
    expect(hits).toBeGreaterThan(0)
  })

  it('sees a moon come by hundreds of days into a wait', () => {
    for (const [from, id, to, days] of [
      ['jupiter', 'europa', 'saturn', 240],
      ['saturn', 'tethys', 'uranus', 137],
    ] as const) {
      const time = 21_000_000
      const start = { ...around(from, 1e7), time }
      const { tree } = start
      const moon = sourceOf(tree, id)
      // Opposite the moon, in its plane and a little below its orbit.
      const there = bodyState(tree, id, from, time)
      const out = times(unit(there.position), -1)
      const r = moon.body.orbit!.periapsis - moon.soi
      const ahead = unit(cross(cross(there.position, there.velocity), out))
      const velocity = times(ahead, Math.sqrt(body(from).mu / r))
      const ship = { ...start.ship, position: times(out, r), velocity }
      const course = plot({ ...start, ship }, to)
      if (typeof course === 'string') throw Error(course)
      const passing = (wait: number) =>
        finish(obstruction(course, { departure: time + wait * day, path: [] }))
      expect(passing(400)).toMatchObject({ body: { id }, pause: null })
      expect(passing(0.4 * days)).toBeNull()
    }
  })
})
