import { Quaternion, Vector3 } from 'three/webgpu'
import { describe, expect, it, onTestFinished } from 'vitest'
import { createSurface } from '../autopilot/surface'
import { bodyOf, inOrbit, system, terrain, tick } from '../autopilot/surfaceFlight.fixture'
import { createGround } from '../autopilot/surfaceGround'
import type {
  Controls,
  LandingDemand,
  LandingMode,
  LandingReading,
  Ship,
  StepResult,
} from '../core/contracts'
import { bodyRotation } from '../core/frames'
import { createEntry } from '../flight/entry'
import { createOrbitStepper } from '../physics'
import { conic } from '../physics/kepler'
import { cross, inner, norm, times } from '../physics/vectors'
import { rotate } from './attitude'
import { createPilot, createShip } from './index'
import { createLandingPilot } from './landingPilot'

const idle: Controls = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
const demand = (mode: LandingMode, vertical = 0, east = 0, north = 0): LandingDemand => ({
  mode,
  vertical,
  east,
  north,
})
const nose = { x: 0, y: 0, z: -1 }

/** Measure the moving ENU frame independently of the assist. The host owns
 * hold, accepted time, fuel and heat. Use ordinary flight right down to
 * the gear boundary and start takeoff at the actual resting height. */
function flight(id: string, gap: number, vertical = 0, east = 0, north = 0, latitude = 38) {
  const body = bodyOf(id)
  const time = 21_074_220
  const rotation = new Quaternion()
  bodyRotation(body, time, rotation)
  const lat = (latitude * Math.PI) / 180
  const local = new Vector3(Math.cos(lat), 0, Math.sin(lat))
  const up = local.clone().applyQuaternion(rotation)
  const eastAxis = new Vector3(0, 1, 0).applyQuaternion(rotation)
  const northAxis = new Vector3().crossVectors(up, eastAxis)
  const radius = body.radius + terrain.height(body, local) + 8 + gap
  const position = up.clone().multiplyScalar(radius)
  const spin = times(body.pole, body.spinRate)
  const velocity = new Vector3()
    .copy(cross(spin, position))
    .addScaledVector(up, vertical)
    .addScaledVector(eastAxis, east)
    .addScaledVector(northAxis, north)
  const ship = createShip(id, { position, velocity })
  const { x, y, z, w } = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), up)
  ship.attitude = { x, y, z, w }
  return flying(ship, time)
}

function flying(ship: Ship, epoch: number) {
  const id = ship.frameId
  const body = bodyOf(id)
  const cell = createGround(body, terrain)
  const stepper = createOrbitStepper(system, terrain)
  const pilot = createPilot()
  const assist = createLandingPilot(stepper.sources)
  const step: StepResult = { frameId: id, reason: 'normal', seconds: 0, rails: false }
  let time = epoch
  const heat = createEntry(ship)
  onTestFinished(() => {
    heat.dispose()
    pilot.dispose()
    stepper.dispose()
  })
  const axis = { ...nose }
  const relative = new Vector3()
  const spin = times(body.pole, body.spinRate)
  const up = new Vector3()
  const eastAxis = new Vector3()
  const northAxis = new Vector3()
  const enu = {
    bodyId: id,
    name: body.name,
    eligible: true,
    hazard: '',
    slope: 0,
    tilt: 0,
    latitude: 0,
    longitude: 0,
    gravity: 0,
    gap: 0,
    vertical: 0,
    east: 0,
    north: 0,
    up,
    eastAxis,
    northAxis,
  } satisfies LandingReading

  function read() {
    const now = cell.read(ship, time)
    up.copy(now.up)
    eastAxis.crossVectors(body.pole, up).normalize()
    northAxis.crossVectors(up, eastAxis)
    relative.crossVectors(spin, ship.position).negate().add(ship.velocity)
    enu.gravity = now.gravity
    enu.gap = now.clearance - 8
    enu.vertical = now.vertical
    enu.east = relative.dot(eastAxis)
    enu.north = relative.dot(northAxis)
    rotate(ship.attitude, nose, axis)
    enu.tilt = (Math.acos(Math.min(1, inner(axis, up))) * 180) / Math.PI
    return enu
  }
  function plan(request: LandingDemand, raw = idle) {
    return assist.plan(body, ship, read(), request, raw, 0)
  }
  function fly(request: LandingDemand, raw = idle, seconds = tick) {
    const solution = plan(request, raw)
    const { aim, controls, outcome } = solution
    if (outcome === 'abort') throw new Error(solution.message)
    if (outcome === 'orbit') return solution
    if (aim && Math.abs(norm(aim) - 1) > 1e-9) throw new Error('Invalid target')
    ship.hold = aim ? 'target' : 'manual'
    const trial = pilot.plan(ship, controls, aim ?? nose, 0, null)
    stepper.advance(ship, id, trial, time, seconds, false, step, heat.trial)
    if (step.reason === 'surface' || step.frameId !== id) throw new Error('Lost flight')
    if (seconds > tick && (step.seconds !== seconds || heat.trial.bodyId || step.rails))
      throw new Error('Interrupted orbital coast')
    heat.prepare(step.seconds, 0)
    pilot.commit(ship, step.seconds)
    if (heat.commit()) pilot.refresh(ship, 0)
    time += step.seconds
    return solution
  }
  function run(request: LandingDemand, seconds: number, raw = idle) {
    for (let i = 0; i < 60 * seconds; i++) fly(request, raw)
    return read()
  }
  return { ship, body, assist, plan, fly, run, read }
}

function orbitalHover(path: ReturnType<typeof inOrbit>) {
  const leg = path.toSteering(createSurface({ program: 'descend', clearance: 250 }))
  if (leg.kind !== 'steer') throw new Error('No braking leg')
  path.steer(leg.steering, () => leg.steering.status().phase.startsWith('Hover'))
  const f = flying(path.ship, path.time)
  expect(f.read().gap).toBeGreaterThan(239)
  expect(f.read().gap).toBeLessThan(245)
  return f
}

describe('landing pilot', () => {
  it('leaves the pilot in full control and keeps Level throttle manual', () => {
    const f = flight('moon', 20)
    const before = structuredClone(f.ship)
    const raw = {
      ...idle,
      throttle: 0.37,
      pitch: 0.3,
      yaw: 1,
      roll: -1,
      strafe: -0.8,
      lift: 1,
      surge: 0.5,
    }
    const result = f.plan(demand('manual'), raw)
    expect(result.controls).toBe(raw)
    expect(result.aim).toBeNull()
    const next = f.plan(demand('level'), { ...idle, throttle: raw.throttle })
    expect(next).toBe(result)
    expect(next.controls.throttle).toBe(raw.throttle)
    expect(inner(next.aim!, f.read().up)).toBeGreaterThan(0.999)
    expect(f.ship).toEqual(before)
  })

  it('trims drift in Level without changing the selected throttle', () => {
    const f = flight('moon', 20, 0, 0.45, -0.35)
    const raw = { ...idle, throttle: 0.163 }
    const g = f.run(demand('level'), 15, raw)
    expect(Math.hypot(g.east, g.north)).toBeLessThan(0.02)
    expect(f.assist.stats()).toMatchObject({ mode: 'level', throttle: 0.163 })
  })

  it('waits for rotation to settle and warns the pilot over unsuitable ground', () => {
    const f = flight('moon', 8)
    f.ship.angularVelocity.x = 0.15
    expect(f.plan(demand('approach')).outcome).toBe('flying')
    f.ship.angularVelocity.x = 0
    const g = { ...f.read(), hazard: 'Steep slope' }
    const solution = createLandingPilot().plan(f.body, f.ship, g, demand('approach'), idle, 0)
    expect(solution.outcome).toBe('hold')
    expect(solution.message).toContain('move')
    expect(solution.controls.throttle).toBeGreaterThan(0)
  })

  it('takes the live orbital hover to 8 m, then passes a manual descent to the gear boundary', () => {
    const f = orbitalHover(inOrbit('moon', 104_000, 0, 0, 90))
    const left = f.ship.fuel
    f.run(demand('approach'), 35)
    expect(f.plan(demand('approach')).outcome).toBe('hold')
    const descent = demand('rate', -0.45)
    f.run(descent, 4)
    const manual = demand('manual')
    const raw = { ...idle, throttle: f.plan(descent).controls.throttle }
    for (let i = 0; i < 12 * 60 && f.read().gap > 3; i++) f.fly(manual, raw)
    const ground = f.read()
    expect(f.ship.hold).toBe('manual')
    expect(ground.gap).toBeLessThanOrEqual(3)
    expect(ground.gap).toBeGreaterThan(2.9)
    expect(ground.vertical).toBeGreaterThan(-0.6)
    expect(ground.vertical).toBeLessThan(-0.3)
    expect(Math.hypot(ground.east, ground.north)).toBeLessThan(0.1)
    expect(ground.tilt).toBeLessThan(1)
    expect(f.ship.fuel).toBeLessThan(left)
  }, 30_000)

  it('turns a misaligned falling ship upright before lighting the engine', () => {
    const f = flight('moon', 350, -3)
    const downward = f.read().up.clone().negate()
    const { x, y, z, w } = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), downward)
    f.ship.attitude = { x, y, z, w }
    expect(f.plan(demand('ascent'))).toMatchObject({ outcome: 'abort', aim: null })
    const request = demand('approach')
    const turn = f.plan(request)
    expect(turn.aim).not.toBeNull()
    expect(turn.controls.throttle).toBe(0)
    f.run(request, 70)
    expect(f.plan(request).outcome).toBe('hold')
  }, 15_000)

  it('cuts the assist at real tank depletion and leaves manual controls available', () => {
    const f = flight('moon', 40)
    f.ship.fuel = 0.001
    const request = demand('rate')
    f.fly(request)
    expect(f.ship.fuel).toBe(0)
    expect(f.plan(request)).toMatchObject({ outcome: 'abort', controls: idle, aim: null })
    const raw = { ...idle, throttle: 1 }
    expect(f.plan(demand('manual'), raw).controls).toBe(raw)
  })

  it('releases an active launch immediately and forgets it on reset', () => {
    const f = flight('moon', 0)
    f.ship.landed = true
    const ascent = demand('ascent')
    expect(f.plan(ascent).controls.throttle).toBeCloseTo(1)
    f.ship.landed = false
    f.run(ascent, 2)
    const left = f.ship.fuel
    const up = f.read().vertical
    const coast = f.run(demand('manual'), 1)
    expect(coast.vertical).toBeLessThan(up)
    expect(f.ship.fuel).toBe(left)
    // Only a new launch needs fuel for all of the climb.
    expect(f.plan(ascent).controls.throttle).toBeGreaterThan(0)
    f.ship.fuel = 1
    const { controls, outcome } = f.plan(ascent)
    expect(outcome).toBe('flying')
    expect(controls.throttle).toBeGreaterThan(0)
    f.assist.reset()
    expect(controls.throttle).toBe(0)
    expect(f.assist.stats()).toMatchObject({ mode: 'manual', throttle: 0 })
    expect(f.plan(ascent).outcome).toBe('abort')
  })

  it.each([
    [0, 'orbit', 'Orbit low but clear · thrust off'],
    [-60, 'abort', 'Orbit not safe · check periapsis'],
  ])(
    'judges an orbit below the planned height by its low point (%d m/s)',
    (fall, outcome, message) => {
      const f = flight('moon', 100)
      const ascent = demand('ascent')
      expect(f.plan(ascent).outcome).toBe('flying')
      const { mu, radius } = bodyOf('moon')
      const r = radius + 34_000
      const { up, eastAxis } = f.read()
      const u = up.clone()
      const e = eastAxis.clone()
      const move = (vertical: number, along: number) => {
        Object.assign(f.ship.position, times(u, r))
        f.ship.velocity = {
          x: vertical * u.x + along * e.x,
          y: vertical * u.y + along * e.y,
          z: vertical * u.z + along * e.z,
        }
      }
      // Past the vertical part of the climb and coasting, then level at the top.
      move(300, 1500)
      f.plan(ascent)
      f.plan(ascent)
      move(fall, Math.sqrt(mu / r) + 2)
      expect(f.plan(ascent)).toMatchObject({ outcome, message, aim: null })
    },
  )

  it.each(['earth', 'titan', 'phobos'])('declines an unsupported launch from %s', (id) => {
    const f = flight(id, 0)
    const before = structuredClone(f.ship)
    const result = f.plan(demand('ascent'))
    expect(result).toMatchObject({ outcome: 'abort', controls: idle, aim: null })
    if (id === 'earth') expect(result.message).toContain('Δv')
    expect(f.ship).toEqual(before)
  })

  it('checks the actual tank before launch and reports a shortfall', () => {
    const f = flight('moon', 0)
    f.ship.fuel = 1000
    const result = f.plan(demand('ascent'))
    expect(result.outcome).toBe('abort')
    expect(result.message).toContain('Δv')
    expect(result.aim).toBeNull()
    expect(result.controls.throttle).toBe(0)
  })

  it.each(['moon', 'mars', 'earth'])(
    'brakes above %s and settles at the pad gap',
    (id) => {
      const f = flight(id, 242, -8, 3, -2)
      const request = demand('approach')
      let min = Infinity
      for (let i = 0; i < 120 * 60; i++) {
        const solution = f.fly(request)
        const { gap } = f.read()
        min = Math.min(min, gap)
        if (solution.outcome === 'hold') break
      }
      expect(f.plan(request).outcome).toBe('hold')
      const reading = f.run(request, 10)
      expect(min).toBeGreaterThan(7.5)
      expect(reading.gap).toBeCloseTo(8, 1)
      expect(Math.hypot(reading.vertical, reading.east, reading.north)).toBeLessThan(0.03)
      expect(reading.tilt).toBeLessThan(0.5)
      expect(f.ship.fuel).toBeLessThan(18_000)
    },
    15_000,
  )

  it('directs orbital traffic to the flight computer and warns about a late brake', () => {
    const fast = flight('moon', 1000, -2, 1200)
    const approach = demand('approach')
    expect(fast.plan(approach).message).toContain('Descend')
    expect(fast.plan(approach)).toMatchObject({ outcome: 'abort', controls: idle, aim: null })
    const late = flight('earth', 30, -5)
    const solution = late.plan(approach)
    expect(solution.message).toContain('Impact risk')
    expect(solution.controls.throttle).toBe(1)
  })

  it('keeps the local drift limit and offers Rate where Descend has no parking orbit', () => {
    const f = flight('enceladus', 4050, -80, 48, 64)
    const plan = (north: number) =>
      f.assist.plan(f.body, f.ship, { ...f.read(), east: 48, north }, demand('approach'), idle, 0)
    expect(plan(64).outcome).toBe('flying')
    expect(plan(64.01)).toMatchObject({
      outcome: 'abort',
      message: expect.stringMatching(/80 m.s.*Rate → Zero rates/),
      controls: idle,
      aim: null,
    })
    expect(f.plan(demand('rate')).outcome).toBe('flying')
  })

  it('limits rate commands to 10 m/s vertically and 5 m/s on each horizontal axis', () => {
    const f = flight('moon', 500)
    const g = f.run(demand('rate', -30, 15, -15), 25)
    expect(g.vertical).toBeCloseTo(-10, 1)
    expect(g.east).toBeCloseTo(5, 1)
    expect(g.north).toBeCloseTo(-5, 1)
  }, 15_000)

  it.each(['moon', 'mars', 'earth'])(
    'tracks rates above %s and releases for a manual descent',
    (id) => {
      const f = flight(id, 32)
      const moved = f.run(demand('rate', -0.5, 1, -1), 12)
      expect(moved.east).toBeCloseTo(1, 1)
      expect(moved.north).toBeCloseTo(-1, 1)
      expect(moved.vertical).toBeCloseTo(-0.5, 1)
      const steady = f.run(demand('rate'), 15)
      expect(Math.hypot(steady.vertical, steady.east, steady.north)).toBeLessThan(0.02)
      f.run(demand('approach'), 20)
      const hover = f.plan(demand('approach'))
      expect(hover.outcome).toBe('hold')
      const manual = demand('manual')
      const trim = { ...idle, throttle: hover.controls.throttle * 0.95 }
      f.run(manual, 1, trim)
      expect(f.ship.hold).toBe('manual')
      expect(f.read().vertical).toBeLessThan(-0.05)
    },
    15_000,
  )

  it.each(['moon', 'mars', 'europa'])(
    'climbs from %s and pays for a clear orbit',
    (id) => {
      // Europa has to pay for the descent and ascent from one half tank.
      const f = id === 'europa' ? orbitalHover(inOrbit(id, 94_000, 5, 70, 80, 9000)) : flight(id, 0)
      if (id === 'europa') {
        f.run(demand('approach'), 40)
        expect(f.plan(demand('approach')).outcome).toBe('hold')
      }
      const ascent = demand('ascent')
      let coastFuel = 0
      for (let i = 0; i < 1500 * 60; i++) {
        const solution = f.fly(ascent)
        if (solution.outcome !== 'orbit') {
          if (solution.controls.throttle === 0 && norm(f.ship.position) > f.body.radius + 10_000)
            coastFuel = f.ship.fuel
          continue
        }
        expect(solution.aim).toBeNull()
        expect(solution.controls.throttle).toBe(0)
        const orbit = conic(f.ship, f.body.mu)
        expect(orbit.periapsis).toBeGreaterThan(
          f.body.radius + (f.body.atmosphere?.top ?? 0) + 20_000,
        )
        expect(orbit.apoapsis).not.toBeNull()
        expect(orbit.eccentricity).toBeLessThan(0.02)
        expect(f.ship.fuel).toBeLessThan(14_000)
        expect(f.ship.fuel).toBeLessThan(coastFuel - 100)
        expect(f.ship.fuel).toBeGreaterThan(0)
        expect(f.ship.integrity).toBe(1)
        if (id === 'mars') expect(f.ship.heat).toBeGreaterThan(0)
        // Coast in unpowered one-second numerical steps for one period.
        const fuel = f.ship.fuel
        const manual = demand('manual')
        for (let t = 0; t < orbit.period!; t++) f.fly(manual, idle, 1)
        expect(f.ship.fuel).toBe(fuel)
        const after = conic(f.ship, f.body.mu)
        expect(after.apoapsis).not.toBeNull()
        expect(after.periapsis).toBeGreaterThan(
          f.body.radius + (f.body.atmosphere?.top ?? 0) + 20_000,
        )
        return
      }
      throw new Error('Ascent did not finish')
    },
    45_000,
  )
})
