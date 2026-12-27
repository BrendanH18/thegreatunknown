import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, it } from 'vitest'
import { relativeState } from '../core'
import type { SandboxOrbit } from '../core/contracts'
import { createEphemeris } from '../physics'
import { solarSystem } from '../universe'
import { arrivalTime, circularStart, createCamera } from './arrival'
import { approaching, checkOrbit, frameSandboxOrbit, sandboxStart } from './journeyOrbit'
import { translation } from './telemetry'

const system = solarSystem()
const starts = ['moon', 'mars', 'jupiter', 'saturn'] as const

it.each(starts)('places a circular %s orbit clear of rings and moon encounters', (id) => {
  const tree = createEphemeris(system)
  const { ship, time } = sandboxStart(system, 'sandbox', id)
  tree.sample(time)
  const { body, soi } = tree.sources.find((s) => s.body.id === id)!
  const r = new Vector3().copy(ship.position)
  const v = new Vector3().copy(ship.velocity)
  const distance = r.length()
  expect(ship.frameId).toBe(id)
  expect(ship.fuel).toBe(18_000)
  expect(distance).toBeLessThan(soi * 0.3)
  expect(distance).toBeGreaterThan(body.radius + (body.atmosphere?.top ?? 0))
  if (body.rings) expect(distance).toBeGreaterThan(body.rings[1])
  expect((v.lengthSq() * distance) / body.mu).toBeCloseTo(1, 12)
  const light = translation()
  relativeState(tree.frame('sun'), tree.frame(id), light)
  expect(new Vector3().copy(light.position).normalize().dot(r) / distance).toBeGreaterThan(0.25)
  expect(v.normalize().dot(r.normalize())).toBeCloseTo(0, 12)
  expect(() => checkOrbit(system, ship, time)).not.toThrow()
  expect(approaching(system, ship, time, 42, false)).toBe(false)
  for (const source of tree.sources) {
    const { parentId, orbit } = source.body
    if (parentId !== id || !orbit) continue
    const far = (orbit.periapsis * (1 + orbit.eccentricity)) / (1 - orbit.eccentricity)
    expect(distance < orbit.periapsis - source.soi || distance > far + source.soi).toBe(true)
  }
})

it('keeps the checkpoint when a burn from the Saturn overlook reaches either neighbouring moon', () => {
  const { ship, time } = sandboxStart(system, 'sandbox', 'saturn')
  const circular = new Vector3().copy(ship.velocity)
  // The overlook sits between Tethys and Dione. Lowering periapsis or
  // raising apoapsis into either band makes the future coast uncertain.
  for (const factor of [0.94, 1.02]) {
    ship.velocity = circular.clone().multiplyScalar(factor)
    expect(approaching(system, ship, time, 42, false)).toBe('unchecked')
  }
})

it('keeps a checkpoint for Mars orbits that can hit Phobos outside its sphere of influence', () => {
  const tree = createEphemeris(system)
  const mars = system.bodies.find((body) => body.id === 'mars')!
  const { body, soi } = tree.sources.find((source) => source.body.id === 'phobos')!
  expect(soi).toBeLessThan(body.radius)
  const { periapsis, eccentricity } = body.orbit!
  const apoapsis = (periapsis * (1 + eccentricity)) / (1 - eccentricity)
  const gap = (soi + body.radius) / 2
  for (const r of [periapsis - gap, apoapsis + gap]) {
    const ship = circularStart(mars, arrivalTime, r - mars.radius, 0, 0, 90)
    expect(approaching(system, ship, arrivalTime, 42, false)).toBe('unchecked')
  }
})

it.each(starts)('keeps %s in frame across rotation without steering the pilot', (id) => {
  const tree = createEphemeris(system)
  const { ship, time } = sandboxStart(system, 'sandbox', id)
  tree.sample(time)
  const body = tree.sources.find((s) => s.body.id === id)!.body
  const before = structuredClone(ship)
  expect(frameSandboxOrbit(system, 'sandbox', before)).toBe(true)
  expect(frameSandboxOrbit(system, 'sol', before)).toBe(false)
  for (const radii of [1.1, 50]) {
    const position = new Vector3().copy(ship.position).setLength(body.radius * radii)
    expect(frameSandboxOrbit(system, 'sandbox', { ...ship, position })).toBe(false)
  }
  const camera = createCamera(tree, ship, body)
  for (const aspect of [1.6, 390 / 844]) {
    const pose = camera(ship, 'chase', aspect, 51, 0, 0)
    const local = new Vector3()
      .copy(pose.position)
      .negate()
      .applyQuaternion(new Quaternion().copy(pose.attitude).invert())
    const halfHeight = -local.z * Math.tan((Math.PI * pose.fov) / 360)
    expect(halfHeight).toBeGreaterThan(0)
    expect(Math.abs(local.x) / (halfHeight * aspect)).toBeLessThan(0.5)
    expect(local.y / halfHeight).toBeGreaterThan(0)
    expect(local.y / halfHeight).toBeLessThan(0.5)
    const cockpit = camera(ship, 'cockpit', aspect, 51, 0, 0)
    expect(cockpit.attitude).toMatchObject(ship.attitude)
    expect(cockpit.position).toMatchObject(ship.position)
  }
  expect(ship).toEqual(before)
})

it('rejects custom insertions for campaigns, unknown worlds and non-solar systems', () => {
  for (const mode of ['sol', 'unknown'] as const)
    expect(() => sandboxStart(system, mode, 'mars')).toThrow()
  for (const id of ['earth', 'sun', 'pluto', 'constructor'])
    expect(() => sandboxStart(system, 'sandbox', id as SandboxOrbit)).toThrow()
  const other = { ...system, star: { ...system.star, id: 'another' } }
  expect(() => sandboxStart(other, 'sandbox', 'saturn')).toThrow()
})
