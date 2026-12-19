import { equal, match } from 'node:assert/strict'
import { createProgram } from '../../../src/autopilot'
import { plot, runUp } from '../../../src/autopilot/departureCourse'
import { survey } from '../../../src/autopilot/departureSurvey'
import { approach, lead } from '../../../src/autopilot/legs'
import { arrivalTime, arrive } from '../../../src/flight/arrival'
import { flightSurface } from '../../../src/flight/journeyOrbit'
import { createEphemeris } from '../../../src/physics'
import { kepler } from '../../../src/physics/kepler'
import { cockpit, earth, system } from '../../../tests/autopilot/flight'
import { journey, parked } from '../../../tests/autopilot/transferFlight'

function measure<T>(work: Generator<void, T, void>) {
  const start = performance.now()
  for (let yields = 0; ; yields++) {
    const step = work.next()
    if (step.done) return { ms: performance.now() - start, result: { yields, value: step.value } }
  }
}

// A target alone starts at the opening Earth orbit. For a return trip or
// moon hop use e.g. moon/earth or ganymede/callisto to start in parking orbit.
export function sample(mode: string, route: string) {
  const [origin, destination] = route.split('/')
  const targetId = destination ?? route
  const start = destination ? parked(origin!, arrivalTime) : arrive(earth, false)
  if (mode === 'journey') {
    const c = cockpit(start)
    const started = performance.now()
    const { quote, quoteMs, quoteFrames, wall, ticks, used, message, ended, planning, burns } =
      journey(c, targetId)
    const ms = performance.now() - started
    equal(c.ship.frameId, targetId)
    equal(c.display().engaged, false)
    match(message, /^In orbit /)
    const { periapsis, apoapsis } = c.flight().orbit
    // The real flight loop has wall-clock planning budgets. Include its
    // physical output with each timing, so any scheduling drift is visible.
    return {
      ms,
      result: quote,
      quoteMs,
      quoteFrames,
      wall,
      ticks,
      used,
      message,
      ended,
      periapsis,
      apoapsis,
      planning,
      burns: burns.length,
      fuel: c.ship.fuel,
      position: c.ship.position,
      velocity: c.ship.velocity,
    }
  }
  const situation = {
    ...start,
    level: 0,
    nodes: [],
    terrain: flightSurface(1),
    tree: createEphemeris(system),
  }
  if (mode === 'survey') {
    const course = plot(situation, targetId)
    if (typeof course === 'string') throw Error(course)
    return measure(survey(course, situation.time + lead + approach + runUp(course, 4000)))
  }
  const program = createProgram({ program: 'transfer', targetId }, system.bodies)
  const quote = measure(program.quote(situation))
  if (mode === 'quote') return quote
  if (mode !== 'refine') throw Error('Expected quote, survey, refine or journey')
  const leg = measure(program.next(situation)).result.value
  if (leg.kind !== 'coast') throw Error('Expected a departure coast')
  const { ship, time } = start
  const { mu } = system.bodies.find((b) => b.id === ship.frameId)!
  const state = kepler(ship, mu, leg.until - time)
  const burn = measure(program.next({ ...situation, time: leg.until, ship: { ...ship, ...state } }))
  equal(burn.result.value.kind, 'burn')
  return burn
}
