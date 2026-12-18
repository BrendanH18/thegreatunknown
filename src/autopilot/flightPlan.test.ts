import { expect, it } from 'vitest'
import { defaultSettings } from '../core'
import type { AutopilotLeg, Burn, Controls, QuoteResult, Situation } from '../core/contracts'
import { createActions } from '../flight/actions'
import { arrive, circularStart } from '../flight/arrival'
import { flightSurface } from '../flight/journeyOrbit'
import { zeroControls } from '../flight/telemetry'
import { createTicks } from '../flight/ticks'
import { createProgression } from '../game'
import { createEphemeris, createForecast, createOrbitStepper } from '../physics'
import { apsisSpeed, kepler } from '../physics/kepler'
import { times, unit } from '../physics/vectors'
import { createPilot } from '../ship'
import { engineExhaust } from '../ship/burn'
import { solarSystem } from '../universe'
import { reserve } from './arrival'
import { createFlightPlan, troubleAhead } from './flightPlan'
import { brisk } from './legs'

const system = solarSystem()
const { lead, approach } = brisk
const earth = system.bodies.find((b) => b.id === 'earth')!
const moon = system.bodies.find((b) => b.id === 'moon')!
const tree = createEphemeris(system)
const { ship, time } = arrive(earth, false)

const node = (after: number, prograde: number, normal = 0, radial = 0): Burn => ({
  time: time + after,
  prograde,
  normal,
  radial,
})
function situation(nodes: Burn[], patch: Partial<Situation> = {}): Situation {
  return { time, ship: structuredClone(ship), level: 0, nodes, tree, terrain: null, ...patch }
}
function finish<T>(work: Generator<void, T, void>): T {
  for (let i = 0; i < 1e5; i++) {
    const step = work.next()
    if (step.done) return step.value
  }
  throw Error('Endless')
}
const quote = (nodes: Burn[], patch?: Partial<Situation>): QuoteResult =>
  finish(createFlightPlan().quote(situation(nodes, patch)))
const refused = (nodes: Burn[], patch?: Partial<Situation>) => {
  const result = quote(nodes, patch)
  const leg = finish(createFlightPlan().next(situation(nodes, patch)))
  if (result.ok) throw Error('Accepted')
  expect(leg).toEqual({ kind: 'stop', reason: result.reason })
  return result.reason
}

it('sums and lists the burns as planned', () => {
  const result = quote([node(1500, 30, 40), node(6000, 0, 0, -12)])
  expect(result).toMatchObject({
    ok: true,
    quote: {
      deltaV: 62 + reserve,
      legs: [
        { label: 'Burn 1', deltaV: 50, time: time + 1500 },
        { label: 'Burn 2', deltaV: 12, time: time + 6000 },
        { label: 'Steering reserve', deltaV: reserve },
      ],
      summary: 'Flies your 2 burns in order, then hands back control.',
    },
  })
  // Arrival is the end of the last burn, not its centre.
  if (!result.ok) throw Error(result.reason)
  expect(result.quote.arrival - (time + 6000)).toBeGreaterThan(0.5)
  expect(result.quote.arrival - (time + 6000)).toBeLessThan(0.7)
})

it('refuses a burn the path cannot reach and says where a plan ends on the ground', () => {
  // Down into Earth, then a burn after the impact. As the orbit planner shows.
  expect(refused([node(300, -500), node(4500, 500)])).toBe('The path meets Earth before burn 2')
  // A pass through the air burns the ship up, whatever the conic says.
  expect(refused([node(300, -105), node(4500, 100)])).toBe(
    'The path enters the atmosphere before burn 2',
  )
  const last = quote([node(300, -500)])
  expect(last.ok && last.quote.summary).toBe(
    'Flies your planned burn, then hands back control. After that the path meets Earth.',
  )
  // A climb out of the air has already burned up, however far it would go.
  const speed = Math.sqrt((2 * earth.mu) / (earth.radius + 6e4)) * 0.998
  const position = { x: earth.radius + 6e4, y: 0, z: 0 }
  const climb = { ship: { ...ship, position, velocity: { x: 0.6 * speed, y: 0.8 * speed, z: 0 } } }
  expect(refused([node(60, 10)], climb)).toBe('The path enters the atmosphere before burn 1')
  // Down hard, then a burn that would turn it around too late.
  const bounce = (height: number): Partial<Situation> => ({
    ship: circularStart(moon, time, height, 35, -79, 47),
  })
  const swoop = [node(300, 0, 0, -1000), node(500, 0, 0, 3000), node(800, 100)]
  expect(refused(swoop, bounce(130_000))).toBe('The path meets Moon during burn 2')
  expect(quote(swoop, bounce(200_000)).ok).toBe(true)
  expect(refused([node(300, 0, 0, -1850), node(550, 0, 0, 4200), node(1000, 1)])).toBe(
    'The path enters the atmosphere during burn 2',
  )
  // An escape path still comes down first when it points at the ground.
  const { radius } = earth
  const falling = (x: number, y: number): Partial<Situation> => ({
    ship: { ...ship, position: { x: radius + 4e6, y: 0, z: 0 }, velocity: { x, y, z: 0 } },
  })
  const dive = falling(-10_000, 500)
  expect(refused([node(1500, 100)], dive)).toBe('The path meets Earth before burn 1')
  expect(quote([node(200, 100)], dive).ok).toBe(true)
  expect(refused([node(1500, 100)], falling(0, 0))).toBe('Not in orbit · no sideways speed')
  // A burn that stops the ship dead leaves no orbit, and it falls all the same.
  const r = moon.radius + 1e5
  const level = Math.sqrt(moon.mu / r)
  const around = { position: { x: r, y: 0, z: 0 }, velocity: { x: 0, y: level, z: 0 } }
  const low = { ship: { ...ship, frameId: 'moon', ...around } }
  const stopped = node(600, -level, 0, -500)
  expect(refused([stopped, node(2600, 100)], low)).toBe('The path meets Moon before burn 2')
})

it('checks the path that a long burn really leaves, at the quote and on the way', () => {
  // An impulse of 3 km/s would keep this plan clear of Earth. The real burn
  // takes three and a half minutes and ends on a slightly lower orbit.
  const long = [node(300, 3000), node(167_160, 0, 0, -100)]
  expect(refused([...long, node(337_000, 10)])).toBe('The path meets Earth before burn 3')
  const last = quote(long)
  expect(last.ok && last.quote.summary).toContain('After that the path meets Earth.')

  // The flight came out lower than planned. Look again before warping on.
  const program = createFlightPlan()
  const ask = (s: Situation): AutopilotLeg => finish(program.next(s))
  const nodes = [node(1500, 50), node(4500, 50)]
  expect(ask(situation(nodes)).kind).toBe('coast')
  const { position, velocity } = kepler(ship, earth.mu, 1510)
  const slowed = { ...ship, position, velocity: times(velocity, 0.97) }
  const after = { time: time + 1510, ship: slowed }
  expect(ask(situation(nodes.slice(1), after))).toEqual({
    kind: 'stop',
    reason: 'The path meets Earth before burn 2',
  })
  expect(ask(situation([], after))).toEqual({
    kind: 'done',
    message: 'Burn plan complete · 2 burns',
  })
  expect(troubleAhead(situation([], after))).toBe('meets Earth')
  // A last burn may stop the ship dead, or leave it falling straight down.
  for (const x of [0, -50]) {
    const velocity = times(unit(ship.position), x)
    expect(troubleAhead(situation([], { ship: { ...ship, velocity } }))).toBe('meets Earth')
  }
  // Right on the edge of a sphere, coming in.
  const { soi } = tree.sources.find(({ body }) => body.id === 'moon')!
  const edge = { x: soi * (1 + 1e-12), y: 0, z: 0 }
  const inbound = { ...ship, frameId: 'moon', position: edge, velocity: { x: -100, y: 1, z: 0 } }
  expect(troubleAhead(situation([], { ship: inbound }))).toBe('meets Moon')
})

it('follows a path up to the nearest moon, and says where it stops', () => {
  const unchecked = 'path may pass another body and is not checked for impacts.'
  const summary = (nodes: Burn[], patch?: Partial<Situation>) => {
    const result = quote(nodes, patch)
    return result.ok ? result.quote.summary.split('control. ')[1] : result.reason
  }
  // Beyond the Moon a conic about Earth says nothing. No verdict either way.
  expect(summary([node(1500, 3128), node(300_000, -2000)])).toBe('After burn 1 the ' + unchecked)
  expect(summary([node(1500, 3128)])).toBe('After burn 1 the ' + unchecked)
  // A correction on the way out is still on the known part of the path.
  expect(summary([node(1500, 3128), node(9000, 5)])).toBe('After burn 2 the ' + unchecked)
  // The Moon may still turn this dive aside. The same one from below it hits.
  const dive = (x: number) => ({
    ship: { ...ship, position: { x, y: 0, z: 0 }, velocity: { x: -3000, y: 20, z: 0 } },
  })
  expect(summary([node(400_000, 10)], dive(6e8))).toBe('The ' + unchecked)
  expect(summary([node(400_000, 10)], dive(2.5e8))).toBe('The path meets Earth before burn 1')

  // The ellipse that a flight to Mars ends in stays below Phobos throughout.
  const { radius, mu } = system.bodies.find((b) => b.id === 'mars')!
  const high = radius + 5.479e6
  const speedTo = (low: number) => apsisSpeed(mu, high, radius + low)
  const velocity = { x: 0, y: speedTo(210e3), z: 0 }
  const mars = { ship: { ...ship, frameId: 'mars', position: { x: high, y: 0, z: 0 }, velocity } }
  const lower = { ...node(300, speedTo(20e3) - speedTo(210e3)) }
  expect(summary([lower, node(9000, -800)], mars)).toBe(
    'The path enters the atmosphere before burn 2',
  )
  expect(summary([lower], mars)).toBe('After that the path enters the atmosphere.')
})

it('refuses an empty, expensive or hurried plan for the same reason in both places', () => {
  expect(refused([])).toBe('Add a burn first')
  // Steering draws on the same tank as the engine.
  const full = engineExhaust(0) * Math.log(4) - reserve
  const over = `Plan exceeds remaining Δv · keeps ${reserve} m/s for steering`
  expect(refused([node(1e4, full + 0.01)])).toBe(over)
  expect(quote([node(1e4, full - 1e-9)]).ok).toBe(true)
  expect(refused([node(1e4, 3100), node(2e4, 3100)])).toBe(over)
  expect(refused([node(lead + 2, 100)])).toContain('First burn is too soon')
  expect(quote([node(lead + 6, 100)]).ok).toBe(true)
  // The ignition counts, not the node. 4 km/s takes over four minutes.
  expect(refused([node(160, 4000)])).toContain('First burn is too soon')
  expect(refused([node(1500, 1000), node(1580, 10)])).toBe('Burn 2 is too soon after burn 1')
  expect(quote([node(1500, 1000), node(1660, 10)]).ok).toBe(true)
  // A lighter ship burns shorter. The same times are then fine.
  expect(quote([node(160, 4000)], { ship: { ...ship, fuel: 17_999 } }).ok).toBe(false)
  expect(quote([node(170, 900)], { ship: { ...ship, fuel: 3000 } }).ok).toBe(true)
})

it('waits for each burn, then hands it over in the basis of the state reached', () => {
  const program = createFlightPlan()
  const nodes = [node(1500, 100), node(6000, -50)]
  const ask = (s: Situation): AutopilotLeg => finish(program.next(s))
  const first = ask(situation(nodes))
  if (first.kind !== 'coast') throw Error(first.kind)
  expect(first.label).toBe('Burn 1 of 2')
  // Half of a 100 m/s burn at 10 m/s² before the node, and the approach in hand.
  expect(first.until - time).toBeCloseTo(1500 - 5 - approach, 0)
  const later = first.until - time
  const there = { ...structuredClone(ship), ...kepler(ship, earth.mu, later) }
  const second = ask(situation(nodes, { time: first.until, ship: there }))
  if (second.kind !== 'burn') throw Error(second.kind)
  expect(second).toMatchObject({ label: 'Burn 1 of 2', node: nodes[0], limit: 1 })
  const expected = kepler(ship, earth.mu, 1500)
  expect(second.before.position.x).toBeCloseTo(expected.position.x, 1)
  expect(second.before.velocity.y).toBeCloseTo(expected.velocity.y, 4)
  expect(ask(situation(nodes.slice(1), { time: time + 1510 }))).toMatchObject({
    kind: 'coast',
    label: 'Burn 2 of 2',
  })
  // The flight was held up. Never start a turn that cannot finish in time, nor
  // look for trouble on a path already flown.
  for (const late of [-lead, 50])
    expect(ask(situation(nodes.slice(1), { time: time + 6000 + late }))).toEqual({
      kind: 'stop',
      reason: 'Too late to align for Burn 2 of 2',
    })
  expect(ask(situation([]))).toEqual({ kind: 'done', message: 'Burn plan complete · 2 burns' })
})

it('waits for a burn near another body in whatever frame the ship is in', () => {
  tree.sample(time)
  const program = createFlightPlan()
  const nodes = [node(300_000, -700)]
  expect(finish(program.next(situation(nodes)))).toMatchObject({ kind: 'coast' })
  const local = {
    ...structuredClone(ship),
    frameId: 'moon',
    position: { x: 4e6, y: 0, z: 0 },
    velocity: { x: -900, y: 1500, z: 0 },
  }
  const at = time + 300_000 - 130
  const leg = finish(program.next(situation(nodes, { time: at, ship: local })))
  if (leg.kind !== 'burn') throw Error(leg.kind)
  expect(leg.before.position).toEqual(kepler(local, moon.mu, 130).position)
})

it('looks again once a path that could not be checked comes within reach', () => {
  const nodes = [node(400_000, 10)]
  const fall = (frameId: string, x: number, speed: number) => ({
    ship: {
      ...structuredClone(ship),
      frameId,
      position: { x, y: 0, z: 0 },
      velocity: { x: -speed, y: 20, z: 0 },
    },
  })
  // From beyond the Moon's orbit, the fall is certain only below it.
  const program = createFlightPlan()
  const high = situation(nodes, fall('earth', 6e8, 3000))
  const leg = finish(program.next(high))
  if (leg.kind !== 'coast') throw Error(leg.kind)
  const inside = kepler(high.ship, earth.mu, leg.until - time)
  expect(Math.hypot(inside.position.x, inside.position.y)).toBeLessThan(3e8)
  expect(Math.hypot(inside.position.x, inside.position.y)).toBeGreaterThan(2.5e8)
  const there = { ...high, time: leg.until, ship: { ...high.ship, ...inside } }
  expect(finish(program.next(there))).toEqual({
    kind: 'stop',
    reason: 'The path meets Earth before burn 1',
  })
  // A change of primary asks again too, and the Moon's own pull then decides.
  const arriving = createFlightPlan()
  expect(finish(arriving.next(high)).kind).toBe('coast')
  expect(finish(arriving.next(situation(nodes, fall('moon', 6e7, 800))))).toEqual({
    kind: 'stop',
    reason: 'The path meets Moon before burn 1',
  })
})

// The real flight, forecast, warp and guidance, through ordinary actions only.
it('flies a Moon encounter and a burn inside its sphere from the opening orbit', () => {
  const surface = flightSurface(1)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const start = arrive(earth, false)
  const t = createTicks(
    start.ship,
    start.time,
    dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    0,
    beginPrediction,
    undefined,
    surface,
    system,
  )
  const play = createActions(t, {
    input: {
      read: (c: Controls) => Object.assign(c, zeroControls()),
      rebind() {},
      dispose() {},
      stats: () => ({}),
    },
    audio: { update() {}, async unlock() {}, cue() {}, stats: () => ({}), dispose() {} },
    store: () => true,
    game: createProgression('sol', 1),
    settings: defaultSettings(),
    isolated: false,
    focus() {},
    diagnostics: () => ({}),
  })
  const nodes = [node(5610, 3128), node(59_600, -223, 721, 85), node(360_000, -60, 10)]
  play.dispatch({ type: 'target', id: 'moon' })
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes })
  for (let i = 0; t.planning.display.state === 'computing'; i++) {
    play.present(1, 1 / 60)
    if (i > 1e5) throw Error('Endless')
  }
  play.dispatch({ type: 'panel', panel: 'autopilot' })
  play.dispatch({ type: 'quote', request: { program: 'plan' } })
  for (let i = 0; i < 1e4 && play.read().autopilot?.draft?.state === 'computing'; i++)
    play.present(1, 0)
  expect(play.read().autopilot?.draft?.state).toBe('ready')
  play.dispatch({ type: 'engage', request: { program: 'plan' } })
  let ticks = 0
  let frames = ''
  while (play.read().autopilot?.engaged) {
    play.step(1 / 60)
    play.present(1, 1 / 60)
    if (!frames.endsWith(t.ship.frameId)) frames += ' ' + t.ship.frameId
    if (++ticks > 60_000) throw Error('Stuck · ' + play.read().autopilot?.label)
  }
  expect(play.read().message).toBe('Burn plan complete · 3 burns')
  expect(t.autopilot!.stats).toMatchObject({ programs: 1, burns: 3, disengagements: 1 })
  expect(frames).toBe(' earth moon')
  expect(t.current().time).toBeCloseTo(nodes[2]!.time, -2)
  expect(t.nav).toMatchObject({ nodes: [], warp: 1 })
  const spent = (6000 + 18000) / (6000 + t.ship.fuel)
  const deltaV = nodes.reduce((sum, n) => sum + Math.hypot(n.prograde, n.normal, n.radial), 0)
  expect(engineExhaust(0) * Math.log(spent)).toBeGreaterThan(deltaV)
  expect(engineExhaust(0) * Math.log(spent)).toBeLessThan(deltaV + 15)
  play.dispose()
}, 30_000)
