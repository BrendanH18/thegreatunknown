import { expect, it } from 'vitest'
import type {
  Apsis,
  AutopilotLeg,
  AutopilotProgram,
  AutopilotQuote,
  Propulsion,
  Ship,
  Situation,
  State,
  StepResult,
  Vec3,
} from '../core/contracts'
import { createRandom } from '../core/random'
import { arrive } from '../flight/arrival'
import { flightSurface } from '../flight/journeyOrbit'
import { createEphemeris, createOrbitStepper } from '../physics'
import { apsisSpeed, conic, kepler, nextPeriapsis } from '../physics/kepler'
import { add, cross, inner, norm, sub, times, unit, vec } from '../physics/vectors'
import { createPilot, createShip } from '../ship'
import { burnVector } from '../ship/burn'
import { createBurnGuidance } from '../ship/guidance'
import { solarSystem } from '../universe'
import { flyBurn } from './finiteBurn'
import { brisk, engineOf } from './legs'
import { createOrbital, type OrbitalRequest } from './orbital'
import { bodyState, ceilingRadius, floorRadius } from './orbits'

const system = solarSystem()
const { lead } = brisk
const tree = createEphemeris(system)
const terrain = flightSurface(1)
const start = 21_074_220
const bodyOf = (id: string) => tree.sources.find(({ body }) => body.id === id)!.body

/** An orbit by its apsides in km of altitude. Turn is the angle past periapsis. */
function orbiting(id: string, low: number, high: number, turn = 0, tilt = 0.5): Ship {
  const { radius, mu } = bodyOf(id)
  const q = radius + low * 1e3
  const a = (q + radius + high * 1e3) / 2
  const across = unit(vec(0, Math.cos(tilt), Math.sin(tilt)))
  const state = { position: vec(q), velocity: times(across, Math.sqrt(mu * (2 / q - 1 / a))) }
  const seconds = (turn / (2 * Math.PI)) * 2 * Math.PI * Math.sqrt(a ** 3 / mu)
  return createShip(id, kepler(state, mu, seconds))
}

function at(ship: Ship, level = 0, time = start): Situation {
  return { time, ship, level, nodes: [], tree, terrain }
}

function drain<T>(run: Generator<void, T, void>, between?: () => void) {
  for (;;) {
    const { done, value } = run.next()
    if (done) return value
    between?.()
  }
}

interface Flown {
  readonly quote: AutopilotQuote
  readonly outcome: string
  readonly state: State
  readonly time: number
  readonly burns: { label: string; size: number; time: number }[]
  readonly spent: number
  readonly coasts: number
}

/** The whole closed loop around a point mass. Steering burns a little fuel
 * before each ignition, and noise stands in for what the planner ignores. */
function fly(program: AutopilotProgram, first: Situation, noise = 0): Flown {
  const result = drain(program.quote(first))
  if (!result.ok) throw new Error(result.reason)
  const random = createRandom(5)
  const { mu } = bodyOf(first.ship.frameId)
  const ship = structuredClone(first.ship) as Ship
  let { time } = first
  const burns: Flown['burns'] = []
  let coasts = 0
  let spent = 0
  const jolt = (v: Vec3) => {
    const kick = vec(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5)
    return add(v, kick, noise)
  }
  for (let i = 0; i < 60; i++) {
    const situation = { ...first, time, ship: structuredClone(ship) }
    const leg = drain(program.next(situation))
    if (leg.kind === 'coast') {
      expect(leg.until).toBeGreaterThan(time)
      const end = kepler(ship, mu, leg.until - time)
      ship.position = end.position
      ship.velocity = jolt(end.velocity)
      time = leg.until
      coasts++
    } else if (leg.kind === 'burn') {
      const deltaV = burnVector(leg.node, leg.before)
      ship.fuel -= 3
      const engine = engineOf({ ...situation, ship })
      const end = flyBurn(ship, time, mu, leg.node.time, deltaV, engine)
      const duration = ((engine.mass - end.mass) * engine.exhaust) / engine.thrust
      expect(end.time - duration - time).toBeGreaterThan(lead - 1)
      ship.position = end.state.position
      ship.velocity = jolt(end.state.velocity)
      ship.fuel = end.mass - ship.dryMass
      expect(ship.fuel).toBeGreaterThan(0)
      time = end.time
      spent += norm(deltaV)
      burns.push({ label: leg.label, size: norm(deltaV), time: leg.node.time })
    } else {
      const outcome = leg.kind === 'done' ? leg.message : leg.kind === 'stop' ? leg.reason : ''
      return { quote: result.quote, outcome, state: ship, time, burns, spent, coasts }
    }
  }
  throw new Error('The program never finished')
}

const create = (request: OrbitalRequest) => createOrbital(request, system.bodies)
const climbTo = (km: number) => create({ program: 'altitude', altitude: km * 1e3 })
const roundAt = (at: Apsis) => create({ program: 'circularize', at })
const turnTo = (targetId: string | null) => create({ program: 'plane', targetId })
const coastTo = (to: Apsis) => create({ program: 'coast', to })

function refusal(program: AutopilotProgram, situation: Situation) {
  const result = drain(program.quote(situation))
  const leg = drain(program.next(situation))
  if (result.ok) throw new Error('Expected a refusal')
  // The program itself must agree with the dialog.
  expect(leg.kind).toBe(result.reason.startsWith('Already there') ? 'done' : 'stop')
  if (leg.kind === 'stop') expect(leg.reason).toBe(result.reason)
  return result.reason
}

function shape({ state }: Pick<Flown, 'state'>, id: string) {
  const orbit = conic(state, bodyOf(id).mu)
  const { radius } = bodyOf(id)
  return { ...orbit, low: orbit.periapsis - radius, high: orbit.apoapsis! - radius, radius }
}

/** The flight must cost and take what the dialog promised. */
function kept({ quote, spent, time, burns }: Flown) {
  expect(Math.abs(quote.deltaV - spent)).toBeLessThan(0.03 * spent + 3)
  expect(Math.abs(quote.arrival - time)).toBeLessThan(0.01 * (time - start) + 5)
  expect(quote.legs.reduce((sum, leg) => sum + leg.deltaV, 0)).toBeCloseTo(quote.deltaV, 9)
  // Asked again shortly before ignition, it must not slip to another turn.
  burns.forEach((burn, i) => {
    expect(burn.label).toBe(quote.legs[i]!.label)
    expect(Math.abs(burn.time - quote.legs[i]!.time!)).toBeLessThan(0.01 * (time - start) + 5)
  })
}

it.each([
  ['earth', 400, 400, 1, 405],
  ['earth', 400, 400, 1, 800],
  ['earth', 400, 400, 1, 35_786],
  ['earth', 400, 400, 1, 200_000],
  ['earth', 35_786, 35_786, 1, 400],
  ['earth', 200_000, 200_000, 1, 300],
  ['earth', 500, 520, 2, 505],
  ['earth', 800, 5000, 2, 2000],
  // Starting at and just past both apsides.
  ['earth', 300, 35_786, 0, 1000],
  ['earth', 300, 35_786, 0.01, 35_786],
  ['earth', 300, 35_786, Math.PI, 300],
  ['earth', 300, 35_786, Math.PI + 0.01, 100_000],
  // Still climbing on a path that falls back into the air.
  ['earth', 50, 600, 2, 200],
  ['moon', 50, 50, 0, 2000],
  ['moon', 2000, 9000, 2, 100],
  ['mars', 300, 300, 1, 17_000],
  ['mars', 250, 33_000, 2, 300],
  ['jupiter', 1000, 45_000, 3, 5000],
  ['hyperion', 40, 40, 1, 200],
] as const)('changes %s %i × %i km at %d rad to %i km', (id, low, high, turn, goal) => {
  const situation = at(orbiting(id, low, high, turn))
  const exact = fly(climbTo(goal), situation)
  kept(exact)
  expect(exact.burns.length).toBeLessThanOrEqual(2)
  for (const flown of [exact, fly(climbTo(goal), situation, 0.02)]) {
    const end = shape(flown, id)
    expect(flown.outcome).toMatch(/^Circular orbit at /)
    const radius = end.radius + goal * 1e3
    expect(Math.abs(end.low - goal * 1e3) / radius).toBeLessThan(0.002)
    expect(Math.abs(end.high - goal * 1e3) / radius).toBeLessThan(0.002)
    expect(flown.burns.length).toBeLessThanOrEqual(4)
  }
  // Two impulses from the better apsis, as in any textbook.
  const { radius, mu } = bodyOf(id)
  const [q, Q, r] = [low, high, goal].map((km) => radius + km * 1e3) as [number, number, number]
  const from = (a: number, b: number) =>
    Math.abs(apsisSpeed(mu, a, r) - apsisSpeed(mu, a, b)) +
    Math.abs(Math.sqrt(mu / r) - apsisSpeed(mu, r, a))
  const ideal = low < 100 ? from(Q, q) : Math.min(from(q, Q), from(Q, q))
  expect(exact.spent).toBeLessThan(1.03 * ideal + 3)
  expect(exact.spent).toBeGreaterThan(0.98 * ideal - 1)
})

// Past apoapsis on a path into air or ground, the next one comes too late.
it.each([
  [roundAt('apoapsis'), orbiting('earth', 8, 400, 3.3), 'Circularize now', 390, 400],
  [climbTo(400), orbiting('earth', 8, 400, 3.3), 'Raise orbit', 400, 400],
  [climbTo(1000), orbiting('earth', 8, 400, 4), 'Raise orbit', 1000, 1000],
  [climbTo(200), orbiting('earth', 8, 400, 3.3), 'Raise orbit', 200, 200],
  [roundAt('apoapsis'), orbiting('moon', -100, 150, 3.5), 'Circularize now', 100, 150],
] as const)(
  '%# burns at once to leave a path that comes down',
  (program, ship, label, low, high) => {
    const flown = fly(program, at(ship))
    kept(flown)
    expect(flown.burns[0]!.label).toBe(label)
    expect(flown.burns[0]!.time - start).toBeLessThan(300)
    const end = shape(flown, ship.frameId)
    expect(end.low).toBeGreaterThan(low * 1e3 - 2000)
    expect(end.high).toBeLessThan(high * 1e3 + 2000)
  },
)

it.each([
  ['earth', 400, 35_786, 0, 'periapsis'],
  ['earth', 400, 35_786, 0.01, 'periapsis'],
  ['earth', 400, 35_786, Math.PI, 'apoapsis'],
  ['earth', 100, 35_786, 0.3, 'apoapsis'],
  ['earth', 400, 407, 1, 'apoapsis'],
  ['moon', 30, 20_000, 1, 'periapsis'],
  ['mars', 200, 20_000, 1, 'apoapsis'],
  ['jupiter', 1000, 45_000, 1, 'apoapsis'],
] as const)('rounds out %s %i × %i km at %d rad at %s', (id, low, high, turn, place) => {
  const situation = at(orbiting(id, low, high, turn))
  const goal = (place === 'periapsis' ? low : high) * 1e3
  for (const noise of [0, 0.02]) {
    const flown = fly(roundAt(place), situation, noise)
    const end = shape(flown, id)
    expect(end.eccentricity).toBeLessThan(1e-3)
    expect(Math.abs(end.low - goal) / end.radius).toBeLessThan(0.002)
    expect(flown.burns.length).toBe(1)
    expect(flown.burns[0]!.label).toBe('Circularize at ' + place)
    kept(flown)
  }
})

it('brakes from an escape into a circle only while periapsis is far enough ahead', () => {
  const low = { position: vec(6.8e6), velocity: vec(0, 11_500, 300) }
  const passing = (seconds: number) =>
    at(createShip('earth', kepler(low, bodyOf('earth').mu, seconds)))
  // 3.9 km/s over 290 s. The impulse at periapsis alone would leave an ellipse.
  const flown = fly(roundAt('periapsis'), passing(-3000))
  kept(flown)
  expect(shape(flown, 'earth').eccentricity).toBeLessThan(1e-4)
  expect(refusal(roundAt('periapsis'), passing(-200))).toBe(
    'Too close to periapsis to turn in time',
  )
  expect(refusal(roundAt('periapsis'), passing(60))).toBe('Periapsis is already behind')
  expect(refusal(roundAt('apoapsis'), passing(-3000))).toBe('No apoapsis on an escape path')
  expect(refusal(climbTo(800), passing(-3000))).toBe('Path leaves Earth · use Fly to Earth first')
})

it.each([
  ['earth', 400, 35_786, 0.5, 'moon'],
  ['earth', 400, 35_786, 0.5, null],
  ['earth', 20_000, 20_000, 1.5, 'moon'],
  ['earth', 20_000, 20_000, 3, 'moon'],
  ['moon', 100, 100, 0.5, null],
  ['mars', 300, 300, 0.2, 'deimos'],
  ['jupiter', 2000, 30_000, 0.1, 'io'],
  ['venus', 300, 300, 0.1, null],
] as const)('turns %s %i × %i km tilted %d into the plane of %s', (id, low, high, tilt, target) => {
  const situation = at(orbiting(id, low, high, 1, tilt))
  const flown = fly(turnTo(target), situation, 0.01)
  kept(flown)
  const before = conic(situation.ship, bodyOf(id).mu)
  const end = shape(flown, id)
  const path = target && bodyState(tree, target, id, start)
  const axis = path ? unit(cross(path.position, path.velocity)) : bodyOf(id).pole
  const turned = Math.abs(inner(axis, end.normal))
  expect(turned).toBeGreaterThan(Math.cos((0.1 * Math.PI) / 180))
  expect(flown.burns.length).toBe(1)
  // Never through more than a right angle, and with the same speed and shape.
  expect(inner(before.normal, end.normal)).toBeGreaterThan(0)
  expect(Math.abs(end.low - low * 1e3) / end.radius).toBeLessThan(0.002)
  expect(Math.abs(end.high - high * 1e3) / (end.radius + high * 1e3)).toBeLessThan(0.002)
  expect(flown.outcome.includes('retrograde')).toBe(tilt === 3 || id === 'venus')
  // The node farther out is the slower and cheaper one.
  const angle = Math.acos(Math.abs(inner(axis, before.normal)))
  const across = norm(cross(situation.ship.position, situation.ship.velocity))
  const node = unit(cross(axis, before.normal))
  const p = before.periapsis * (1 + before.eccentricity)
  const far = p / (1 - before.eccentricity * Math.abs(inner(node, before.apse)))
  const ideal = ((2 * across) / far) * Math.sin(angle / 2)
  expect(flown.spent / ideal).toBeGreaterThan(0.99)
  expect(flown.spent / ideal).toBeLessThan(1.03)
})

it.each([
  ['earth', 400, 35_786, 0, 'periapsis', 1],
  ['earth', 400, 35_786, 0.01, 'periapsis', 1],
  ['earth', 400, 35_786, 1, 'apoapsis', 0.5],
  ['moon', -100, 400, 1, 'apoapsis', 0.5],
  ['jupiter', 1000, 45_000, 4, 'periapsis', 0.5],
] as const)(
  'coasts %s %i × %i km at %d rad to %s and stops there',
  (id, low, high, turn, to, most) => {
    const situation = at(orbiting(id, low, high, turn))
    const flown = fly(coastTo(to), situation)
    const { mu, radius } = bodyOf(id)
    const { period } = conic(situation.ship, mu)
    expect(flown.burns).toEqual([])
    expect(flown.quote.deltaV).toBe(0)
    expect(Math.abs(flown.time - flown.quote.arrival)).toBeLessThan(1)
    expect(flown.time - start).toBeLessThan(most * period! + 1)
    expect(flown.time - start).toBeGreaterThan(10)
    const altitude = norm(flown.state.position) - radius
    expect(Math.abs(altitude / 1e3 - (to === 'periapsis' ? low : high))).toBeLessThan(1)
    expect(flown.outcome).toBe(flown.quote.summary)
  },
)

it('follows an apsis that moves during the coast instead of waiting another turn', () => {
  const situation = at(orbiting('earth', 400, 35_786, 1))
  const { mu } = bodyOf('earth')
  const program = coastTo('apoapsis')
  const first = drain(program.next(situation))
  if (first.kind !== 'coast') throw new Error('Expected a coast')
  const ship = structuredClone(situation.ship) as Ship
  Object.assign(ship, kepler(ship, mu, first.until - start))
  ship.velocity = add(ship.velocity, unit(ship.position), 10)
  const second = drain(program.next({ ...situation, ship, time: first.until }))
  if (second.kind !== 'coast') throw new Error('Expected a coast')
  expect(second.until - first.until).toBeGreaterThan(5)
  expect(second.until - first.until).toBeLessThan(200)
  Object.assign(ship, kepler(ship, mu, second.until - first.until))
  expect(drain(program.next({ ...situation, ship, time: second.until })).kind).toBe('done')
})

it.each([
  [climbTo(100), orbiting('earth', 400, 400), 'Lowest safe orbit is 140 km'],
  [climbTo(600_000), orbiting('earth', 400, 400), 'Highest safe orbit is 455,952 km'],
  [climbTo(300_000), orbiting('earth', 400, 400), 'Moon orbits too close to that height'],
  [climbTo(6000), orbiting('mars', 300, 300), 'Phobos orbits too close to that height'],
  [climbTo(10), orbiting('phobos', 5, 5), 'No stable orbit around Phobos'],
  [climbTo(400), orbiting('earth', 400, 400), 'Already there · circular orbit at 400 km'],
  [climbTo(600), orbiting('earth', 50, 600, 5.7), 'Path meets the atmosphere first'],
  [roundAt('apoapsis'), orbiting('earth', 50, 600, 5.5), 'Path meets the atmosphere first'],
  [roundAt('periapsis'), orbiting('earth', 50, 600), 'Lowest safe orbit is 140 km'],
  [roundAt('apoapsis'), orbiting('earth', 400, 600_000), 'Highest safe orbit is 455,952 km'],
  [roundAt('apoapsis'), orbiting('moon', 90, 90), 'Already there · circular orbit at 90 km'],
  [turnTo('mars'), orbiting('earth', 400, 400), 'Mars does not orbit Earth'],
  [turnTo('earth'), orbiting('moon', 100, 100), 'Earth does not orbit Moon'],
  [turnTo('moon'), orbiting('moon', 100, 100), 'Moon does not orbit Moon'],
  [turnTo(null), orbiting('earth', -500, 400, 4), 'Raise the orbit first'],
  [coastTo('apoapsis'), orbiting('earth', 400, 400), 'A circular orbit has no apsides'],
  [coastTo('apoapsis'), orbiting('earth', 400, 1e6), 'Path leaves Earth first'],
  [coastTo('periapsis'), orbiting('earth', 400, 1e6, 1), 'Path leaves Earth first'],
  [coastTo('periapsis'), orbiting('moon', -100, 400, 4), 'Path meets the ground first'],
  [coastTo('apoapsis'), orbiting('earth', 50, 600, 4), 'Path meets the atmosphere first'],
] as const)('%# says why not: %o', (program, ship, reason) => {
  expect(refusal(program, at(ship))).toBe(reason)
})

it('refuses a hovering, falling or landed ship without a fault', () => {
  const { radius } = bodyOf('moon')
  const hover = (velocity: Vec3) => createShip('moon', { position: vec(radius + 2e4), velocity })
  for (const make of [() => climbTo(100), () => roundAt('periapsis'), () => turnTo(null)]) {
    expect(refusal(make(), at(hover(vec())))).toBe('Not in orbit · no sideways speed')
    expect(refusal(make(), at(hover(vec(-30))))).toBe('Not in orbit · no sideways speed')
    expect(refusal(make(), at({ ...hover(vec(0, 1500)), landed: true }))).toBe('On the ground')
    expect(refusal(make(), at(hover(vec(0, 0.5))))).not.toBe('')
  }
  expect(refusal(roundAt('apoapsis'), at(hover(vec(0, 900))))).toBe('Path meets the ground first')
  const low = createShip('moon', { position: vec(radius + 250), velocity: vec(0, 4.6) })
  expect(refusal(climbTo(100), at(low))).toBe('Not in orbit · climb to orbit first')
  expect(refusal(coastTo('periapsis'), at(hover(vec())))).toBe('Not in orbit · no sideways speed')
})

it('counts the whole program and its margin against the tank', () => {
  const ship = orbiting('earth', 400, 400, 1)
  const full = drain(climbTo(35_786).quote(at(ship)))
  if (!full.ok) throw new Error(full.reason)
  const { deltaV } = full.quote
  const fuelFor = (speed: number) => 6000 * Math.expm1(speed / (450 * 9.80665))
  // The same fuel goes further in a lighter ship, so only the arc changes.
  ship.fuel = fuelFor(3870)
  expect(refusal(climbTo(35_786), at(ship))).toMatch(/^Needs 3,\d{3} m\/s of Δv · 3,870 m\/s left$/)
  ship.fuel = fuelFor(deltaV + 5)
  const flown = fly(climbTo(35_786), at(ship))
  expect(flown.outcome).toBe('Circular orbit at 35,786 km')
  ship.fuel = 0
  expect(refusal(climbTo(800), at(ship))).toMatch(/ · 0 m\/s left$/)
  // Far beyond any tank there is no burn to solve, only a number to show.
  const fast = { position: vec(7.5e7), velocity: vec(0, 70_000) }
  const escape = createShip('jupiter', kepler(fast, bodyOf('jupiter').mu, -3000))
  expect(refusal(roundAt('periapsis'), at(escape))).toMatch(/^Needs 29,\d{3} m\/s of Δv · /)
  expect(refusal(turnTo('miranda'), at(orbiting('uranus', 1000, 1000, 1, 0)))).toMatch(
    /^Needs \d\d,\d{3} m\/s of Δv · 6,118 m\/s left$/,
  )
})

it('keeps its turn when a disturbed apsis comes too early to align for', () => {
  const situation = at(orbiting('titan', 16_041, 16_122, 4.7, 0.1))
  const program = roundAt('periapsis')
  const first = drain(program.next(situation))
  if (first.kind !== 'coast') throw new Error('Expected a coast')
  const { mu } = bodyOf('titan')
  const there = kepler(situation.ship, mu, first.until - start)
  let early = 0
  // The stronger the climb, the sooner periapsis comes or the longer it is past.
  for (const kick of [0.001, 0.002, 0.003, 0.004, 0.005, 0.03]) {
    const velocity = add(there.velocity, unit(there.position), kick)
    const ship = createShip('titan', { position: there.position, velocity })
    const { period } = conic(ship, mu)
    const wait = nextPeriapsis(conic(ship, mu))!
    if (wait < lead) early++
    const again = roundAt('periapsis')
    drain(again.next(situation))
    const second = drain(again.next({ ...situation, ship, time: first.until }))
    if (second.kind !== 'burn') throw new Error('Expected a burn')
    expect(second.node.time - first.until).toBeGreaterThan(lead)
    expect(second.node.time - first.until).toBeLessThan(0.01 * period!)
  }
  expect(early).toBeGreaterThan(0)
})

it('gives full notice for a burn as soon as possible and flies it from any engine level', () => {
  for (const level of [0, 3]) {
    const situation = at(orbiting('earth', 400, 400, 2), level)
    const leg = drain(climbTo(35_786).next(situation))
    if (leg.kind !== 'burn') throw new Error('Expected a burn')
    const { mass, exhaust, thrust } = engineOf(situation)
    const size = norm(burnVector(leg.node, leg.before))
    const longest = (mass * exhaust * -Math.expm1(-size / exhaust)) / thrust
    const wait = leg.node.time - start
    expect(wait).toBeGreaterThan(lead + longest / 2)
    expect(wait).toBeLessThan(lead + longest / 2 + 60)
    const end = shape(fly(climbTo(35_786), situation), 'earth')
    expect(end.high / 1e3).toBeCloseTo(35_786, -1)
  }
})

it('starts later when a moon would be in the way of the first chance', () => {
  const ship = orbiting('earth', 400, 400, 1)
  const { mu } = bodyOf('earth')
  const rate = Math.sqrt(mu / 6e7) / 6e7
  // A small moon halfway up, in the plane of the transfer.
  const quoteWith = (meanAnomaly: number) => {
    const { mass, orbit, ...rest } = bodyOf('moon')
    const halfway = {
      periapsis: 6e7,
      eccentricity: 0,
      inclination: 0.5,
      ascendingNode: 0,
      argumentOfPeriapsis: 0,
      epoch: start,
      meanAnomaly,
    }
    const small = { ...rest, mass: mass / 1000, mu: rest.mu / 1000, orbit: orbit && halfway }
    const bodies = system.bodies.map((body) => (body.id === 'moon' ? small : body))
    const sky = createEphemeris({ ...system, bodies })
    const program = createOrbital({ program: 'altitude', altitude: 1e8 }, bodies)
    const result = drain(program.quote({ ...at(ship), tree: sky }))
    if (!result.ok) throw new Error(result.reason)
    const [first, second] = result.quote.legs
    const ignited = first!.time!
    const away = kepler(ship, mu, ignited - start)
    const push = times(unit(away.velocity), first!.deltaV)
    const { state, time } = flyBurn(away, ignited, mu, ignited, push, engineOf(at(ship)))
    const { soi } = sky.sources.find(({ body }) => body.id === 'moon')!
    let gap = Infinity
    let crossing = NaN
    for (let t = time; t < second!.time!; t += 30) {
      const { position } = kepler(state, mu, t - time)
      const moon = bodyState(sky, 'moon', 'earth', t)
      gap = Math.min(gap, norm(sub(position, moon.position)) / soi)
      // Where the moon must have started in order to be met here.
      if (Number.isNaN(crossing) && norm(position) > 6e7)
        crossing =
          Math.atan2(Math.hypot(position.y, position.z) * Math.sign(position.y), position.x) -
          rate * (t - start)
    }
    return { time: ignited, gap, crossing }
  }
  const free = quoteWith(0)
  expect(free.gap).toBeGreaterThan(1.25)
  for (const offset of [-0.3, -0.005, 0, 0.005, 0.3]) {
    const { time, gap } = quoteWith(free.crossing + offset)
    expect(gap).toBeGreaterThan(1.24)
    if (Math.abs(offset) > 0.1) expect(time).toBeCloseTo(free.time, 6)
    else expect(time).toBeGreaterThan(free.time + 300)
  }
})

it('refuses to coast into a moon on the way', () => {
  const { mu } = bodyOf('earth')
  const there = bodyState(tree, 'moon', 'earth', start + 4e5)
  const ahead = unit(cross(unit(cross(there.position, there.velocity)), there.position))
  const far = norm(there.position)
  const apoapsis = {
    position: there.position,
    velocity: times(ahead, apsisSpeed(mu, far, 6.8e6)),
  }
  const ship = createShip('earth', kepler(apoapsis, mu, -4e5))
  expect(refusal(coastTo('apoapsis'), at(ship))).toBe('Path passes too close to Moon')
})

it('gives up honestly when its burns have no effect or the primary changes', () => {
  const situation = at(orbiting('earth', 400, 400, 1))
  const program = climbTo(800)
  let burns = 0
  let end: AutopilotLeg | null = null
  for (let i = 0; i < 20 && end?.kind !== 'stop'; i++) {
    end = drain(program.next({ ...situation, time: start + i * 600 }))
    if (end.kind === 'burn') burns++
  }
  expect(end).toEqual({ kind: 'stop', reason: 'Orbit did not settle after 6 burns' })
  expect(burns).toBe(6)
  for (const strayed of [climbTo(800), coastTo('apoapsis')]) {
    drain(strayed.next(at(orbiting('earth', 400, 900))))
    const leg = drain(strayed.next(at(orbiting('moon', 100, 900))))
    expect(leg.kind).toBe('stop')
    expect(leg.kind === 'stop' && leg.reason).toMatch(/Moon/)
  }
})

it('stops chasing an apse line that turns as fast as the ship', () => {
  const { mu } = bodyOf('earth')
  const program = climbTo(400)
  // Periapsis is at the goal already. Each coast to it ends a minute before
  // apoapsis instead, as a strong tide can make it.
  const late = () => orbiting('earth', 400, 440, Math.PI - (2 * Math.PI * 60) / 5580)
  let situation = at(orbiting('earth', 400, 440, 1))
  const legs: string[] = []
  for (let i = 0; i < 8; i++) {
    const leg = drain(program.next(situation))
    legs.push(leg.kind)
    if (leg.kind !== 'coast') {
      expect(leg).toEqual({ kind: 'stop', reason: 'Orbit keeps shifting · trims stopped' })
      break
    }
    expect(leg.until - situation.time).toBeGreaterThan(0.4 * conic(situation.ship, mu).period!)
    situation = at(late(), 0, leg.until)
  }
  expect(legs).toEqual(['coast', 'coast', 'coast', 'coast', 'stop'])
})

it('answers the same however it is sliced and whoever restamps the tree', () => {
  const random = createRandom(9)
  const cases = [
    [() => climbTo(35_786), orbiting('earth', 400, 2000, 1)],
    [() => turnTo('moon'), orbiting('earth', 400, 2000, 1)],
    [() => coastTo('apoapsis'), orbiting('earth', 400, 350_000, 1)],
    [() => roundAt('apoapsis'), orbiting('mars', 400, 15_000, 1)],
  ] as const
  for (const [make, ship] of cases) {
    const situation = at(ship)
    let yields = 0
    const restamp = () => {
      yields++
      tree.sample(1e9 * random.next())
    }
    const quote = drain(make().quote(situation))
    expect(quote.ok).toBe(true)
    expect(drain(make().quote(situation), restamp)).toEqual(quote)
    const leg = drain(make().next(situation))
    expect(drain(make().next(situation), restamp)).toEqual(leg)
    expect(yields).toBeGreaterThan(1)
  }
})

it('settles from any orbit of any body, or refuses for a known reason', () => {
  const random = createRandom(1234)
  const ids = ['earth', 'moon', 'mars', 'jupiter', 'venus', 'titan', 'pluto', 'neptune', 'hyperion']
  let settled = 0
  for (let i = 0; i < 500; i++) {
    const source = tree.sources.find(({ body }) => body.id === ids[i % ids.length])!
    const { id, radius, mu } = source.body
    const floor = floorRadius(source.body, terrain)
    const pick = () => floor * (ceilingRadius(source) / floor) ** (random.next() ** 1.5)
    const near = pick()
    const far = random.next() < 0.3 ? near * (1 + 0.01 * random.next()) : pick()
    const [low, high] = [Math.min(near, far), Math.max(near, far)].map((r) => (r - radius) / 1e3)
    const goal = pick()
    const ship = orbiting(id, low!, high!, 2 * Math.PI * random.next(), 3 * random.next())
    const program = i % 4 ? climbTo((goal - radius) / 1e3) : turnTo(null)
    const situation = at(ship, i % 4)
    const quote = drain(program.quote(situation))
    if (!quote.ok) {
      expect(quote.reason).toMatch(/^Needs |too close to|^Already there/)
      continue
    }
    const flown = fly(program, situation, 1e-5 * Math.sqrt(mu / goal))
    const end = shape(flown, id)
    expect(flown.outcome).toMatch(/^(Circular|Equatorial) orbit/)
    expect(flown.burns.length).toBeLessThanOrEqual(5)
    expect(flown.spent).toBeLessThan(flown.quote.deltaV)
    if (i % 4) {
      expect(Math.abs(end.periapsis / goal - 1)).toBeLessThan(0.002)
      expect(Math.abs(end.apoapsis! / goal - 1)).toBeLessThan(0.002)
    }
    settled++
  }
  expect(settled).toBeGreaterThan(400)
})

it('names its programs for the pilot', () => {
  const titles = [climbTo(1200), roundAt('apoapsis'), turnTo('moon'), turnTo(null)]
  expect([...titles, coastTo('periapsis')].map(({ title }) => title)).toEqual([
    'Change orbit to 1,200 km',
    'Circularize at apoapsis',
    'Match the plane of Moon',
    'Match the equator',
    'Coast to periapsis',
  ])
})

/** Real guidance and pilot in the full field of every body, with no rails. */
function flyForReal(program: AutopilotProgram, first: Situation) {
  const stepper = createOrbitStepper(system, terrain)
  const pilot = createPilot()
  const ship = structuredClone(first.ship) as Ship
  const out: StepResult = { frameId: '', seconds: 0, rails: false, reason: 'normal' }
  const idle = { active: false, accelerationAt: () => {} }
  let { time } = first
  let burns = 0
  const advance = (force: Propulsion, seconds: number) => {
    stepper.advance(ship, ship.frameId, force, time, seconds, false, out)
    if (out.reason === 'surface' || out.frameId !== ship.frameId || !(out.seconds > 0))
      throw new Error(`Interrupted by ${out.reason} at ${out.frameId} after ${time - first.time} s`)
  }
  for (let i = 0; i < 20; i++) {
    const leg = drain(program.next({ ...first, time, ship: structuredClone(ship) }))
    if (leg.kind === 'coast') {
      while (time < leg.until) {
        const seconds = Math.min(1000 / 60, leg.until - time)
        advance(idle, seconds)
        time = out.seconds === leg.until - time ? leg.until : time + out.seconds
      }
    } else if (leg.kind === 'burn') {
      burns++
      ship.hold = 'target'
      const guide = createBurnGuidance(ship, leg.node, leg.before, 0, leg.limit)
      for (;;) {
        const trial = guide.plan(time, 1 / 60, 0)
        if (!trial) break
        const force = pilot.plan(ship, trial.controls, trial.target, 0, null)
        advance(force, trial.seconds)
        guide.accept(force, out.seconds)
        pilot.commit(ship, out.seconds)
        time += out.seconds
      }
      expect(guide.stats().phase).toBe('complete')
      ship.hold = 'manual'
    } else return { state: ship as State, leg, burns, time }
  }
  throw new Error('The program never finished')
}

const launch = () => arrive(bodyOf('earth'), false).ship
it.each([
  ['from the start to 1,200 km', climbTo, 1200, launch, 2, 0.001],
  ['from the start to a synchronous orbit', climbTo, 35_786, launch, 2, 0.001],
  // Earth pulls the low point down by 12 km on the way. One small burn lifts it again.
  ['down to the Moon', climbTo, 60, () => orbiting('moon', 9000, 9000, 1), 3, 0.001],
  // Nobody can hold a tighter circle than the tide allows this far out.
  ['high above the Moon', climbTo, 15_000, () => orbiting('moon', 100, 100, 1), 3, 0.01],
] as const)(
  'flies the real ship %s',
  (_, make, goal, ship, burns, most) => {
    const situation = at(ship())
    const quote = drain(make(goal).quote(situation))
    if (!quote.ok) throw new Error(quote.reason)
    const flown = flyForReal(make(goal), situation)
    expect(flown.leg.kind).toBe('done')
    expect(flown.burns).toBeLessThanOrEqual(burns)
    const end = shape(flown, situation.ship.frameId)
    const radius = end.radius + goal * 1e3
    expect(Math.abs(end.low - goal * 1e3) / radius).toBeLessThan(most)
    expect(Math.abs(end.high - goal * 1e3) / radius).toBeLessThan(most)
    expect(Math.abs(flown.time - quote.quote.arrival)).toBeLessThan(300)
  },
  20_000,
)

// Below 1,000× Saturn's tide moves both ends of a low orbit around Dione by ±7 km
// within two turns, about as much as the change asked for. The apse line turns
// away before the ship gets there, so it gives up within a few turns.
it.each([
  ['up', 25, 34],
  ['down', 34, 25],
] as const)('stops chasing the tide %s around Dione in a safe orbit', (_, from, goal) => {
  const situation = at(orbiting('dione', from, from, 1))
  const quote = drain(climbTo(goal).quote(situation))
  if (!quote.ok) throw new Error(quote.reason)
  const flown = flyForReal(climbTo(goal), situation)
  expect(flown.leg).toEqual({ kind: 'stop', reason: 'Orbit keeps shifting · trims stopped' })
  expect(flown.burns).toBeLessThanOrEqual(2)
  const end = shape(flown, 'dione')
  expect(end.low).toBeGreaterThan(20e3)
  expect(end.high).toBeLessThan(50e3)
  expect(flown.time - quote.quote.arrival).toBeLessThan(6 * 3600)
})
