import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { bodyRotation } from '../src/core'
import type { GravitySource, Ship, Vec3 } from '../src/core/contracts'
import { createRandom } from '../src/core/random'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { createGroundGuard, steepest } from '../src/flight/groundGuard'
import { flightSurface } from '../src/flight/journeyOrbit'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { flightWarning } from '../src/game/guide'
import { createEphemeris } from '../src/physics'
import { kepler } from '../src/physics/kepler'
import { inner, norm } from '../src/physics/vectors'
import { rotate } from '../src/ship/attitude'
import { createFlightAlert } from '../src/ui'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const dt = 1 / 60
const rates = [2, 5, 10, 100, 1000, 10000, 100000]
afterEach(() => vi.unstubAllGlobals())

/** On a circular orbit, with its speed scaled and an upward speed added. */
function above(id: string, height: number, factor = 1, rise = 0) {
  const body = system.bodies.find((b) => b.id === id)!
  const ship = circularStart(body, arrivalTime, height, 20, 40, 70)
  const r = norm(ship.position)
  for (const axis of ['x', 'y', 'z'] as const)
    ship.velocity[axis] = factor * ship.velocity[axis] + (rise * ship.position[axis]) / r
  return ship
}

function createClearance(surface: ReturnType<typeof flightSurface>, source: GravitySource) {
  const turn = { x: 0, y: 0, z: 0, w: 1 }
  const direction = { x: 0, y: 0, z: 0 }
  return (position: Vec3, time: number) => {
    const { body } = source
    const r = norm(position)
    bodyRotation(body, time, turn)
    rotate(turn, position, direction, -1)
    for (const axis of ['x', 'y', 'z'] as const) direction[axis] /= r
    return r - body.radius - surface.height(body, direction)
  }
}

function fly(ship: Ship, time = arrivalTime) {
  const { t, play, close } = openJourney(system, 1, 'sandbox', { ship, time })
  onTestFinished(close)
  const said: string[] = []
  function step(ticks = 1) {
    for (let i = 0; i < ticks && !t.endCause; i++) {
      play.step(dt)
      const { message } = play.present(1, dt)
      if (message && message !== said.at(-1)) said.push(message)
    }
  }
  function warp(factor: number) {
    play.dispatch({ type: 'warp', factor })
    return t.nav.warp
  }
  function climbTo(cap: number) {
    for (const rate of rates) if (rate <= cap) expect(warp(rate)).toBe(rate)
  }
  /** Coast at the selected rate until something slows the flight. */
  function coast(seconds = Infinity) {
    const end = t.current().time + seconds
    while (t.nav.warp > 1 && !t.endCause && t.current().time < end) step()
  }
  return { t, play, ship, said, step, warp, climbTo, coast }
}

it.each([
  ['moon', 10, 200_000],
  ['moon', 100_000, 200_000],
  ['mercury', 1000, 200_000],
  ['callisto', 100, 200_000],
  ['rhea', 1000, 200_000],
  ['rhea', 10_000, 200_000],
  ['miranda', 100_000, 100_000],
] as const)(
  'slows a fall towards %s from %i× with time to turn and brake',
  (id, cap, height) => {
    const { t, play, ship, said, climbTo, coast, step } = fly(above(id, height, 0.8))
    climbTo(cap)
    coast()
    expect(t.endCause).toBe('')
    expect(said.at(-1)).toBe('Back to 1× · ground ahead')
    // A person needs a while to notice. Then use the standard controls.
    step(15 / dt)
    play.dispatch({ type: 'hold', hold: 'retrograde' })
    step(25 / dt)
    play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    let slowest = Infinity
    for (let i = 0; i < 600 / dt && slowest > 15 && !t.endCause; i++) {
      step()
      slowest = Math.min(slowest, norm(ship.velocity))
    }
    expect(t.endCause).toBe('')
    expect(slowest).toBeLessThan(15)
    expect(t.current().clearance ?? t.current().altitude).toBeGreaterThan(100)
  },
  30_000,
)

/** What a pilot does after noticing the slowdown. */
function brake({ t, play, ship, step }: ReturnType<typeof fly>) {
  step(15 / dt)
  play.dispatch({ type: 'hold', hold: 'retrograde' })
  step(25 / dt)
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  for (let i = 0; i < 600 / dt && !t.endCause; i++) {
    step()
    if (norm(ship.velocity) < 15) return true
  }
  return false
}

it.each([
  ['rest', 2600, 0],
  ['a slow climb', 2600, 10],
  ['a climb that tops out later', 10_000, 100],
])('never lets warp start a fall from %s without a word', (_, height, rise) => {
  // Almost no speed now says nothing about the fall to come.
  const { t, play, warp, coast, step } = fly(above('moon', height, 0, rise))
  step()
  if (warp(2) === 2) {
    for (const rate of [5, 10, 100]) warp(rate)
    coast()
  }
  expect(t.endCause).toBe('')
  expect(play.read().message).toMatch(/[Gg]round ahead/)
  expect(t.nav.warp).toBe(1)
  expect(t.current().clearance ?? t.current().altitude).toBeGreaterThan(500)
})

it.each([
  ['moon', 912],
  ['mercury', 583],
] as const)(
  'slows in time at %s although an unarmed burn comes first',
  (id, seconds) => {
    const run = fly(above(id, 200_000, 0.8))
    const { t, play, said, climbTo, coast } = run
    play.dispatch({ type: 'panel', panel: 'orbit' })
    play.dispatch({
      type: 'burn',
      nodes: [{ time: t.current().time + seconds, prograde: 1, normal: 0, radial: 0 }],
    })
    for (let i = 0; i < 5000 && t.planning.display.state === 'computing'; i++) play.present(1, dt)
    play.dispatch({ type: 'panel', panel: 'flight' })
    climbTo(10_000)
    coast()
    expect(said.at(-1)).toBe('Back to 1× · ground ahead')
    expect(brake(run)).toBe(true)
    expect(t.endCause).toBe('')
  },
  30_000,
)

it('leaves an armed burn to end the coast before the ground does', () => {
  const { t, play, said, coast } = fly(above('moon', 200_000, 0.8))
  play.dispatch({ type: 'panel', panel: 'orbit' })
  // The coast stops for this burn while the ground is still further off.
  play.dispatch({
    type: 'burn',
    nodes: [{ time: t.current().time + 700, prograde: 400, normal: 0, radial: 0 }],
  })
  for (let i = 0; i < 5000 && t.planning.display.state === 'computing'; i++) play.present(1, dt)
  play.dispatch({ type: 'execute' })
  expect(t.nav.warp).toBeGreaterThan(1)
  coast()
  expect(said.join()).not.toContain('round ahead')
  expect(t.planning.display.guidance?.phase).toBe('aligning')
})

it('asks again after a recovery, but not for every press on the same fall', async () => {
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId: 'moon', site: { latitude: 15, longitude: 112 } },
    undefined,
    new AbortController().signal,
  )
  const { t, play, step, warp } = fly(start.ship, start.time)
  const deck = t.landing!
  const rate = (vertical: number) => deck.command({ type: 'rate', vertical, east: 0, north: 0 })
  const prompt = () => play.read().message === 'Ground ahead · Press again to warp'
  step(30)
  deck.command({ type: 'cut' })
  step(8)
  expect(warp(2)).toBe(1)
  expect(prompt()).toBe(true)
  // Turning the ship is still the same fall.
  play.dispatch({ type: 'control', axis: 'pitch', value: 1 })
  step(3)
  play.dispatch({ type: 'control', axis: 'pitch', value: 0 })
  step(3)
  expect(warp(2)).toBe(2)
  warp(1)
  rate(3)
  step(8 / dt)
  rate(0)
  step(20 / dt)
  expect(Math.abs(deck.view()!.reading.vertical)).toBeLessThan(0.1)
  deck.command({ type: 'cut' })
  step(8)
  expect(warp(2)).toBe(1)
  expect(prompt()).toBe(true)
  expect(warp(2)).toBe(2)
})

it('asks again once thrust has changed the fall', () => {
  const { t, play, step, warp, climbTo, coast } = fly(above('moon', 200_000, 0.8))
  climbTo(1000)
  coast()
  expect(warp(2)).toBe(2)
  expect(warp(5)).toBe(5)
  warp(1)
  play.dispatch({ type: 'control', axis: 'throttle', value: 0.2 })
  step(30)
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  step(2)
  expect(warp(2)).toBe(1)
  expect(warp(2)).toBe(2)
  expect(t.endCause).toBe('')
})

it('keeps the danger in view and says why warp was refused', async () => {
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId: 'moon', site: { latitude: 15, longitude: 112 } },
    undefined,
    new AbortController().signal,
  )
  const { t, play, step, warp } = fly(start.ship, start.time)
  const deck = t.landing!
  const alert = createFlightAlert()
  const hud = () => {
    const { critical, message, warning } = alert(play.present(1, dt), false, deck.instruments())
    return { critical, text: message || warning }
  }
  step(30)
  deck.command({ type: 'cut' })
  deck.command({ type: 'close' })
  step(30)
  expect(hud()).toEqual({ critical: true, text: 'Impact risk · Thrust off' })
  expect(warp(2)).toBe(1)
  expect(hud()).toEqual({ critical: true, text: 'Impact risk · Press again to warp' })
  for (const rate of [2, 5, 10, 100]) expect(warp(rate)).toBe(rate)
  expect(hud()).toEqual({ critical: true, text: 'Impact risk · Thrust off' })
  expect(warp(1000)).toBe(100)
  expect(hud()).toEqual({ critical: true, text: 'Impact risk · Warp limit 100×' })
})

it('warns of rising ground until a flyby has cleared the highest terrain', () => {
  const ship = above('rhea', 10_000)
  ship.position = { x: -718926.3440649217, y: 175582.07640090934, z: 216908.32501329435 }
  ship.velocity = { x: 103.76038984629393, y: 508.73893142477885, z: -254.1253252505515 }
  const { t, step, climbTo, coast } = fly(ship, 21073920)
  climbTo(1000)
  coast()
  expect(t.stats().reason).toBe('ground ahead')
  let outbound = 0
  while (!t.endCause && outbound < 60 / dt) {
    const flight = t.current()
    if (inner(ship.position, ship.velocity) > 0) {
      outbound++
      expect(flightWarning(flight)).toContain('Terrain risk')
    }
    step()
  }
  // The ridge is real.
  expect(t.endCause).not.toBe('')
  expect(outbound).toBeGreaterThan(300)
})

it('slows a straight fall after a vertical climb', () => {
  const { t, climbTo, coast, said } = fly(above('moon', 60_000, 0, 200))
  climbTo(1000)
  coast()
  expect(t.endCause).toBe('')
  expect(said.at(-1)).toContain('ground ahead')
  expect(inner(t.ship.position, t.ship.velocity)).toBeLessThan(0)
})

it('lets the pilot warp on after the slowdown, up to 100×', () => {
  const { t, climbTo, coast, warp, step, said } = fly(above('rhea', 200_000, 0.8))
  climbTo(1000)
  coast()
  expect(warp(100)).toBe(100)
  step()
  expect(t.nav.warp).toBe(100)
  expect(warp(1000)).toBe(100)
  step()
  expect(said.at(-1)).toBe('Ground ahead · Warp limit 100×')
  coast()
  expect(t.endCause).toBe('Surface impact')
})

it('asks once when warp is first requested too close to the ground', () => {
  const { t, play, step, warp } = fly(above('moon', 20_000, 0, -300))
  step()
  expect(warp(5)).toBe(1)
  expect(play.read().message).toBe('Ground ahead · Press again to warp')
  // The landing deck hides the flight log, so it needs the reason too.
  expect(play.landingHint()).toBe('Ground ahead · Press again to warp')
  expect(warp(5)).toBe(5)
  expect(play.read().message).toBe('')
  step(10)
  expect(t.nav.warp).toBe(5)
})

it.each([
  ['a low orbit below the highest peaks', 'moon', 11_500, 1, 0],
  ['a flyby', 'moon', 300_000, 1.45, -900],
  ['an escape from close to the ground', 'rhea', 5000, 0.2, 900],
] as const)(
  'does not slow %s that clears the ground',
  (_, id, height, factor, rise) => {
    const { t, climbTo, coast } = fly(above(id, height, factor, rise))
    climbTo(1000)
    let reason = ''
    for (let i = 0; i < 40 && !t.endCause && reason !== 'approach'; i++) {
      coast(1000)
      if (t.nav.warp > 1) continue
      reason = String(t.stats().reason)
      expect(reason).not.toBe('ground ahead')
      expect(t.endCause).toBe('')
      climbTo(1000)
    }
  },
  30_000,
)

it('keeps the impact warning in view on Kepler orbits', () => {
  const falling = fly(above('moon', 200_000, 0.8))
  falling.climbTo(1000)
  expect(falling.play.read().message).toBe('')
  const clear = fly(above('moon', 200_000))
  clear.climbTo(1000)
  expect(clear.play.read().message).toContain('Kepler')
})

it('agrees with the flight about where a grazing pass meets the ground', () => {
  // Compare the prediction with an unassisted coast into the same terrain.
  const { t, step } = fly(above('moon', 100_000, 0.95))
  const guard = createGroundGuard(flightSurface(1))
  const source = createEphemeris(system).sources.find((s) => s.body.id === 'moon')!
  const start = t.current().time
  const left = guard.left(t.ship, source, start, 1e5)
  expect(left).toBeGreaterThan(0)
  expect(left).toBeLessThan(1e5)
  t.acceptGround()
  for (let i = 0; i < 1e5 && !t.endCause; i++) {
    t.acceptGround()
    if (t.nav.warp < 100) t.warp(100)
    step()
  }
  const lead = t.current().time - start - left
  expect(lead).toBeGreaterThan(100)
  expect(lead).toBeLessThan(400)
})

it('finds the ground when a simple integration of the fall does', () => {
  // Constant gravity towards the centre in tiny steps, with the same terrain.
  const surface = flightSurface(1)
  const { sources } = createEphemeris(system)
  const random = createRandom(42)
  const between = (a: number, b: number) => a + (b - a) * random.next()
  let falls = 0
  for (let i = 0; i < 200; i++) {
    const id = ['moon', 'rhea', 'miranda', 'deimos'][i % 4]!
    const source = sources.find((s) => s.body.id === id)!
    const { mu, radius, spinRate } = source.body
    const relief = surface.reliefBound(source.body)
    const height = relief * between(0.3, 3)
    const speed = Math.sqrt(mu / (radius + height))
    // At rest, climbing, straight up or down, and low orbits.
    const rise = [0, between(0, 1), between(-1, 1), between(-0.1, 0.1)][(i >> 2) % 4]! * speed
    const across = [between(0, 0.02), between(0, 0.3), 0, between(0.8, 1.05)][(i >> 2) % 4]!
    const ship = above(id, height, across, rise)
    const { position: p, velocity: v } = {
      position: { ...ship.position },
      velocity: { ...ship.velocity },
    }
    const clearance = createClearance(surface, source)
    const span = 900
    let t = 0
    let truth = Infinity
    while (t < span) {
      const gap = clearance(p, arrivalTime + t) - 8
      if (gap <= 0) {
        truth = t
        break
      }
      const pull = mu / inner(p, p) ** 1.5
      const step = Math.min(
        1,
        Math.max(0.005, gap / 10 / (norm(v) + radius * Math.abs(spinRate) + 0.1)),
        Math.max(0.005, Math.sqrt((gap * radius * radius) / mu) / 10),
      )
      for (const axis of ['x', 'y', 'z'] as const) {
        const a = -pull * p[axis]
        v[axis] += (a * step) / 2
        p[axis] += v[axis] * step
      }
      const next = mu / inner(p, p) ** 1.5
      for (const axis of ['x', 'y', 'z'] as const) v[axis] -= (next * p[axis] * step) / 2
      t += step
    }
    // The answer allows for braking, which depends only on this energy.
    const energy = inner(ship.velocity, ship.velocity) / 2 - mu / norm(ship.position)
    const full = 240_000 / 24_000
    const fast = Math.sqrt(Math.max(0, 2 * (energy + mu / radius)))
    const lead = 60 + fast / (2 * (full - mu / radius ** 2))
    const found = createGroundGuard(surface).left(ship, source, arrivalTime, span - lead) + lead
    if (truth < span - 10) {
      falls++
      expect(Math.abs(found - truth), `${id} ${i}`).toBeLessThan(5)
    } else if (truth === Infinity && found < span - 10) expect.fail(`${id} ${i} is clear`)
  }
  expect(falls).toBeGreaterThan(80)
}, 30_000)

it('assumes ground that rises faster than any there is', () => {
  const surface = flightSurface(1)
  const random = createRandom(7)
  const bodies = system.bodies.filter((body) => surface.reliefBound(body) > 0)
  for (let i = 0; i < 20_000; i++) {
    const body = bodies[i % bodies.length]!
    const relief = surface.reliefBound(body)
    const distance = relief * 10 ** (4 * random.next() - 3)
    const point = () => {
      const z = 2 * random.next() - 1
      const angle = 2 * Math.PI * random.next()
      const flat = Math.sqrt(1 - z * z)
      return { x: flat * Math.cos(angle), y: flat * Math.sin(angle), z }
    }
    const from = point()
    const towards = point()
    const along = inner(from, towards)
    const to = { ...from }
    const turn = distance / body.radius
    const side = Math.sqrt(1 - along * along)
    for (const axis of ['x', 'y', 'z'] as const)
      to[axis] =
        Math.cos(turn) * from[axis] + (Math.sin(turn) * (towards[axis] - along * from[axis])) / side
    const rise = Math.abs(surface.height(body, to) - surface.height(body, from))
    for (const { share, slope } of steepest)
      expect(rise).toBeLessThan(share * relief + slope * distance)
  }
})

it('checks a safe low coast at the highest warp with few terrain samples', () => {
  const base = flightSurface(1)
  let samples = 0
  const guard = createGroundGuard({
    ...base,
    height(body, direction) {
      samples++
      return base.height(body, direction)
    },
  })
  const source = createEphemeris(system).sources.find((s) => s.body.id === 'moon')!
  const ship = above('moon', 6000)
  for (let i = 0; i < 40; i++) {
    const seconds = (i * 100_000) / 60
    const state = { ...ship, ...kepler(ship, source.body.mu, seconds) }
    expect(guard.left(state, source, arrivalTime + seconds, 100_000 / 60)).toBe(Infinity)
  }
  expect(samples / 40).toBeLessThan(250)
})
