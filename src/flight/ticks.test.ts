import { expect, it, vi } from 'vitest'
import { createLoop, relativeState } from '../core'
import type { OrbitStepper } from '../core/contracts'
import { createEphemeris } from '../physics/ephemeris'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { arrive } from './arrival'
import { translation } from './telemetry'
import { createTicks } from './ticks'

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const fixed = 1 / 60
const massRate = 240_000 / (450 * 9.80665)

function fixture(epoch = 0) {
  const { ship } = arrive(earth, true)
  const pilot = createPilot()
  const plans = vi.spyOn(pilot, 'plan')
  const commits = vi.spyOn(pilot, 'commit')
  function make() {
    // Time and ownership test double. Gravity is verified separately by W4.
    const advance = vi.fn<OrbitStepper['advance']>((out, id, p, _, seconds, rails, r) => {
      out.position.x += seconds * out.velocity.x
      out.position.y += seconds * out.velocity.y
      out.position.z += seconds * out.velocity.z
      r.frameId = id
      r.rails = rails
      r.seconds = seconds
      r.reason = p.active ? 'thrust' : 'normal'
    })
    return {
      ...createEphemeris(sol),
      presentation: createEphemeris(sol),
      advance,
      dispose: vi.fn(),
      stats: () => ({}),
    }
  }
  const sim = make()
  const preview = make()
  const t = createTicks(ship, epoch, sim, preview, pilot, 0)
  return { t, sim, preview, ship, pilot, plans, commits }
}

it('joins a frozen trial to an accepted partial burn without consuming unused warp', () => {
  const { sim, t, ship, plans, commits } = fixture()
  t.nav.controls.throttle = 1
  expect(t.warp(100000)).toBe(true)
  sim.advance.mockImplementationOnce((out, id, p, at, requested, rails, r) => {
    expect(rails).toBe(false)
    expect(requested).toBe(fixed)
    expect(p.active).toBe(true)
    expect(commits).not.toHaveBeenCalled()
    expect(out).not.toBe(ship)
    expect(at).toBe(0)
    r.frameId = id
    r.reason = 'atmosphere'
    r.seconds = 0.005
    out.position.z += 13
  })
  const before = ship.position.z
  t.tick(fixed, 0)
  expect(plans).toHaveBeenCalledOnce()
  expect(commits).toHaveBeenCalledExactlyOnceWith(ship, 0.005)
  expect(t.current().time).toBe(0.005)
  expect(ship.position.z).toBe(before + 13)
  expect(18000 - ship.fuel).toBeCloseTo(massRate * 0.005, 10)
  expect(t.nav.warp).toBe(1)
  expect(t.stats().warpDrops).toBe(1)
  t.tick(fixed, 0)
  expect(t.current().time).toBeCloseTo(0.005 + fixed, 12)
})

it('stops powered motion at the actual tank limit and does not charge a second time', () => {
  const { t, ship, pilot } = fixture()
  ship.fuel = massRate * 0.001
  t.nav.controls.throttle = 1
  t.tick(fixed, 0)
  expect(ship.fuel).toBe(0)
  expect(ship.deltaV).toBe(0)
  expect(pilot.stats().lastPoweredSeconds).toBeCloseTo(0.001, 12)
  t.tick(fixed, 0)
  expect(pilot.stats().lastFuelKg).toBe(0)
  expect(t.current().time).toBe(2 * fixed)
})

it('uses a normalized target vector in inertial axes and resolves the matching visual target', () => {
  const { sim, t, plans, ship } = fixture()
  expect(t.current().altitude).toBeCloseTo(400000, 7)
  expect(t.current().density).toBe(0)
  expect(t.current().orbit.periapsis).toBeCloseTo(earth.radius + 400000, 6)
  t.select('moon')
  expect(t.hold('target')).toBe(true)
  const moon = translation()
  relativeState(sim.frame('moon'), sim.frame('earth'), moon)
  const { x, y, z } = ship.position
  const ahead = { x: moon.position.x - x, y: moon.position.y - y, z: moon.position.z - z }
  t.tick(fixed, 0)
  const direction = plans.mock.calls[0]![2]
  const along = direction.x * ahead.x + direction.y * ahead.y + direction.z * ahead.z
  expect(along / Math.hypot(ahead.x, ahead.y, ahead.z)).toBeCloseTo(1, 9)
  expect(Math.hypot(direction.x, direction.y, direction.z)).toBeCloseTo(1, 14)
  const visual = t.present(0.125)
  expect(visual.time).toBe(fixed / 8)
  expect(visual.target?.frame).toBe(sim.presentation.frame('moon'))
  expect(t.current().target?.frame).toBe(sim.frame('moon'))
  expect(visual.target?.frame).not.toBe(t.current().target?.frame)
  expect(visual.ship).not.toBe(ship)
  t.select(null)
  expect(t.current().target).toBeNull()
  expect(ship.hold).toBe('manual')
  expect(t.hold('target')).toBe(false)
  expect(() => t.select('not-a-frame')).toThrow(RangeError)
  expect(t.warp(27)).toBe(false)
})

it('keeps time and mass fixed at an immediate event and rejects a repeated zero', () => {
  const { t, sim, ship, commits } = fixture(800_000_000)
  sim.advance.mockImplementation((_, id, _p, _at, _dt, _allow, r) => {
    Object.assign(r, { frameId: id, reason: 'approach', seconds: 0 })
  })
  t.nav.controls.throttle = 1
  t.tick(fixed, 0)
  expect(t.current().time).toBe(800_000_000)
  expect(ship.fuel).toBe(18000)
  expect(commits).toHaveBeenCalledExactlyOnceWith(ship, 0)
  expect(() => t.tick(fixed, 0)).toThrow(RangeError)
  expect(commits).toHaveBeenCalledOnce()
})

it.each(['approach', 'atmosphere', 'surface'] as const)(
  'releases warp at %s and blocks free drift only on contact',
  (reason) => {
    const { sim, t } = fixture()
    t.warp(10000)
    sim.advance.mockImplementationOnce((_, id, _p, _at, _dt, _allow, r) => {
      Object.assign(r, { frameId: id, reason, seconds: 1 })
    })
    t.tick(fixed, 0)
    expect(t.current().time).toBe(1)
    expect(t.nav.warp).toBe(1)
    t.pause(false)
    expect(t.current().paused).toBe(reason === 'surface')
    expect(t.ship.landed).toBe(false)
    t.tick(fixed, 0)
    expect(t.current().time).toBe(reason === 'surface' ? 1 : 1 + fixed)
  },
)

it.each([
  { seconds: -1 },
  { seconds: 0 },
  { seconds: 2 },
  { seconds: NaN },
  { frameId: 'unknown' },
  { rails: true },
])('does not publish an invalid trial %o', (patch) => {
  const { sim, t, ship, commits } = fixture()
  const before = structuredClone(ship)
  sim.advance.mockImplementationOnce((state, id, _p, _at, dt, _allow, r) => {
    state.velocity.y = 12345
    Object.assign(r, { frameId: id, seconds: dt }, patch)
  })
  expect(() => t.tick(fixed, 0)).toThrow(RangeError)
  expect(ship).toEqual(before)
  expect(commits).not.toHaveBeenCalled()
})

it('resets presentation on pause and uses independent partial coasts at high warp', () => {
  const { sim, preview, t } = fixture()
  t.warp(100000)
  t.tick(fixed, 0)
  const end = t.current().time
  const epochMoon = structuredClone(sim.frame('moon').position)
  expect(end).toBeCloseTo(100000 / 60, 10)
  expect(t.present(0.4).time).toBeCloseTo(0.4 * end)
  expect(preview.advance.mock.calls[0]![4]).toBeCloseTo(0.4 * end)
  expect(t.current().time).toBe(end)
  expect(sim.frame('moon').position).toEqual(epochMoon)
  t.pause(true)
  t.tick(fixed, 0)
  expect(t.present(0.3).time).toBe(end)
  expect(sim.advance).toHaveBeenCalledOnce()
  t.dispose()
  expect(sim.dispose).toHaveBeenCalledOnce()
  expect(preview.dispose).toHaveBeenCalledOnce()
})

it('handles radial flight without inventing angular momentum', () => {
  const { t, ship } = fixture()
  Object.assign(ship.velocity, { x: 0, y: 0, z: 0 })
  expect(t.current().orbit.periapsis).toBe(0)
  expect(t.current().orbit.apoapsis).toBeCloseTo(earth.radius + 400000, 6)
})

it.each([30, 60, 90, 144])(
  'adds exactly ten seconds near a large epoch under %i Hz callbacks',
  (hz) => {
    const start = 10_000_000_000
    const { t } = fixture(start)
    const loop = createLoop({
      step: (dt) => t.tick(dt, 0),
      render: (alpha) => {
        t.present(alpha)
      },
    })
    for (let i = 0; i <= 10 * hz; i++) loop.tick((i * 1000) / hz)
    expect(t.stats().ticks).toBe(600)
    expect(t.current().time).toBe(start + 10)
    expect(loop.stats().droppedSeconds).toBe(0)
    loop.dispose()
  },
)
