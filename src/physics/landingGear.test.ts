import { expect, it, vi } from 'vitest'
import type { Controls, LandingGear, Ship, StepResult, Surface } from '../core/contracts'
import { createLocalPose } from '../core/localPose'
import { flightGround } from '../planet/flightGround'
import { createPilot, createShip } from '../ship'
import { engineExhaust, thrust } from '../ship/burn'
import { solarSystem } from '../universe/sol'
import { createLandingGear, restoreLandingGear } from './landingGear'
import { verifyParkedSupport } from './parkedSupport'
import { createOrbitStepper } from './stepper'
import { norm, sub, vec } from './vectors'

const dt = 1 / 60
const start = 21074220
const sol = solarSystem()
const idle = { pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0, throttle: 0 }
const full = { ...idle, throttle: 1 }
const up = vec(0, 0, 1)

function approach(
  id: string,
  vertical = -0.55,
  east = 0,
  fuel = 18000,
  latitude = 35,
  longitude = -79,
  surface: Surface = flightGround(1),
) {
  const body = sol.bodies.find((b) => b.id === id)!
  const lat = (latitude * Math.PI) / 180
  const lon = (longitude * Math.PI) / 180
  const site = vec(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat))
  const height = surface.height(body, site)
  const frame = { id, position: vec(), velocity: vec(), parent: null }
  const bridge = createLocalPose(body, frame, 0, site, height, start)
  const pose = {
    position: vec(0, 0, 10),
    velocity: vec(east, 0, vertical),
    angularVelocity: vec(),
    attitude: { x: 1, y: 0, z: 0, w: 0 },
  }
  const ship = createShip(id, pose)
  bridge.toInertial(pose, ship)
  ship.fuel = fuel
  ship.deltaV = engineExhaust(0) * Math.log1p(fuel / ship.dryMass)
  const gear = createLandingGear(ship, surface)
  const aim = vec()
  let time = start
  function step(controls: Controls = idle, launch = false, level = 0) {
    bridge.impulseToInertial(up, aim)
    if (!gear.step(time, dt, level, controls, aim, launch)) throw Error(gear.message)
    time += dt
    bridge.sample(time)
    bridge.toLocal(ship, pose)
  }
  function hover() {
    const r = norm(ship.position)
    const g = body.mu / (r * r) - body.spinRate ** 2 * r * Math.cos(lat) ** 2
    return { ...idle, throttle: (g * (ship.dryMass + ship.fuel)) / thrust }
  }
  return {
    body,
    gear,
    ship,
    surface,
    pose,
    height,
    bridge,
    step,
    hover,
    get time() {
      return time
    },
  }
}

type Flight = ReturnType<typeof approach>
async function ready(gear: LandingGear) {
  await vi.waitFor(() => expect(gear.phase).not.toBe('preparing'), { interval: 5, timeout: 3000 })
}

async function land(f: Flight, limit = 900) {
  const { gear, ship, body } = f
  const before = structuredClone(ship)
  gear.enter(body, f.time)
  expect(gear.phase).toBe('preparing')
  expect(gear.step(f.time, dt, 0, full, up, false)).toBe(false)
  expect(ship).toEqual(before)
  await ready(gear)
  expect(gear.phase, gear.message).toBe('contact')
  let measured = false
  for (let i = 0; i < limit && gear.phase === 'contact'; i++) {
    if (ship.landed) throw Error('Landed before stable support')
    f.step(f.hover())
    if (gear.stats().loadedMask && Number(gear.stats().upNs) > 0) measured = true
  }
  expect(gear.phase, gear.message).toBe('supported')
  expect(measured).toBe(true)
  expect(ship.landed).toBe(true)
  expect(ship.hold).toBe('manual')
  expect(ship.fuel).toBeLessThan(before.fuel)
  expect(gear.stats().streak).toBeGreaterThanOrEqual(120)
  expect(norm(f.pose.velocity)).toBeLessThan(1e-6)
  expect(f.pose.position.z).toBeCloseTo(8, 0)
}

it.each(['moon', 'earth', 'mars', 'titan', 'enceladus', 'venus', 'deimos'])(
  'lands, rides the rotating %s terrain and hands a paid ascent to normal flight',
  async (id) => {
    const f = id === 'deimos' ? approach(id, -0.2, 0, 18000, 15, 10) : approach(id)
    const { ship, gear, pose, surface } = f
    try {
      await land(f, id === 'deimos' ? 9000 : 900)
      const rest = structuredClone(pose)
      if (id === 'moon') {
        expect(Math.abs(f.height)).toBeGreaterThan(100)
        expect(Math.abs(rest.attitude.z)).toBeGreaterThan(0.001)
      }
      const before = structuredClone(ship)
      for (let i = 0; i < 600; i++) f.step(full)
      expect(ship.fuel).toBe(before.fuel)
      expect(gear.phase).toBe('supported')
      expect(norm(sub(ship.position, before.position))).toBeGreaterThan(1)
      expect(norm(sub(pose.position, rest.position))).toBeLessThan(1e-5)
      expect(norm(pose.velocity)).toBeLessThan(1e-6)
      expect(norm(pose.angularVelocity)).toBeLessThan(1e-8)
      const a = pose.attitude,
        b = rest.attitude
      expect(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)).toBeCloseTo(1, 10)
      f.step(idle, true)
      f.step({ ...idle, throttle: f.hover().throttle / 2 }, true)
      expect(gear.phase).toBe('supported')
      expect(ship.fuel).toBe(before.fuel)
      let burns = 0
      while (burns < 600 && gear.phase !== 'free') {
        const z = pose.position.z
        f.step(full, true)
        burns++
        expect(pose.position.z - z).toBeLessThan(0.3)
        expect(ship.landed).toBe(false)
      }
      expect(gear.phase, gear.message).toBe('free')
      expect(gear.stats().releaseGap).toBeGreaterThan(4)
      expect(pose.velocity.z).toBeGreaterThan(0)
      expect(before.fuel - ship.fuel).toBeCloseTo((burns * dt * thrust) / engineExhaust(0), 7)
      const released = structuredClone(ship)
      expect(gear.step(f.time, dt, 0, full, up, true)).toBe(false)
      expect(ship).toEqual(released)
      const orbit = createOrbitStepper(sol, surface)
      const pilot = createPilot()
      try {
        const result: StepResult = { frameId: '', reason: 'normal', seconds: 0, rails: false }
        const burn = pilot.plan(ship, full, up, 0, null)
        orbit.advance(ship, id, burn, f.time, dt, false, result)
        pilot.commit(ship, result.seconds)
        expect(result).toMatchObject({ frameId: id, seconds: dt, rails: false })
        expect(norm(ship.position)).toBeGreaterThan(norm(released.position))
        expect(norm(sub(ship.velocity, released.velocity))).toBeLessThan(0.4)
        expect(released.fuel - ship.fuel).toBeCloseTo((dt * thrust) / engineExhaust(0), 9)
      } finally {
        pilot.dispose()
        orbit.dispose()
      }
    } finally {
      gear.dispose()
    }
  },
  15000,
)

// The patch under the gear after braking westward on Mars. Start the
// final drop with the residual tilt from Rate and no engine input.
function marsTouchdown(vertical: number) {
  const f = approach('mars', vertical, 0, 103.4, -20.205171652340994, 163.43548281907854)
  f.pose.position.z = 8.3
  const half = (0.085 * Math.PI) / 360
  Object.assign(f.pose.attitude, { x: 0, y: Math.cos(half), z: Math.sin(half) })
  f.bridge.toInertial(f.pose, f.ship)
  return f
}

it('rolls off a loaded diagonal on Mars before accepting support or a saved landing', async () => {
  const f = marsTouchdown(-0.5)
  const { gear, ship, body, surface } = f
  try {
    gear.enter(body, start)
    await ready(gear)
    for (let i = 0; i < 240; i++) f.step()
    expect(gear.stats()).toMatchObject({ settling: true, loadedMask: 9, nearPads: 2, streak: 0 })
    expect(ship.landed).toBe(false)

    // Even at rest, the diagonal alone cannot validate an imported flight.
    const claimed = structuredClone(ship)
    claimed.landed = true
    f.bridge.toInertial({ ...f.pose, velocity: vec(), angularVelocity: vec() }, claimed)
    expect(() => verifyParkedSupport(body, claimed, surface, f.time)).toThrow('Unsupported landing')
    await expect(
      restoreLandingGear(claimed, surface, body, f.time, new AbortController().signal),
    ).rejects.toThrow(/does not match the ground/)

    for (let i = 0; i < 60 * 30 && gear.phase === 'contact'; i++) f.step()
    expect(gear.phase, gear.message).toBe('supported')
    expect(gear.stats().nearPads).toBeGreaterThanOrEqual(3)
    expect(gear.stats().streak).toBeGreaterThanOrEqual(120)
    expect(gear.stats().bearing).toBeGreaterThanOrEqual(60)
    expect(ship).toMatchObject({ landed: true, integrity: 1, fuel: 103.4 })
    verifyParkedSupport(body, ship, surface, f.time)
    for (let i = 0; i < 120 && gear.phase !== 'free'; i++) f.step(full, true)
    expect(gear.phase).toBe('free')
    expect(gear.stats().releaseGap).toBeGreaterThan(4)
    expect(ship.fuel).toBeLessThan(103.4)
    expect(f.pose.velocity.z).toBeGreaterThan(0)
  } finally {
    gear.dispose()
  }
})

it('still registers a hard impact on the same Mars terrain', async () => {
  const f = marsTouchdown(-3)
  try {
    f.gear.enter(f.body, start)
    await ready(f.gear)
    for (let i = 0; i < 60 && f.gear.phase === 'contact'; i++) f.step()
    expect(f.gear.phase).toBe('crashed')
    expect(f.gear.stats().peakImpact).toBeGreaterThan(2)
    expect(f.ship).toMatchObject({ landed: false, integrity: 0 })
  } finally {
    f.gear.dispose()
  }
})

it('moves the terrain patch under a lateral hover without replaying time or impulse', async () => {
  const f = approach('moon', 0, 0.49)
  const { gear, pose, body, ship } = f
  try {
    gear.enter(body, start)
    await ready(gear)
    const height = vi.spyOn(f.surface, 'height')
    let kg = ship.fuel
    for (let i = 0; i < 1200; i++) {
      const command = f.hover()
      kg -= (thrust * command.throttle * dt) / engineExhaust(0)
      f.step(command)
    }
    expect(pose.position.x).toBeCloseTo(9.8, 1)
    expect(pose.velocity.x).toBeCloseTo(0.49, 3)
    expect(ship.fuel).toBeCloseTo(kg, 8)
    expect(gear.phase).toBe('contact')
    expect(gear.stats()).toMatchObject({ ticks: 1200, peakImpact: 0 })
    // One centre and one new 49 by 49 grid, after moving more than 8 m.
    expect(height).toHaveBeenCalledTimes(1 + 49 ** 2)
  } finally {
    gear.dispose()
  }
})

it('rejects a floating landed pose without modifying the save', async () => {
  const f = approach('earth', 0)
  const saved: Ship = { ...f.ship, landed: true }
  const gear = createLandingGear(saved, f.surface)
  const before = structuredClone(saved)
  try {
    gear.enter(f.body, f.time)
    await ready(gear)
    expect(gear.phase).toBe('fault')
    expect(gear.step(f.time, dt, 0, full, up, true)).toBe(false)
    await expect(
      restoreLandingGear(saved, f.surface, f.body, f.time, new AbortController().signal),
    ).rejects.toThrow(/ground/)
    expect(saved).toEqual(before)
  } finally {
    gear.dispose()
    f.gear.dispose()
  }
})

it.each(['earth', 'moon'])(
  'reopens a real %s landing and lifts off without a second enter',
  async (id) => {
    const f = approach(id, -0.7, 0.45, 13000, 0, 0)
    try {
      await land(f)
      const saved = structuredClone(f.ship)
      f.gear.dispose()
      const abort = new AbortController()
      const cancelled = restoreLandingGear(saved, f.surface, f.body, f.time, abort.signal)
      abort.abort()
      await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
      const restored = await restoreLandingGear(
        saved,
        f.surface,
        f.body,
        f.time,
        new AbortController().signal,
      )
      try {
        expect(restored.phase).toBe('supported')
        expect(saved).toEqual(f.ship)
        let time = f.time
        for (let i = 0; i < 120 && restored.phase !== 'free'; i++) {
          expect(restored.step(time, dt, 2, full, up, true)).toBe(true)
          time += dt
          expect(saved.landed).toBe(false)
        }
        expect(restored.phase).toBe('free')
        expect(saved.fuel).toBeLessThan(f.ship.fuel)
        expect(saved.deltaV).toBe(engineExhaust(2) * Math.log1p(saved.fuel / saved.dryMass))
      } finally {
        restored.dispose()
      }
    } finally {
      f.gear.dispose()
    }
  },
)

it('lets the pilot arrest a descent below 3 m and pays for steering and thrust', async () => {
  const f = approach('moon')
  const { gear, body, ship, pose } = f
  try {
    gear.enter(body, f.time)
    await ready(gear)
    const before = ship.fuel
    f.step({ ...idle, pitch: 0.5, strafe: 1 })
    expect(pose.velocity.x).toBeGreaterThan(0)
    expect(norm(pose.angularVelocity)).toBeGreaterThan(0.001)
    expect(before - ship.fuel).toBeCloseTo((3000 * dt) / (300 * 9.80665), 9)
    for (let i = 0; i < 100 && gear.phase === 'contact'; i++) f.step(full)
    expect(gear.phase).toBe('free')
    expect(gear.stats().peakImpact).toBe(0)
    expect(pose.position.z).toBeGreaterThan(12)
    expect(pose.velocity.z).toBeGreaterThan(0)
  } finally {
    gear.dispose()
  }
})

it('uses the inertial aim to correct a tilted approach and settles again after a cut launch', async () => {
  const f = approach('moon', -0.45, 0.3)
  const { gear, ship, pose } = f
  const half = (2 * Math.PI) / 180
  pose.attitude.x = Math.cos(half)
  pose.attitude.w = Math.sin(half)
  f.bridge.toInertial(pose, ship)
  ship.hold = 'target'
  try {
    await land(f)
    const parked = ship.fuel
    for (let i = 0; i < 6; i++) f.step(full, true)
    expect(gear.phase).toBe('lifting')
    expect(pose.velocity.z).toBeGreaterThan(0)
    expect(parked - ship.fuel).toBeCloseTo((6 * dt * thrust) / engineExhaust(0), 9)
    const left = ship.fuel
    for (let i = 0; i < 900 && gear.phase !== 'supported'; i++) f.step()
    expect(gear.phase).toBe('supported')
    expect(gear.stats().streak).toBeGreaterThanOrEqual(120)
    expect(ship.fuel).toBe(left)
  } finally {
    gear.dispose()
  }
})

it('crashes on excessive sideways slip even when the descent rate is safe', async () => {
  const f = approach('earth', -0.55, 3)
  try {
    f.gear.enter(f.body, f.time)
    await ready(f.gear)
    for (let i = 0; i < 300 && f.gear.phase === 'contact'; i++) f.step(f.hover())
    expect(f.gear.phase).toBe('crashed')
    expect(f.gear.message).toMatch(/Hard landing/)
    expect(f.gear.stats().peakImpact).toBeGreaterThan(0)
    expect(f.gear.stats().peakImpact).toBeLessThan(2)
    expect(f.ship.landed).toBe(false)
    expect(f.ship.integrity).toBe(0)
  } finally {
    f.gear.dispose()
  }
})

it('charges the last fraction of a burn and commits a real crash once', async () => {
  const f = approach('earth', -1, 0, 0.01)
  const drop = approach('earth', -1, 0, 0.01)
  const { body, gear, ship } = f
  try {
    for (const { gear } of [f, drop]) {
      gear.enter(body, f.time)
      await ready(gear)
    }
    f.step(full)
    drop.step()
    const gain = f.pose.velocity.z - drop.pose.velocity.z
    expect(gain).toBeCloseTo(engineExhaust(0) * Math.log1p(0.01 / ship.dryMass), 4)
    expect(ship.fuel).toBe(0)
    expect(ship.deltaV).toBe(0)
    expect(f.pose.velocity.z).toBeLessThan(-1.1)
    for (let i = 0; i < 90 && gear.phase === 'contact'; i++) f.step(full)
    expect(gear.phase).toBe('crashed')
    expect(gear.stats().peakImpact).toBeGreaterThan(5)
    expect(gear.stats().spent).toBe(0.01)
    expect(ship).toMatchObject({ landed: false, integrity: 0 })
    const end = structuredClone(ship)
    expect(gear.step(f.time, dt, 0, full, up, true)).toBe(false)
    expect(ship).toEqual(end)
  } finally {
    drop.gear.dispose()
    gear.dispose()
  }
})

it('keeps a dry, saved ship on rotating support and refuses launch without freezing time', async () => {
  const f = approach('earth', 0, 0, 0)
  f.pose.position.z = 8
  f.bridge.toInertial(f.pose, f.ship)
  f.ship.landed = true
  const gear = await restoreLandingGear(
    f.ship,
    f.surface,
    f.body,
    start,
    new AbortController().signal,
  )
  const p = { ...f.ship.position }
  try {
    expect(gear.step(start, dt, 0, full, up, true)).toBe(true)
    expect(gear.phase).toBe('supported')
    expect(gear.message).toMatch(/empty/)
    expect(f.ship.landed).toBe(true)
    expect(norm(sub(p, f.ship.position))).toBeGreaterThan(1)
    expect(f.ship.fuel).toBe(0)
  } finally {
    gear.dispose()
    f.gear.dispose()
  }
})

it('faults cleanly if terrain cannot be sampled or the control trial is invalid', async () => {
  const f = approach('moon')
  const before = structuredClone(f.ship)
  const missing = createLandingGear(f.ship, {
    height() {
      throw Error('Unavailable')
    },
  })
  try {
    missing.enter(f.body, start)
    await ready(missing)
    expect(missing.phase).toBe('fault')
    expect(missing.step(start, dt, 0, full, up, false)).toBe(false)
    f.gear.enter(f.body, start)
    await ready(f.gear)
    expect(f.gear.step(start, dt, 0, { ...full, roll: NaN }, up, false)).toBe(false)
    expect(f.gear.phase).toBe('fault')
    expect(f.ship).toEqual(before)
  } finally {
    missing.dispose()
    f.gear.dispose()
  }
})
