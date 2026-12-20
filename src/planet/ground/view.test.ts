import { Group, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { createRandom } from '../../core'
import type { Body, JobPool } from '../../core/contracts'
import { solarSystem } from '../../universe/sol'
import { orbital } from '../orbital'
import { sampled } from '../../render/admission'
import { detailBytes, litSlotBytes } from './material'
import { tileLength, writeTile } from './tile'
import { createTerrainPose, createTerrainView, terrainBudget } from './view'

const moon = solarSystem().bodies.find((b) => b.id === 'moon')!
function fixture(body: Body) {
  const camera = new PerspectiveCamera(54, 1.7, 0.01, 1e10)
  camera.position.set(55, -38, 17)
  const root = {
    id: 'root',
    position: new Vector3(1e22, -1e23, 0),
    velocity: new Vector3(),
    parent: null,
  }
  const primary = { ...root, id: body.id, parent: root, position: new Vector3(1e11, 2e10, -1e10) }
  const source = { ...root, id: 'sun', parent: root, position: new Vector3(-1e11, 0, 0) }
  const observer = {
    ...root,
    id: 'eye',
    parent: primary,
    position: new Vector3(0, 0, body.radius * 1.25),
  }
  return { camera, primary, observer, source, time: 0, pixelHeight: 640, allowance: detailBytes }
}

test('projected meridian, rapid retrograde spin, inertial light and transport velocity', () => {
  const body = { ...moon, pole: { x: 0, y: 0.6, z: 0.8 }, primeMeridian: 0, spinRate: -Math.PI }
  const pose = createTerrainPose(body)
  const f = fixture(body)
  const x = new Vector3(1, 0, 0),
    y = new Vector3(0, 0.8, -0.6),
    z = new Vector3(0, 0.6, 0.8)
  for (const t of [0, 0.5, 1, 3.5, 1001.25]) {
    const spin = new Quaternion().setFromAxisAngle(z, -Math.PI * t)
    const eye = x.clone().multiplyScalar(2e6).addScaledVector(y, 200).applyQuaternion(spin)
    f.observer.position.copy(eye)
    f.observer.velocity = new Vector3()
      .crossVectors(z, eye)
      .multiplyScalar(body.spinRate)
      .addScaledVector(z, 5)
    f.time = t
    f.camera.lookAt(f.camera.position.clone().sub(eye))
    pose.update(f)
    expect(pose.view.position.distanceTo(new Vector3(2e6, 200, 0))).toBeLessThan(1e-8)
    expect(pose.view.velocity.distanceTo(new Vector3(0, 0, 5))).toBeLessThan(1e-8)
    expect(pose.view.direction.dot(pose.view.position.clone().normalize())).toBeCloseTo(-1, 12)
    const light = f.source.position
      .clone()
      .sub(f.primary.position)
      .normalize()
      .applyQuaternion(spin.invert())
    expect(pose.sun.distanceTo(new Vector3(light.dot(x), light.dot(y), light.dot(z)))).toBeLessThan(
      1e-12,
    )
  }
  f.source.position.copy(f.primary.position)
  expect(() => pose.update(f)).toThrow()
})

function visual(jobs: JobPool) {
  const globe = {
    root: new Group(),
    dispose() {
      this.root.removeFromParent()
    },
    stats: () => ({}),
    update: () => {},
  }
  let writes = 0
  const view = createTerrainView(moon, 1106, jobs, createRandom(1106), globe, {
    initTexture() {
      writes++
    },
  })
  const f = fixture(moon)
  function tick(render = true) {
    view.update(f)
    const stats = { ...view.stats() }
    expect(globe.root.visible).toBe(!stats.terrain)
    expect(stats.upload).toBeLessThanOrEqual(Math.min(terrainBudget.upload, f.allowance))
    expect(stats.bytes).toBeLessThanOrEqual(terrainBudget.gpu)
    expect(stats.collisionEligible).toBe(false)
    if (render) {
      view.root.traverseVisible((o) => Reflect.apply(o.onAfterRender, o, []))
      view.submitted()
      view.submitted()
    }
    return stats
  }
  return { view, f, tick, writes: () => writes }
}

test('interrupted worker cannot publish a stale cover or charge a deferred texture', async () => {
  let reply: (data: Float64Array) => void, signal: AbortSignal | undefined
  const { view, f, tick, writes } = visual({
    submit: (_, s) =>
      new Promise((resolve) => {
        reply = resolve
        signal = s
      }),
    stats: () => ({}),
    dispose: () => {
      throw Error('borrowed')
    },
  })
  f.allowance = detailBytes - 1
  f.observer.position.z = moon.radius + 10
  expect(tick()).toMatchObject({ terrain: false, hold: true, bytes: 0, missedFrames: 1 })
  expect(writes()).toBe(0)
  f.observer.position.z = 3 * moon.radius
  expect(tick()).toMatchObject({ cancelled: 1, decoded: 0, hold: false })
  expect(signal?.aborted).toBe(true)
  reply!(new Float64Array(tileLength))
  await Promise.resolve()
  expect(tick().active).toBe(0)
  view.dispose()
  view.dispose()
  expect(() => tick()).toThrow()
})

test('withheld draws, bounded staging, closed handoff, ordered transition and retreat', async () => {
  let pending = 0
  const { view, f, tick, writes } = visual({
    submit: async ({ key, seed, params }) => {
      pending++
      const out = new Float64Array(tileLength)
      writeTile(key, seed, params, out)
      return out
    },
    stats: () => ({}),
    dispose: () => {},
  })
  const settle = async () => {
    for (let i = 0; i < 1000; i++) await Promise.resolve()
  }
  f.allowance = -1
  expect(() => tick()).toThrow()
  f.allowance = detailBytes
  expect(tick()).toMatchObject({ upload: detailBytes, terrain: false })
  await settle()
  expect(pending).toBeGreaterThan(6)
  f.allowance = litSlotBytes
  expect(tick(false)).toMatchObject({ staged: 1, terrain: false })
  expect(tick(false)).toMatchObject({ active: 0, missedDraws: 1, staged: 1 })
  view.submitted() // even a render of the wrong scene cannot admit the unvisited slot
  expect(tick()).toMatchObject({ active: 0, missedDraws: 2, staged: 1 })
  f.allowance = litSlotBytes - 1
  expect(tick()).toMatchObject({ active: 0, staged: 0 })
  f.allowance = 5 * 1048576
  let state = tick()
  for (let i = 0; !state.terrain && i < 20; i++) state = tick()
  expect(state).toMatchObject({ current: true, terrain: true, handoffs: 1 })
  expect(state.drawn).toBeGreaterThan(0)
  const visible = () => {
    const ids: number[] = []
    view.root.traverseVisible((node) => ids.push(node.id))
    return ids
  }
  const initial = visible()
  for (let i = 0; i < 3; i++) {
    expect(tick()).toMatchObject({ drawn: state.drawn, staged: 0, upload: 0, current: true })
    expect(visible()).toEqual(initial)
  }
  // Roll changes the rectangular frustum but leaves the selector's
  // forward vector, pose and angular resolution unchanged.
  const orientation = f.camera.quaternion.clone()
  f.camera.rotateZ(Math.PI / 2)
  expect(tick().active).toBe(state.active)
  expect(visible()).not.toEqual(initial)
  f.camera.quaternion.copy(orientation)
  tick()
  expect(visible()).toEqual(initial)
  // The eye is 0.25 radii above the Moon. At 0.23 radii the near plane
  // still clears the terrain in front, but its corners are far enough
  // away to disable the conservative rear-hemisphere occlusion test.
  const near = f.camera.near
  f.camera.near = 0.23 * moon.radius
  f.camera.updateProjectionMatrix()
  const unculled = tick()
  expect(unculled.drawn).toBeGreaterThan(state.drawn)
  expect(unculled.active).toBe(state.active)
  f.camera.near = near
  f.camera.updateProjectionMatrix()
  expect(tick().drawn).toBe(state.drawn)
  // A stationary eye can still turn away. Recompute bounds even with a
  // zero transfer allowance while keeping the previous cut available.
  f.allowance = 0
  f.camera.lookAt(f.camera.position.clone().add(new Vector3(0, 0, 1)))
  const away = tick()
  expect(away.drawn).toBeLessThan(state.drawn)
  expect(away.active).toBe(state.active)
  f.camera.lookAt(f.camera.position.clone().sub(f.observer.position))
  expect(tick().drawn).toBe(state.drawn)
  f.allowance = terrainBudget.upload
  f.observer.position.z = moon.radius * 1.03
  tick()
  await settle()
  const phases: number[] = []
  for (let i = 0; i < 24; i++) {
    state = tick()
    if (state.transition) phases.push(state.transition)
    expect(state.terrain).toBe(true)
    if (state.current) break
  }
  // Replanning can first close a former branch, then refine its neighbours.
  expect(state.current).toBe(true)
  expect(phases.length).toBeGreaterThanOrEqual(3)
  for (let i = 0; i < phases.length; i += 3) expect(phases.slice(i, i + 3)).toEqual([1, 2, 3])
  expect(writes()).toBe(1)
  f.observer.position.z = moon.radius * 1.5
  expect(tick().terrain).toBe(true)
  f.observer.position.z = moon.radius * 1.61
  expect(tick().terrain).toBe(false)
  f.observer.position.z = moon.radius * 3
  expect(tick()).toMatchObject({ handoffs: 2, active: 0, decoded: 0, bytes: detailBytes })
  view.dispose()
  expect(view.stats()).toMatchObject({ disposed: true, bytes: 0, decoded: 0 })
})

test('a real Mars descent keeps the haze and borrows the admitted volume across both handoffs', async () => {
  const body = solarSystem().bodies.find((b) => b.id === 'mars')!
  const globe = orbital(body, true)
  const [sphere, haze] = globe.root.children
  if (!(sphere instanceof Mesh) || !(haze instanceof Mesh)) throw Error('Missing atmosphere')
  const [map] = sampled(sphere.material)
  if (!map) throw Error('Missing volume')
  let releases = 0
  map.addEventListener('dispose', () => releases++)
  const view = createTerrainView(
    body,
    1106,
    {
      submit: async ({ key, seed, params }) => {
        const data = new Float64Array(tileLength)
        writeTile(key, seed, params, data)
        return data
      },
      stats: () => ({}),
      dispose() {},
    },
    createRandom(1106),
    globe,
    { initTexture() {} },
  )
  const f = fixture(body)
  f.allowance = terrainBudget.upload
  try {
    for (let i = 0; i < 32 && !view.stats().terrain; i++) {
      view.update(f)
      view.root.traverseVisible((o) => Reflect.apply(o.onAfterRender, o, []))
      view.submitted()
      for (let turn = 0; turn < 128; turn++) await Promise.resolve()
    }
    expect(view.stats()).toMatchObject({ terrain: true, handoffs: 1 })
    expect(sphere.visible).toBe(false)
    const meshes: Mesh[] = []
    view.root.traverseVisible((o) => {
      if (o instanceof Mesh) meshes.push(o)
    })
    expect(meshes).toContain(haze)
    expect(
      meshes.some(
        (o) => o !== haze && !Array.isArray(o.material) && sampled(o.material).includes(map),
      ),
    ).toBe(true)
    f.observer.position.z = 1.66 * body.radius
    view.update(f)
    expect(view.stats()).toMatchObject({ terrain: false, handoffs: 2 })
    expect(sphere.visible).toBe(true)
    expect(haze.visible).toBe(true)
    expect(releases).toBe(0)
  } finally {
    view.dispose()
    view.dispose()
  }
  expect(releases).toBe(1)
})
