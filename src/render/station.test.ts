import { DirectionalLight, Mesh, Quaternion, Raycaster, Scene, Vector3 } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import type { PortId, StationView } from '../core/contracts'
import {
  collarOffset,
  portIds,
  portNames,
  portPose,
  stagingRange,
  stationRange,
} from '../core/ports'
import { limits } from '../core/runtime/residency'
import { radius, sample } from './precision/route'
import { createStation } from './station'
import { Hull } from './stationHull'

function setup(id: PortId = 'earth') {
  const scene = new Scene()
  const renderer = createStation(scene)
  const { session } = sample(400000)
  const body = { ...session.flight.primary.body, id }
  const primary = { ...session.flight.primary, body }
  const pose = portPose()
  pose.position.y = radius + 400000
  const station = { id, pose, range: stagingRange, selected: false, ready: false, docked: false }
  const flight = { ...session.flight, primary, station: station as StationView | null }
  const settings = { ...session.settings }
  const current = { ...session, flight, settings }
  const origin = {
    id: 'rebase',
    parent: primary.frame,
    position: new Vector3().copy(pose.position),
    velocity: new Vector3(),
  }
  const eye = {
    id: 'eye',
    parent: origin,
    position: new Vector3(0, 0, stagingRange),
    velocity: new Vector3(),
  }
  const sun = new Vector3(0, 1, 0)
  const update = () => {
    renderer.update(current, eye, sun)
    scene.updateMatrixWorld()
    return renderer.stats()
  }
  const mesh = () => scene.getObjectByName(portNames[station.id]) as Mesh
  return { scene, renderer, flight, settings, body, station, pose, eye, sun, update, mesh }
}

test('places the lip relative to the rebased eye and rotates the whole model with the borrowed pose', () => {
  const { scene, renderer, pose, eye, update, mesh } = setup()
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.68)
  pose.attitude = q
  pose.up = new Vector3(0, 1, 0).applyQuaternion(q)
  pose.out = new Vector3(0, 0, 1).applyQuaternion(q)
  eye.position.set(0.00013, -1.02345, 16.002)
  const before = structuredClone(pose)
  update()
  expect(scene.children).toHaveLength(1)
  expect(mesh().position.distanceTo(eye.position.clone().negate())).toBeLessThan(1e-8)
  expect(
    new Vector3(0, 0, 1).transformDirection(mesh().matrixWorld).distanceTo(pose.out),
  ).toBeLessThan(1e-9)
  expect(structuredClone(pose)).toEqual(before)
  pose.position.x += 21.001
  update()
  expect(mesh().position.x).toBeCloseTo(21.001 - eye.position.x, 9)
  renderer.dispose()
})

test('the station builder accepts exactly 40,000 vertices and rejects the next write', () => {
  const hull = new Hull()
  // Each step, including the closing seam, adds one pair of vertices.
  hull.band(0, 0, 1, 1, 1, 19_999)
  expect(() => hull.box(0, 0, 0, 0, 1, 1, 1)).toThrow(
    new RangeError('Station vertex budget exceeded'),
  )
  const { geometry } = hull.finish()
  expect(geometry.getAttribute('position').count).toBe(40_000)
  expect(geometry.getIndex()!.count).toBe(19_999 * 6)
  geometry.dispose()
})

test('a band stopped at the vertex budget only indexes complete segments', () => {
  const hull = new Hull()
  expect(() => hull.band(0, 0, 1, 1, 1, 20_000)).toThrow(
    new RangeError('Station vertex budget exceeded'),
  )
  const { geometry } = hull.finish()
  const count = geometry.getAttribute('position').count
  const indices = geometry.getIndex()!
  expect(indices.array.every((i) => i < count)).toBe(true)
  expect(indices.count).toBe(19_999 * 6)
  geometry.dispose()
})

test.each(portIds)(
  '%s uses one bounded draw and a clear approach cylinder on the Low upload budget',
  (id) => {
    const { renderer, scene, eye, station, settings, update, mesh } = setup(id)
    settings.preset = 'low'
    const near = update()
    const hull = mesh()
    expect(scene.children).toEqual([hull])
    expect(hull).toBeInstanceOf(Mesh)
    expect(hull.castShadow || hull.receiveShadow).toBe(false)
    expect(Array.isArray(hull.material)).toBe(false)
    const { geometry, material } = hull
    const position = geometry.getAttribute('position')
    const index = geometry.index!
    const bytes = Object.values(geometry.attributes).reduce(
      (sum, attribute) => sum + attribute.array.byteLength,
      index.array.byteLength,
    )
    // Leave the renderer's 64 KiB headroom plus the largest star-order refresh.
    expect(bytes + 2 * 65536).toBeLessThanOrEqual(limits.low.upload)
    let maxR = 0,
      front = 0,
      bore = Infinity,
      litLip = -Infinity,
      back = Infinity
    for (let i = 0; i < geometry.drawRange.count; i++) {
      const v = index.getX(i)
      const r = Math.hypot(position.getX(v), position.getY(v))
      const z = position.getZ(v)
      maxR = Math.max(maxR, r)
      if (z >= -4) front = Math.max(front, r)
      litLip = Math.max(litLip, z)
      back = Math.min(back, z)
    }
    // A long brace could cross the plane between vertices. Clip each
    // crossing edge to measure the front envelope. For the bore, bound
    // each face by its projection on the radial axis of its centroid.
    const face = [new Vector3(), new Vector3(), new Vector3()]
    const radial = new Vector3()
    for (let i = 0; i < geometry.drawRange.count; i += 3) {
      for (let j = 0; j < 3; j++) face[j]!.fromBufferAttribute(position, index.getX(i + j))
      if (face.every((p) => p.z < -4)) continue
      for (let j = 0; j < 3; j++) {
        const a = face[j]!
        const b = face[(j + 1) % 3]!
        if (Math.min(a.z, b.z) >= -4 || Math.max(a.z, b.z) <= -4) continue
        const t = (-4 - a.z) / (b.z - a.z)
        front = Math.max(front, Math.hypot(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t))
      }
      if (face.every((p) => p.z < -0.8)) continue
      radial.copy(face[0]!).add(face[1]!).add(face[2]!).setZ(0).normalize()
      for (const p of face) bore = Math.min(bore, radial.dot(p))
    }
    expect(maxR).toBeLessThanOrEqual(55)
    expect(back).toBeGreaterThanOrEqual(-42)
    expect(litLip).toBe(0)
    expect(front).toBeLessThanOrEqual(4.5)
    // Worst case at the -0.30 m gap, 5° tilt and 0.65 m radial offset.
    const probeSweep = 0.65 + 8.6 * Math.sin((5 * Math.PI) / 180) + Math.hypot(0.6, 0.24) + 0.036
    expect(bore).toBeGreaterThan(probeSweep)
    expect(bore).toBeGreaterThanOrEqual(2.2)
    expect(near.stationTriangles).toBeGreaterThan(0)
    station.range = 2500
    eye.position.z = 2500
    const distant = update()
    expect(distant.stationTriangles).toBeGreaterThan(0)
    expect(distant.stationTriangles).toBeLessThan(Number(near.stationTriangles))
    expect(mesh().material).toBe(material)
    eye.position.z = 960
    expect(update().stationTriangles).toBe(distant.stationTriangles)
    eye.position.z = 899
    expect(update().stationTriangles).toBe(near.stationTriangles)
    eye.position.z = 960
    expect(update().stationTriangles).toBe(near.stationTriangles)
    expect(mesh().geometry).toBe(geometry)
    expect(mesh().material).toBe(material)
    renderer.dispose()
  },
)

test('the receiver appears only on capture and accepts either probe at any roll', () => {
  const { renderer, eye, station, update, mesh } = setup()
  eye.position.set(0, 0, 0)
  station.range = collarOffset
  station.ready = true
  update()
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1), 0, 4)
  function depth(r: number, a: number) {
    ray.ray.origin.set(Math.cos(a) * r, Math.sin(a) * r, 1)
    return ray.intersectObject(mesh())[0]!.point.z
  }
  expect(depth(2.4, 0.01)).toBeCloseTo(0, 6)
  expect(depth(0, 0)).toBeLessThan(-2)
  for (const a of [0.09, 1.4, 2.7, 4.5, 5.8]) expect(depth(2.2, a)).toBeLessThan(-0.8)
  station.docked = true
  expect(update().stationLights).toBe('berthed')
  const probeRadius = Math.hypot(0.6, 0.24)
  for (const a of [0, 0.82, 1.45, 2.2, 3.1, 4.35, 5.84]) {
    for (const r of [probeRadius - 0.036, probeRadius, probeRadius + 0.036]) {
      const seat = depth(r, a)
      expect(seat).toBeLessThanOrEqual(collarOffset - 8.6)
      expect(seat).toBeGreaterThan(collarOffset - 8.61)
    }
    expect(depth(0.9, a)).toBeGreaterThan(-0.1)
  }
  station.docked = false
  station.ready = false
  update()
  expect(depth(probeRadius, 0.42)).toBeLessThan(-2)
  renderer.dispose()
})

test('keeps the runway and seal available in eclipse and suppresses chase during warp or reduced motion', () => {
  const { renderer, flight, sun, station, settings, update } = setup()
  expect(update()).toMatchObject({
    station: 'Meridian',
    stationLights: 'open',
    stationChase: false,
    stationDaylight: 1,
  })
  station.selected = true
  sun.negate()
  expect(update()).toMatchObject({
    stationLights: 'approach',
    stationChase: true,
    stationDaylight: 0,
  })
  settings.reducedMotion = true
  expect(update().stationChase).toBe(false)
  settings.reducedMotion = false
  flight.warp = 10
  expect(update().stationChase).toBe(false)
  flight.warp = 1
  station.ready = true
  expect(update()).toMatchObject({ stationLights: 'ready', stationChase: false })
  renderer.dispose()
})

test('leaves the shared scene and ship light intact on transfer, range exit and teardown', () => {
  const { scene, renderer, station, body, flight, update, mesh } = setup()
  const key = new DirectionalLight()
  scene.add(key)
  const release = () => {
    const hull = mesh()
    if (Array.isArray(hull.material)) throw new Error('Expected one station material')
    return [vi.spyOn(hull.geometry, 'dispose'), vi.spyOn(hull.material, 'dispose')]
  }
  flight.station = null
  expect(update().station).toBe('none')
  expect(scene.children).toEqual([key])
  flight.station = station
  update()
  const retired = release()
  body.id = 'moon'
  expect(update().station).toBe('none')
  station.id = 'moon'
  expect(update().station).toBe('Far Lantern')
  retired.push(...release())
  station.range = stationRange + 1
  expect(update().stationTriangles).toBe(0)
  expect(scene.children).toEqual([key])
  station.range = stationRange
  update()
  retired.push(...release())
  flight.station = null
  update()
  expect(scene.children).toEqual([key])
  flight.station = station
  update()
  retired.push(...release())
  renderer.dispose()
  renderer.dispose()
  expect(update().stationLights).toBe('hidden')
  expect(scene.children).toEqual([key])
  for (const call of retired) expect(call).toHaveBeenCalledOnce()
  key.dispose()
})
