import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import type { Voyage } from '../core/contracts'
import { arrive, createCamera } from '../flight/arrival'
import { createEphemeris } from '../physics'
import { solarSystem } from '../universe/sol'
import { openEarthCamera, type EarthCameraOptions } from './earthCamera'
import { earthPose, type EarthFrame } from './earthCameraPose'
import { sample } from './precision/route'

test('only explicit rows lower admission, before touching the canvas or requesting coast data', async () => {
  const sol = solarSystem()
  const MiB = 1024 ** 2
  const getContext = vi.fn(() => null)
  const canvas = { getContext } as unknown as HTMLCanvasElement
  const options: EarthCameraOptions = {
    earth: sol.bodies.find((b) => b.id === 'earth')!,
    sun: sol.bodies[0]!,
    voyage: { sol, authority: { homeId: 'sun' } } as Voyage,
    signal: new AbortController().signal,
    failed: vi.fn(),
    loadCoast: vi.fn(),
    uploadBytes: 4 * MiB,
  }
  const compact = { ...options, coastTransfer: 'rows' as const, uploadBytes: MiB }
  for (const uploadBytes of [MiB, 4 * MiB - 1, Infinity])
    await expect(openEarthCamera(canvas, { ...options, uploadBytes })).rejects.toThrow(/4 MiB/)
  for (const uploadBytes of [0, MiB - 1, MiB + 0.5, NaN, Infinity])
    await expect(openEarthCamera(canvas, { ...compact, uploadBytes })).rejects.toThrow(/1 MiB/)
  await expect(
    openEarthCamera(canvas, { ...options, coastTransfer: 'other' as 'rows' }),
  ).rejects.toThrow(/Invalid coast/)
  expect(getContext).not.toHaveBeenCalled()
  for (const accepted of [options, compact])
    await expect(openEarthCamera(canvas, accepted)).rejects.toThrow(/presentation canvas/)
  expect(getContext).toHaveBeenCalledTimes(2)
  expect(options.loadCoast).not.toHaveBeenCalled()
})

function fixture() {
  const tree = createEphemeris(solarSystem())
  const primary = tree.sources.find((s) => s.body.id === 'earth')!
  const { time, ship } = arrive(primary.body, false)
  tree.sample(time)
  const mount = createCamera(tree, ship)(ship, 'chase', 16 / 9, 51, 0, 0)
  const camera = new PerspectiveCamera(51, 16 / 9)
  camera.quaternion.copy(mount.attitude)
  const observer = {
    id: 'eye',
    parent: primary.frame,
    position: new Vector3().copy(mount.position),
    velocity: ship.velocity,
  }
  const { session } = sample(400000)
  const flight = { ...session.flight, primary, ship, time, sources: tree.sources }
  const q: EarthFrame = {
    sample: {
      primary: primary.frame,
      source: tree.frame('sun'),
      camera,
      observer,
      time,
      pixelHeight: 270,
      allowance: 4194304,
    },
    width: 480,
    height: 270,
    session: { ...session, flight, view: 'chase' },
  }
  return { q, observer, ship, primary, tree }
}
test('uses the eye including the arm, preserving caller pose and ship on a paused slew', () => {
  const { q, ship, observer } = fixture()
  const before = structuredClone(ship)
  const base = q.sample.camera.quaternion.clone()
  const pose = earthPose()
  pose.update(q)
  expect(pose.eye).toEqual(observer.position.clone().add(q.sample.primary.position))
  pose.accept()
  pose.update(q)
  expect(pose.unchanged()).toBe(true)
  pose.update({ ...q, look: { yaw: 0.1, pitch: 0 } })
  expect(pose.unchanged()).toBe(false)
  expect(pose.camera.quaternion.angleTo(base)).toBeCloseTo(0.1, 10)
  expect(q.sample.camera.quaternion.equals(base)).toBe(true)
  expect(ship).toEqual(before)
  pose.update({ ...q, exposure: 2 })
  expect(pose.unchanged()).toBe(false)
  pose.update({ ...q, clearAir: true })
  expect(pose.unchanged()).toBe(false)
  delete q.session
  pose.update(q)
  expect(pose.unchanged()).toBe(false)
})
test('rejects stale borrowed epochs, detached frame copies and noncanonical illumination', () => {
  const { q, tree, observer } = fixture()
  const pose = earthPose()
  const original = observer.parent
  observer.parent = { ...original }
  expect(() => pose.update(q)).toThrow(/relative/)
  observer.parent = original
  const flight = q.session!.flight
  const [star, ...rest] = flight.sources
  const forged = { ...star!, body: { ...star!.body, temperature: 123 } }
  q.session = { ...q.session!, flight: { ...flight, sources: [forged, ...rest] } }
  expect(() => pose.update(q)).toThrow(/Sol light/)
  delete q.session
  tree.sample(q.sample.time + 0.001)
  expect(() => pose.update(q)).toThrow(/epoch/)
})
test('rejects detached or malformed flight states, accepts cockpit only at the centre', () => {
  const { q, observer, ship } = fixture()
  const pose = earthPose()
  const session = q.session!
  q.session = { ...session, flight: { ...session.flight, time: session.flight.time + 1 } }
  expect(() => pose.update(q)).toThrow(/Detached/)
  q.session = { ...session, view: 'cockpit' }
  expect(() => pose.update(q)).toThrow(/Detached/)
  observer.position.copy(ship.position)
  pose.update(q)
  q.session = session
  expect(() => pose.update(q)).toThrow(/Detached/)
})
test('enforces the optical interval, viewport and finite transforms before GPU work', () => {
  const { q, primary, observer } = fixture()
  delete q.session
  const pose = earthPose()
  for (const h of [0, 0.05, 4 * primary.body.radius + 1]) {
    observer.position.set(primary.body.radius + h, 0, 0)
    expect(() => pose.update(q)).toThrow(/range/)
  }
  observer.position.set(primary.body.radius + 3, 0, 0)
  pose.update(q)
  for (const patch of [
    { height: 269 },
    { width: 1.5 },
    { width: 1e5 },
    { exposure: NaN },
    { look: { yaw: 0, pitch: Infinity } },
  ]) {
    expect(() => pose.update({ ...q, ...patch })).toThrow(/camera/)
  }
  q.sample.camera.position.z = 1
  expect(() => pose.update(q)).toThrow(/camera/)
})
