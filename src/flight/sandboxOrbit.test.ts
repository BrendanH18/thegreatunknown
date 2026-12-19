import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, it } from 'vitest'
import type { SandboxOrbit } from '../core/contracts'
import { createEphemeris } from '../physics'
import { solarSystem } from '../universe'
import { arrivalTime, createCamera } from './arrival'
import { checkOrbit, sandboxStart } from './journeyOrbit'

const system = solarSystem()
const starts = ['moon', 'mars', 'jupiter', 'saturn'] as const

it.each(starts)('places a circular %s orbit clear of rings and moon encounters', (id) => {
  const tree = createEphemeris(system)
  tree.sample(arrivalTime)
  const ship = sandboxStart(system, 'sandbox', id, arrivalTime)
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
  expect(v.normalize().dot(r.normalize())).toBeCloseTo(0, 12)
  expect(() => checkOrbit(system, ship, arrivalTime)).not.toThrow()
  for (const source of tree.sources) {
    const { parentId, orbit } = source.body
    if (parentId !== id || !orbit) continue
    const far = (orbit.periapsis * (1 + orbit.eccentricity)) / (1 - orbit.eccentricity)
    expect(distance < orbit.periapsis - source.soi || distance > far + source.soi).toBe(true)
  }
})

it.each(starts)('keeps %s in frame across rotation without steering the pilot', (id) => {
  const tree = createEphemeris(system)
  tree.sample(arrivalTime)
  const ship = sandboxStart(system, 'sandbox', id, arrivalTime)
  const body = tree.sources.find((s) => s.body.id === id)!.body
  const before = structuredClone(ship)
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
    expect(() => sandboxStart(system, mode, 'mars', arrivalTime)).toThrow()
  for (const id of ['earth', 'sun', 'pluto', 'constructor'])
    expect(() => sandboxStart(system, 'sandbox', id as SandboxOrbit, arrivalTime)).toThrow()
  const other = { ...system, star: { ...system.star, id: 'another' } }
  expect(() => sandboxStart(other, 'sandbox', 'saturn', arrivalTime)).toThrow()
})
