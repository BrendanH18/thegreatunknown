import { expect, it } from 'vitest'
import type { State, StepResult } from '../core/contracts'
import { createTicks } from '../flight/ticks'
import { createPilot, createShip } from '../ship'
import { solarSystem } from '../universe'
import { createEphemeris, createOrbitStepper } from './index'
import { createPropagation } from './stepper'

const sol = solarSystem()
const sphere = { height: () => 0 }
const level = { ...sphere, reliefBound: () => 0 }
const earth = sol.bodies.find((b) => b.id === 'earth')!
const top = earth.radius + earth.atmosphere!.top
const epoch = 800000000
const dt = 1 / 60
const coast = {
  active: false,
  accelerationAt() {
    throw Error('Unexpected thrust')
  },
}
const vec = (x: number, y = 0) => ({ x, y, z: 0 })
const result = (): StepResult => ({ frameId: '', seconds: 0, rails: false, reason: 'normal' })

it('shares only coincident stage epochs, restamping retries and independent trials', () => {
  const tree = createEphemeris(sol)
  const stamps: number[] = []
  const sim = createPropagation(
    {
      ...tree,
      sample(t) {
        stamps.push(t)
        tree.sample(t)
      },
    },
    level,
    'flight',
  )
  const io = tree.sources.find((s) => s.body.id === 'io')!.body
  const r = io.radius + 100000
  const initial = { position: vec(r), velocity: vec(0, Math.sqrt(io.mu / r)) }
  const end = 100000 * dt
  const out = result()
  const ship = structuredClone(initial)
  sim.advance(ship, 'io', coast, 0, end, false, out)
  expect(out).toEqual({ frameId: 'io', seconds: end, reason: 'normal', rails: false })
  const { steps, retries, probes, evaluations } = sim.stats()
  expect(retries).toBeGreaterThan(0)
  expect(probes).toBe(0)
  expect(evaluations).toBe(11 * (steps + retries))
  // Five for a rejected trial, including its shared start. Four per accepted one.
  expect(stamps).toHaveLength(2 + 4 * steps + 5 * retries)
  expect(stamps.at(-1)).toBe(end)
  tree.sample(-epoch)
  sim.advance(initial, 'io', coast, 0, end, false, out)
  expect(initial).toEqual(ship)
  sim.dispose()
})

it.each([-3000, 3000])('brackets the old numerical air crossing at %d m/s', (vx) => {
  const sim = createOrbitStepper(sol, sphere)
  const ship = { position: vec(top - Math.sign(vx) * 20), velocity: vec(vx) }
  const out = result()
  sim.advance(ship, 'earth', coast, epoch, dt, false, out)
  expect(out).toMatchObject({ frameId: 'earth', reason: 'atmosphere', rails: false })
  expect(sim.stats().probes).toBeLessThanOrEqual(4)
  expect(ship.position.x).toBeCloseTo(top, 7)
  expect(out.seconds).toBeCloseTo(20 / 3000, 6)
  sim.advance(ship, 'earth', coast, epoch + out.seconds, dt, false, out)
  expect(out).toMatchObject({ seconds: dt, reason: 'normal' })
  sim.dispose()
})

it.each([-10, 10])('keeps the earlier crossing with relief %d m above the top', (offset) => {
  const sim = createOrbitStepper(sol, {
    height: (body) => (body.id === 'earth' ? earth.atmosphere!.top + offset : 0),
  })
  const ship = { position: vec(top + 20), velocity: vec(-3000) }
  const out = result()
  sim.advance(ship, 'earth', coast, epoch, dt, false, out)
  expect(out.reason).toBe(offset > 0 ? 'surface' : 'atmosphere')
  expect(ship.position.x).toBeCloseTo(top + Math.max(0, offset), 7)
  sim.dispose()
})

function flight(initial: State) {
  const sim = createOrbitStepper(sol, sphere)
  const preview = createOrbitStepper(sol, sphere)
  const ship = createShip('earth', initial)
  const ticks = createTicks(ship, epoch, sim, preview, createPilot(), 0)
  return { sim, preview, ticks, ship }
}

it.each([0, 100])('replays the incoming high-warp arc from radial speed %d', (speed) => {
  const { sim, preview, ticks, ship } = flight({ position: vec(top + 1000), velocity: vec(speed) })
  expect(ticks.warp(100000)).toBe(true)
  ticks.tick(dt, 0)
  expect(ticks.stats().reason).toBe('atmosphere')
  expect(ticks.stats().accepted).toBeGreaterThan(8)
  expect(ticks.nav).toMatchObject({ warp: 1, rails: false })
  expect(sim.stats().rails).toBe(true)
  const saved = structuredClone(ship)
  for (const u of [0.000001, 0.5, 0.999999]) {
    expect(ticks.present(u).altitude).toBeGreaterThan(earth.atmosphere!.top)
    expect(preview.stats().rails).toBe(true)
  }
  expect(ship).toEqual(saved)
  ticks.tick(dt, 0)
  expect(ticks.entry.sample().bodyId).toBe('earth')
  expect(sim.stats().rails).toBe(false)
  ticks.dispose()
})

it('keeps a tangent in vacuum and charges a real cutoff only once across partial views', () => {
  const { ticks, ship } = flight({ position: vec(top), velocity: vec(0, 11000) })
  ticks.tick(dt, 0)
  expect(ticks.stats()).toMatchObject({ reason: 'normal', accepted: dt })
  expect(ticks.entry.sample().bodyId).toBeNull()
  ship.fuel = (0.001 * 240000) / (450 * 9.80665)
  ticks.synchronize()
  ticks.nav.controls.throttle = 1
  ticks.tick(dt, 0)
  expect(ticks.stats()).toMatchObject({ reason: 'thrust', accepted: dt })
  expect(ship.fuel).toBe(0)
  const saved = structuredClone(ship)
  for (const u of [0.000001, 0.5, 0.999999]) {
    expect(ticks.present(u).time).toBeCloseTo(epoch + (1 + u) * dt, 6)
  }
  expect(ship).toEqual(saved)
  ticks.dispose()
})

function moonPass(x: number, y: number, vx: number, vy: number) {
  const tree = createEphemeris(sol)
  tree.sample(epoch)
  const moon = tree.sources.find((s) => s.body.id === 'moon')!
  const { position, velocity } = structuredClone(moon.frame)
  position.x += x * moon.soi
  position.y += y * moon.soi
  velocity.x += vx
  velocity.y += vy
  return { position, velocity }
}

it('advances 2,111 real compensated ticks through the R3 grazing warning exactly once', () => {
  const initial = moonPass(1.25, 0, 0, 500)
  initial.position.x -= 0.2734375
  initial.position.y -= 15000
  const { ticks } = flight(initial)
  let previous = epoch
  const warnings = []
  for (let i = 1; i <= 2111; i++) {
    ticks.tick(dt, 0)
    const end = ticks.current().time
    const partial = ticks.present(0.75).time
    if (!(end > partial && partial > previous)) throw Error('Stalled tick ' + i)
    if (ticks.stats().reason === 'approach') warnings.push(i)
    previous = end
  }
  expect(warnings).toEqual([1368])
  expect(previous - epoch).toBeGreaterThan(2110 * dt)
  ticks.dispose()
})

it('replays the accepted integrator through warning, entry and exit on real ticks', () => {
  const { sim, preview, ticks, ship } = flight(moonPass(-1.3, 0.75, 10000, 0))
  const drops = []
  for (let i = 0; i < 16; i++) {
    const start = ticks.current().time
    const frame = ship.frameId
    expect(ticks.warp(100000)).toBe(true)
    ticks.tick(dt, 0)
    const end = ticks.current().time
    const rails = sim.stats().rails
    if (ticks.stats().reason === 'approach') {
      expect(ticks.nav).toMatchObject({ rails: false, warp: 1 })
      drops.push([ship.frameId, rails])
    }
    const saved = structuredClone(ship)
    expect(end - start).toBeGreaterThan(8)
    for (const u of [0.000001, 0.25, 0.75, 0.999999]) {
      const view = ticks.present(u)
      expect(view.time).toBe(start + u * (end - start))
      expect(view.ship.frameId).toBe(frame)
      expect(preview.stats().rails).toBe(rails)
    }
    expect(ship).toEqual(saved)
  }
  expect(drops).toEqual([
    ['earth', true],
    ['moon', false],
    ['earth', true],
  ])
  ticks.dispose()
})
