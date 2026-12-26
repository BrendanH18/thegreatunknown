import { Vector3 } from 'three/webgpu'
import { expect, it, onTestFinished } from 'vitest'
import type { DockInput, DockMode, DockReading, PortId, StepResult } from '../core/contracts'
import { collarOffset, dockReading, pilotRange, portIds, portPose } from '../core/ports'
import { arrive } from '../flight/arrival'
import { flightSurface, sandboxStart } from '../flight/journeyOrbit'
import { createOrbitStepper } from '../physics'
import { makePort, readDock, seatShip } from '../physics/ports'
import { solarSystem } from '../universe/sol'
import { createDockPilot } from './dockPilot'
import { createPilot } from './index'

const system = solarSystem()
const earth = system.bodies.find((body) => body.id === 'earth')!
const idle = { forward: 0, right: 0, up: 0 }
const forward = { ...idle, forward: 1 }
const dt = 1 / 60

// Only the initial conditions vary. Advance the real pilot and ship in
// the full gravity field against the independently moving station.
function flight(id: PortId = 'earth') {
  const { ship, time } = id === 'earth' ? arrive(earth, false) : sandboxStart(system, 'sandbox', id)
  const port = makePort(system, id)!
  const pose = portPose()
  const r = dockReading()
  const pilot = createPilot()
  const assist = createDockPilot()
  const stepper = createOrbitStepper(system, flightSurface(1))
  const step: StepResult = { seconds: 0, frameId: id, rails: false, reason: 'normal' }
  let ticks = 0
  onTestFinished(() => {
    assist.dispose()
    pilot.dispose()
    stepper.dispose()
  })

  function read() {
    port.sample(time + ticks / 60, pose)
    readDock(ship, pose, r)
  }
  read()

  function place({
    gap = 0,
    right = 0,
    up = 0,
    closing = 0,
    across = 0,
    vertical = 0,
  }: Partial<DockReading>) {
    const arm = new Vector3()
      .copy(pose.out)
      .multiplyScalar(collarOffset + gap)
      .addScaledVector(pose.right, right)
      .addScaledVector(pose.up, up)
    ship.position = new Vector3().addVectors(pose.position, arm)
    ship.velocity = new Vector3()
      .crossVectors(pose.spin, arm)
      .add(pose.velocity)
      .addScaledVector(pose.out, -closing)
      .addScaledVector(pose.right, across)
      .addScaledVector(pose.up, vertical)
    read()
  }

  function tick(mode: DockMode, input: DockInput = idle, align = false) {
    const solution = assist.plan(ship, pose, r, mode, input, align)
    const { aim, controls } = solution
    if (controls.pitch || controls.yaw || controls.roll || controls.throttle)
      throw new Error('Unexpected torque or main engine command')
    ship.hold = aim ? 'target' : 'damp'
    const trial = pilot.plan(ship, controls, aim ?? pose.out, 0, null)
    stepper.advance(ship, id, trial, time + ticks / 60, dt, false, step)
    if (step.seconds !== dt || step.frameId !== id || step.rails)
      throw new Error('Interrupted orbital flight')
    pilot.commit(ship, step.seconds)
    ticks++
    read()
    return solution
  }

  function run(mode: DockMode, seconds: number, input = idle, align = false) {
    let message = ''
    for (let i = 0; i < seconds * 60; i++) message = tick(mode, input, align).message
    return message
  }

  return { r, pose, ship, pilot, assist, place, tick, run, read }
}

it('flies signed manual jets in port axes through a misaligned hull and releases to coast', () => {
  const { r, ship, pose, assist, pilot } = flight()
  const before = structuredClone({ r, ship, pose })
  const input = { forward: 0.5, right: -0.25, up: 0.75 }
  const manual = assist.plan(ship, pose, r, 'manual', input, false)
  expect(manual.aim).toBeNull()
  const thrust = pilot.plan(ship, manual.controls, pose.out, 0, null)
  const a = new Vector3()
  thrust.accelerationAt(0, a)
  const full = 1500 / (ship.dryMass + ship.fuel)
  expect(a.dot(pose.right)).toBeCloseTo(full * input.right, 12)
  expect(a.dot(pose.up)).toBeCloseTo(full * input.up, 12)
  expect(a.dot(pose.out)).toBeCloseTo(-full * input.forward, 12)
  expect({ r, ship, pose }).toEqual(before)
  pilot.commit(ship, dt)
  expect(ship.fuel).toBeLessThan(before.ship.fuel)
  const coast = assist.plan(ship, pose, r, 'manual', idle, false)
  expect(coast).toBe(manual)
  expect(pilot.plan(ship, coast.controls, pose.out, 0, null).active).toBe(false)
})

it('turns from the opening attitude with paid torque and no automatic translation', () => {
  const f = flight()
  expect(f.r.angle).toBeGreaterThan(150)
  const { aim } = f.tick('manual', idle, true)
  expect(new Vector3().copy(aim!).dot(f.pose.out)).toBeCloseTo(-1, 7)
  expect(f.pilot.stats().translationKgS).toBe(0)
  expect(f.pilot.stats().torqueKgS).toBeGreaterThan(0)
  expect(f.r.angle).toBeGreaterThan(150)
  f.run('manual', 20, idle, true)
  expect(f.r.angle).toBeLessThan(0.2)
  expect(f.r.spin).toBeLessThan(0.1)
  expect(f.r.gap).toBeCloseTo(151.6, 1)
  expect(f.ship.fuel).toBeLessThan(18_000)
  expect(f.tick('manual').aim).toBeNull()
  expect(f.ship.hold).toBe('damp')
})

it('flies the entire Earth approach by hand with Align, coast and Brake', () => {
  const f = flight()
  // Check the instruments four times a second. Coast to the braking cue,
  // then take out the remaining radial offset with a pulse and a stop.
  f.run('manual', 24, forward, true)
  expect(f.r.closing).toBeCloseTo(1.5, 1)
  for (let i = 0; i < 400; i++) {
    if (f.run('manual', 0.25, idle, true).includes('Brake now')) break
  }
  expect(f.r.gap).toBeGreaterThan(20)
  expect(f.r.gap).toBeLessThan(30)
  f.run('brake', 28, idle, true)
  expect(f.r.up).toBeLessThan(-10)
  const halfway = f.r.up / 2
  for (let i = 0; i < 100 && f.r.up < halfway; i++) {
    f.run('manual', 0.25, { ...idle, up: 1 }, true)
  }
  f.run('brake', 20, idle, true)
  expect(f.r.offset).toBeLessThan(0.65)
  expect(f.r.gap).toBeGreaterThan(3)
  expect(f.r.drift).toBeLessThan(0.01)
  f.run('manual', 3, forward, true)
  for (let i = 0; i < 240 && f.r.gap > 0.8; i++) f.run('manual', 0.25, idle, true)
  expect(f.r.closing).toBeCloseTo(0.19, 2)
  expect(f.r.ready).toBe(true)
  expect(f.tick('manual', idle, true).message).toContain('Capture')
}, 20_000)

it.each(portIds)(
  'flies from the %s opening and holds in the capture envelope until commanded',
  (id) => {
    const f = flight(id)
    let elapsed = 0
    while (!f.r.ready && elapsed < 150 * 60) {
      f.tick('approach')
      elapsed++
    }
    expect(f.r.ready).toBe(true)
    expect(f.r.gap).toBeGreaterThan(0.4)
    expect(f.r.closing).toBeLessThan(0.2)
    expect(f.ship.hold).toBe('target')
    for (let i = 0; i < 30 * 60; i++) {
      const solution = f.tick('approach')
      if (!f.r.ready || !solution.message.includes('Capture')) throw new Error('Lost readiness')
    }
    expect(f.r.gap).toBeCloseTo(0.4, 2)
    expect(f.r.offset).toBeLessThan(0.01)
    expect(Math.hypot(f.r.closing, f.r.drift)).toBeLessThan(0.001)
    expect(f.ship.fuel).toBeLessThan(17_975)
    expect(f.ship.fuel).toBeGreaterThan(17_900)
  },
  20_000,
)

it.each([
  { gap: -0.2, up: 0, fuel: 18_000 },
  { gap: 0.4, up: 0.64, fuel: 1500 },
])('keeps capture available when Approach takes over at a $gap m gap', ({ gap, up, fuel }) => {
  const f = flight()
  f.ship.fuel = fuel
  f.pilot.refresh(f.ship, 0)
  seatShip(f.ship, f.pose)
  f.place({ gap, up })
  expect(f.r.ready).toBe(true)
  for (let i = 0; i < 25 * 60; i++) {
    f.tick('approach')
    if (!f.r.ready) throw new Error(f.r.warning)
  }
  expect(f.r.gap).toBeCloseTo(0.4, 2)
  expect(f.r.offset).toBeLessThan(0.01)
})

it('cancels motion in all three station axes without centring or turning in Brake', () => {
  const f = flight()
  f.place({ gap: 60, right: -12, up: 5, closing: 1, across: 0.5, vertical: -0.25 })
  expect(f.tick('brake', forward).aim).toBeNull()
  f.run('brake', 25)
  expect(Math.hypot(f.r.drift, f.r.closing)).toBeLessThan(0.001)
  expect(f.r.offset).toBeGreaterThan(5)
  expect(f.r.angle).toBeGreaterThan(150)
  const { gap, right, up } = f.r
  f.run('brake', 10, idle, true)
  expect(f.r.gap).toBeCloseTo(gap, 2)
  expect(f.r.right).toBeCloseTo(right, 2)
  expect(f.r.up).toBeCloseTo(up, 2)
  expect(f.ship.hold).toBe('target')
})

it.each([
  { gap: 5, right: -17, up: 11, closing: 0.2, across: 0.18, vertical: -0.42 },
  { gap: 10, right: 0, up: 40, closing: 1, across: 0, vertical: 0 },
])(
  'brakes before the lip and centres from ($right, $up) m in the port plane',
  (initial) => {
    const f = flight()
    f.place(initial)
    expect(f.r.offset).toBeCloseTo(Math.hypot(initial.right, initial.up), 6)
    let minimum = Infinity
    for (let i = 0; i < 110 * 60; i++) {
      f.tick('approach')
      if (f.r.offset > 0.65) minimum = Math.min(minimum, f.r.gap)
    }
    expect(minimum).toBeLessThan(Infinity)
    expect(minimum).toBeGreaterThan(1.5)
    expect(f.r.ready).toBe(true)
    expect(f.r.gap).toBeCloseTo(0.4, 1)
    expect(f.r.offset).toBeLessThan(0.01)
  },
  20_000,
)

it('backs clear after an overshoot, matches motion and permits a second approach', () => {
  const f = flight()
  f.place({ gap: -0.4, right: 0.4, up: -0.1, closing: 0.12 })
  expect(f.r.ready).toBe(false)
  expect(f.tick('retreat').message).toMatch(/braking/i)
  expect(f.r.closing).toBeLessThan(0.12)
  f.run('retreat', 70)
  expect(f.r.gap).toBeGreaterThan(25)
  expect(Math.hypot(f.r.closing, f.r.drift)).toBeLessThan(0.01)
  f.run('approach', 80)
  expect(f.r.ready).toBe(true)
  expect(f.ship.fuel).toBeLessThan(18_000)
}, 20_000)

it('releases the rotating seat under jet power and forgets the retreat point on reset', () => {
  const f = flight()
  seatShip(f.ship, f.pose)
  f.read()
  f.run('retreat', 65)
  expect(f.r.gap).toBeCloseTo(30, 1)
  expect(f.assist.stats()).toMatchObject({ mode: 'retreat', aligning: false })
  f.assist.reset()
  expect(f.assist.stats()).toMatchObject({ mode: 'manual', jets: 0 })
  f.tick('retreat')
  expect(f.assist.stats().jets).toBeGreaterThan(0.9)
})

it.each([
  { gap: 0.4, right: 0, up: 0, side: 1 },
  { gap: -63, right: -5, up: 8, side: -1 },
  { gap: -20, right: 140, up: -3, side: 1 },
])(
  'moves away from the closest end of the station from $gap m and brakes clear',
  ({ gap, right, up, side }) => {
    const f = flight()
    f.place({ gap, right, up })
    for (let i = 0; i < 120 * 60; i++) {
      const { clear } = f.tick('clear')
      if (clear) break
      if (f.r.gap < 0 && f.r.gap > -62.4 && f.r.offset < 66)
        throw new Error('Guidance cut across the fender')
    }
    expect(f.tick('clear').clear).toBe(true)
    expect(Math.sign(f.r.right)).toBe(side)
    expect(f.r.offset).toBeGreaterThan(Math.max(124, Math.abs(right) - 1))
    expect(f.r.drift).toBeLessThan(0.01)
    expect(Math.abs(f.r.closing)).toBeLessThan(0.01)
    expect(f.ship.fuel).toBeLessThan(18000)
    expect(f.tick('manual').clear).toBe(false)
  },
  15000,
)

it('brakes beyond the retreat mark without flying back towards the port', () => {
  const f = flight()
  f.place({ gap: 2, closing: -2.5 })
  f.run('retreat', 50, idle, true)
  expect(f.r.gap).toBeGreaterThan(48)
  expect(f.r.angle).toBeLessThan(1)
  const { gap } = f.r
  f.run('retreat', 10, idle, true)
  expect(f.r.gap).toBeCloseTo(gap, 2)
  expect(Math.hypot(f.r.closing, f.r.drift)).toBeLessThan(0.001)
})

it('leaves an exhausted tank empty and clears any previous jet or aim demand', () => {
  const f = flight()
  f.ship.fuel = 0.001
  f.tick('approach')
  expect(f.ship.fuel).toBe(0)
  for (const mode of ['approach', 'brake', 'manual', 'retreat', 'clear'] as const) {
    const solution = f.tick(mode, forward, true)
    expect(solution.aim).toBeNull()
    expect(solution.message).toMatch(/propellant/i)
    expect(f.pilot.stats()).toMatchObject({ translationKgS: 0, torqueKgS: 0 })
    expect(f.ship.fuel).toBe(0)
  }
})

it('approaches from the edge of local range with a lighter ship moving away', () => {
  const f = flight()
  f.ship.fuel = 1500
  f.pilot.refresh(f.ship, 0)
  f.place({ gap: 950, right: 150, up: -140, closing: -0.5, across: 1, vertical: 0.1 })
  expect(f.r.range).toBeGreaterThan(970)
  expect(f.r.range).toBeLessThan(pilotRange)
  f.run('approach', 200)
  expect(f.r.ready).toBe(true)
  expect(f.r.gap).toBeCloseTo(0.4, 1)
  expect(f.ship.fuel).toBeLessThan(1500)
  expect(f.ship.fuel).toBeGreaterThan(0)
}, 20_000)
