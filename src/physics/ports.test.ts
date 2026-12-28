import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, it } from 'vitest'
import type { PortId, ShipLog } from '../core/contracts'
import {
  collarOffset,
  dockReading,
  emptyShipLog,
  portNames,
  portPose,
  stagingRange,
} from '../core/ports'
import { arrivalTime, arrive } from '../flight/arrival'
import { checkOrbit, sandboxStart } from '../flight/journeyOrbit'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { makePort, readDock, seatShip, verifyBerth } from './ports'

const sol = solarSystem()
const starts = ['earth', 'moon', 'mars', 'jupiter', 'saturn'] as const

function start(id: PortId) {
  const body = sol.bodies.find((body) => body.id === id)!
  const opening = id === 'earth' ? arrive(body, false) : sandboxStart(sol, 'sandbox', id)
  const port = makePort(sol, id)!
  const pose = portPose()
  port.sample(opening.time, pose)
  return { ...opening, body, port, pose }
}

function logAt(bodyId: PortId, time: number): ShipLog {
  return {
    ...emptyShipLog(),
    berth: { bodyId, time },
    calls: [{ bodyId, first: time, last: time, count: 1 }],
  }
}

it.each(starts)('distinguishes range change from closing along the %s collar axis', (id) => {
  const { pose, ship } = start(id)
  const r = dockReading()
  // The same 1 m/s push opens the range ahead of the station and
  // closes it behind. A cross-track pass is momentarily at closest range.
  ship.velocity = new Vector3().copy(pose.velocity).add(pose.out)
  for (const side of [-1, 1]) {
    ship.position = new Vector3().copy(pose.position).addScaledVector(pose.out, side * 26_000)
    readDock(ship, pose, r)
    expect(r.rangeRate).toBeCloseTo(side, 8)
    expect(r.closing).toBeCloseTo(-1, 8)
  }
  ship.position = new Vector3().copy(pose.position).addScaledVector(pose.right, 3000)
  readDock(ship, pose, r)
  expect(r.rangeRate).toBeCloseTo(0, 8)
  expect(r.closing).toBeCloseTo(-1, 8)
  ship.position = new Vector3().copy(pose.position)
  readDock(ship, pose, r)
  expect(r.rangeRate).toBe(0)
})

it.each(starts)('trails the real %s opening by 160 m on the same circular orbit', (id) => {
  const { body, port, pose, ship, time } = start(id)
  expect(port).toMatchObject({ bodyId: id, name: portNames[id], world: body.name, mu: body.mu })
  const radius = new Vector3().copy(ship.position).length()
  const normal = new Vector3().crossVectors(ship.position, ship.velocity).normalize()
  const angle = -stagingRange / radius
  const p = new Vector3().copy(ship.position).applyAxisAngle(normal, angle)
  const v = new Vector3().copy(ship.velocity).applyAxisAngle(normal, angle)
  expect(Math.abs(port.radius - radius)).toBeLessThan(1e-6)
  expect(p.distanceTo(pose.position)).toBeLessThan(1e-6)
  expect(v.distanceTo(pose.velocity)).toBeLessThan(1e-9)
  expect(port.period).toBeCloseTo(2 * Math.PI * Math.sqrt(radius ** 3 / body.mu), 7)
  const r = dockReading()
  readDock(ship, pose, r)
  expect(r.range).toBeCloseTo(160, 5)
  expect(r.gap).toBeCloseTo(151.6, 5)
  expect(r.offset).toBeLessThan(0.003)
  expect(Math.hypot(r.closing, r.drift)).toBeLessThan(1e-8)
  expect(r.ready).toBe(false)

  const next = portPose()
  port.sample(time + port.period / 4, next)
  expect(p.copy(pose.out).multiplyScalar(radius).distanceTo(next.position)).toBeLessThan(1e-4)
  expect(
    v
      .copy(next.out)
      .multiplyScalar(Math.sqrt(body.mu / radius))
      .distanceTo(next.velocity),
  ).toBeLessThan(1e-9)
  expect(normal.distanceTo(next.right)).toBeLessThan(1e-12)
  expect(normal.multiplyScalar((2 * Math.PI) / port.period).distanceTo(next.spin)).toBeLessThan(
    1e-12,
  )
  for (const [local, inertial] of [
    [new Vector3(1, 0, 0), next.right],
    [new Vector3(0, 1, 0), next.up],
    [new Vector3(0, 0, 1), next.out],
  ] as const) {
    expect(local.applyQuaternion(next.attitude).distanceTo(inertial)).toBeLessThan(1e-12)
  }
  port.sample(time - port.period, next)
  expect(p.copy(pose.position).distanceTo(next.position)).toBeLessThan(1e-4)
  port.sample(time, next)
  expect(next).toEqual(pose)
})

it.each(starts)('restores a moving %s berth at save time without changing inventory', (id) => {
  const { port, pose, ship, time } = start(id)
  ship.fuel = 52
  ship.integrity = 0.6
  ship.heat = 0.2
  const before = structuredClone(ship)
  const log = logAt(id, time)
  seatShip(ship, pose)
  const savedTime = time + 1234.25
  expect(() => verifyBerth(sol, ship, savedTime, log)).toThrow()
  port.sample(savedTime, pose)
  seatShip(ship, pose)
  expect(ship).toMatchObject({
    hold: 'damp',
    landed: false,
    frameId: id,
    attitude: pose.attitude,
    heat: before.heat,
    integrity: before.integrity,
    fuel: before.fuel,
    deltaV: before.deltaV,
    dryMass: before.dryMass,
  })
  const arm = new Vector3().copy(pose.out).multiplyScalar(collarOffset)
  const point = new Vector3().addVectors(pose.position, arm)
  const speed = new Vector3().crossVectors(pose.spin, arm).add(pose.velocity)
  const spin = new Vector3().copy(ship.angularVelocity).applyQuaternion(ship.attitude)
  expect(point.distanceTo(ship.position)).toBeLessThan(1e-7)
  expect(speed.distanceTo(ship.velocity)).toBeLessThan(1e-10)
  expect(spin.distanceTo(pose.spin)).toBeLessThan(1e-12)
  const saved = JSON.parse(JSON.stringify(ship)) as typeof ship
  expect(() => checkOrbit(sol, saved, savedTime)).not.toThrow()
  expect(() => verifyBerth(solarSystem(), saved, savedTime, log)).not.toThrow()
  expect(saved).toEqual(ship)
  expect(() => verifyBerth(sol, saved, savedTime + 1 / 60, log)).toThrow()
})

it('limits stations to available Sol bodies and refuses invalid epochs', () => {
  for (const id of ['sun', 'venus', 'constructor', '__proto__', '']) {
    expect(makePort(sol, id)).toBeNull()
  }
  expect(makePort({ ...sol, star: { ...sol.star, id: 'another' } }, 'earth')).toBeNull()
  expect(makePort({ ...sol, bodies: [] }, 'mars')).toBeNull()
  const port = makePort(sol, 'earth')!
  expect(() => port.sample(NaN, portPose())).toThrow()
})

it('reads signed drift in a spinning frame and allows a rolled approach', () => {
  const { pose, ship } = start('earth')
  const roll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 2.1)
  const q = new Quaternion().copy(pose.attitude).multiply(roll)
  ship.attitude = q
  ship.angularVelocity = new Vector3().copy(pose.spin).applyQuaternion(q.clone().invert())
  const arm = new Vector3()
    .copy(pose.out)
    .multiplyScalar(collarOffset + 0.4)
    .addScaledVector(pose.right, -0.3)
    .addScaledVector(pose.up, 0.4)
  ship.position = new Vector3().addVectors(pose.position, arm)
  ship.velocity = new Vector3()
    .crossVectors(pose.spin, arm)
    .add(pose.velocity)
    .addScaledVector(pose.right, 0.06)
    .addScaledVector(pose.up, -0.08)
    .addScaledVector(pose.out, -0.2)
  const r = dockReading()
  readDock(ship, pose, r)
  expect(r.right).toBeCloseTo(-0.3, 8)
  expect(r.up).toBeCloseTo(0.4, 8)
  expect(r.offset).toBeCloseTo(0.5, 8)
  expect(r.gap).toBeCloseTo(0.4, 8)
  expect(r.range).toBeCloseTo(Math.hypot(8.8, 0.5), 8)
  expect(r.across).toBeCloseTo(0.06, 10)
  expect(r.vertical).toBeCloseTo(-0.08, 10)
  expect(r.drift).toBeCloseTo(0.1, 10)
  expect(r.closing).toBeCloseTo(0.2, 10)
  expect(r.angle).toBeCloseTo(0, 10)
  expect(r.spin).toBeCloseTo(0, 10)
  expect(r).toMatchObject({ aligned: true, ready: true, warning: '' })
})

function capture({ gap = 0, offset = 0, closing = 0, drift = 0, tilt = 0, spin = 0 }) {
  const pose = portPose()
  const ship = createShip('earth', pose)
  ship.position.z = collarOffset + gap
  ship.position.x = offset
  ship.velocity.z = -closing
  ship.velocity.y = drift
  ship.attitude = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (tilt * Math.PI) / 180)
  ship.angularVelocity.z = (spin * Math.PI) / 180
  const r = dockReading()
  readDock(ship, pose, r)
  return r
}

it('admits the closed boundary and gives specific recovery cues outside it', () => {
  expect(capture({ gap: -0.3, closing: -0.08 }).ready).toBe(true)
  expect(
    capture({ gap: 0.85, closing: 0.3, offset: 0.65, drift: 0.16, tilt: 5, spin: 0.9 }).ready,
  ).toBe(true)
  for (const [input, cue] of [
    [{ gap: -0.301 }, /back away/i],
    [{ gap: 0.851 }, /close/i],
    [{ offset: 0.651 }, /centre/i],
    [{ closing: -0.081 }, /moving away/i],
    [{ closing: 0.301 }, /brake/i],
    [{ drift: 0.161 }, /drift/i],
    [{ tilt: 5.01 }, /aim/i],
    [{ spin: 0.901 }, /spin/i],
  ] as const) {
    const r = capture(input)
    expect(r.ready).toBe(false)
    expect(r.warning).toMatch(cue)
  }
  expect(capture({ tilt: 180 }).angle).toBeCloseTo(180)
})

it('accepts a free flight and rejects contradictory, stale or unsafe berth claims', () => {
  const { ship, pose, time } = start('earth')
  const log = logAt('earth', arrivalTime)
  expect(() => verifyBerth(sol, ship, time, emptyShipLog())).not.toThrow()
  seatShip(ship, pose)
  const verify = (candidate = ship, record = log) => verifyBerth(sol, candidate, time, record)
  const q = ship.attitude
  expect(() => verify({ ...ship, attitude: { x: -q.x, y: -q.y, z: -q.z, w: -q.w } })).not.toThrow()
  for (const change of [
    { position: { ...ship.position, x: ship.position.x + 0.01 } },
    { velocity: { ...ship.velocity, y: ship.velocity.y - 0.01 } },
    { angularVelocity: { x: 0, y: 0, z: 0 } },
    { attitude: new Quaternion().copy(q).multiply(new Quaternion(0, 0, 1, 0)) },
    { frameId: 'moon' },
    { hold: 'manual' },
    { landed: true },
    { integrity: 0 },
    { fuel: NaN },
    { heat: Infinity },
    { position: { x: NaN, y: 0, z: 0 } },
  ] as const)
    expect(() => verify({ ...ship, ...change })).toThrow()
  expect(() => verify(ship, { ...log, calls: [] })).toThrow()
  expect(() => verify(ship, logAt('earth', time + 1))).toThrow()
  expect(() => verify(ship, { ...log, calls: logAt('earth', time - 1).calls })).toThrow()
  expect(() => verify(ship, logAt('moon', time))).toThrow()
  expect(() =>
    verifyBerth({ ...sol, star: { ...sol.star, id: 'fake' } }, ship, time, log),
  ).toThrow()
})
