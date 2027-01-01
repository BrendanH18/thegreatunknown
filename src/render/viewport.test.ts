import { expect, test, vi } from 'vitest'
import {
  Group,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu'
import { createRandom } from '../core'
import type { Body, JobPool, Vec3 } from '../core/contracts'
import { createTerrainQueue } from '../core/terrainQueue'
import { createCamera } from '../flight/arrival'
import { nearSurfaceStart } from '../flight/landingStart'
import { createEphemeris } from '../physics'
import { createFlightTerrain } from '../planet/flightTerrain'
import { orbital } from '../planet/orbital'
import { terrainJob } from '../planet/terrain.worker'
import { solarSystem } from '../universe'
import { altitudes, radius, sample } from './precision/route'
import { createReservations, type GraphicsTicket } from './reservations'
import type { SurfacePass } from './surfacePass'
import type { EarthStream } from './uploads/earth'
import { createViewport } from './viewport'

function setup(stream?: EarthStream, ticket?: GraphicsTicket) {
  const camera = new PerspectiveCamera()
  const scene = new Scene()
  const factory = vi.fn((body: Body) => {
    const root = new Group()
    root.name = body.id
    const eye = new Vector3()
    const light = new Vector3()
    const update = vi.fn((p: Readonly<Vec3>, s: Readonly<Vec3>, time: number) => {
      eye.copy(p)
      light.copy(s)
      return time
    })
    return { root, eye, light, update, stats: () => ({}), dispose: vi.fn() }
  })
  const view = createViewport(
    scene,
    camera,
    factory,
    undefined,
    undefined,
    undefined,
    stream,
    undefined,
    ticket,
  )
  function draw(h: number, height = 540) {
    const { session, pose } = sample(h)
    view.update(session, pose, height)
  }
  return { scene, camera, factory, view, draw }
}

test.each([
  ['ariel', 'low', null],
  ['ariel', 'medium', null],
  ['europa', 'high', null],
  ['enceladus', 'high', null],
  ['io', 'low', null],
  ['mars', 'low', { latitude: 15, longitude: 180 }],
  ['tethys', 'medium', { latitude: 0, longitude: 90 }],
  ['dione', 'low', { latitude: 0, longitude: 0 }], // Clear at hover, obscured when parked.
] as const)(
  'keeps the cold %s landing visible on %s without terrain workers',
  async (bodyId, preset, site) => {
    const system = solarSystem()
    const { ship, time, map } = await nearSurfaceStart(
      system,
      1,
      { bodyId, site },
      undefined,
      new AbortController().signal,
    )
    const tree = createEphemeris(system)
    tree.sample(time)
    const primary = tree.sources.find((s) => s.body.id === bodyId)!
    const { radius } = primary.body
    const sources = [tree.sources[0]!, primary]
    const { session } = sample(33)
    const scene = new Scene()
    const camera = new PerspectiveCamera(51, 1.6)
    const world = orbital(primary.body, preset !== 'high')
    const globe = world.root
    const sphere = globe.children[0] as Mesh
    const view = createViewport(
      scene,
      camera,
      (body) => (body === primary.body ? world : orbital(body, true)),
      undefined,
      undefined,
      undefined,
      undefined,
      () => undefined,
    )
    const pose = createCamera(tree, ship)
    const radial = new Vector3().copy(ship.position)
    const ground = radial.length() - 33 // 25 m pad gap plus 8 m to the ship centre
    radial.normalize()
    try {
      for (const clearance of [33, 8, 120, 400000]) {
        const position = radial.clone().multiplyScalar(ground + clearance)
        const craft = { ...ship, position, landed: clearance === 8 }
        const altitude = position.length() - radius
        const flight = {
          ...session.flight,
          primary,
          sources,
          time,
          ship: craft,
          altitude,
          clearance: clearance < 400000 ? clearance : undefined,
        }
        const frame = {
          ...session,
          settings: { ...session.settings, preset },
          flight,
          view: 'chase' as const,
        }
        const eye = pose(craft, 'chase', 1.6, 51, 0, 0, undefined, true, flight)
        expect(view.update(frame, eye, 800)).toBe(true)
        view.submitted()
        scene.updateMatrixWorld()
        expect(globe.visible && sphere.visible).toBe(true)
        expect(world.stats().altitude).toBeCloseTo(globe.position.length() - radius, 6)
        const line = new Vector3().subVectors(position, eye.position)
        const ray = new Raycaster(new Vector3(), line.clone().normalize(), 0, line.length())
        expect(ray.intersectObject(sphere, false)).toHaveLength(0)
        // An eye inside the sphere also misses the front faces. Require a closed floor.
        ray.set(new Vector3(), globe.position.clone().normalize())
        ray.far = Infinity
        const floor = ray.intersectObject(sphere, false)[0]
        expect(floor?.distance ?? 0).toBeGreaterThan(camera.near)
        if (clearance === 400000) expect(sphere.scale.x).toBe(radius)
      }
    } finally {
      view.dispose()
      map.dispose()
    }
  },
)

test('keeps the Ariel globe below the landing site until the first terrain cut covers it', async () => {
  const system = solarSystem()
  const { ship, time, map } = await nearSurfaceStart(
    system,
    1,
    { bodyId: 'ariel', site: null },
    undefined,
    new AbortController().signal,
  )
  const tree = createEphemeris(system)
  tree.sample(time)
  const primary = tree.sources.find((s) => s.body.id === ship.frameId)!
  const { body } = primary
  const { session } = sample(33)
  const altitude = new Vector3().copy(ship.position).length() - body.radius
  const sources = [tree.sources[0]!, primary]
  const flight = { ...session.flight, primary, sources, time, ship, altitude, clearance: 33 }
  const settings = { ...session.settings, preset: 'low' as const }
  const pose = createCamera(tree, ship)(ship, 'chase', 1.6, 51, 0, 0, undefined, true, flight)
  const scene = new Scene()
  const world = orbital(body, true)
  const sphere = world.root.children[0] as Mesh
  const owner = createFlightTerrain(1, createRandom(1).fork('terrain'), true)
  // Run the real tile handler locally. Deliver its replies between frames.
  const pool: JobPool = { submit: async (job) => terrainJob(job), stats: () => ({}), dispose() {} }
  const queue = createTerrainQueue([pool])
  let pass: SurfacePass | undefined
  const view = createViewport(
    scene,
    new PerspectiveCamera(51, 1.6),
    (b) => (b === body ? world : orbital(b, true)),
    undefined,
    undefined,
    { initTexture() {} } as unknown as WebGPURenderer,
    undefined,
    () => pass,
  )
  function draw() {
    expect(view.update({ ...session, settings, flight, view: 'chase' }, pose, 800)).toBe(true)
    scene.traverseVisible((node) => Reflect.apply(node.onAfterRender, node, []))
    view.submitted()
    return view.stats()
  }
  try {
    draw()
    const preview = sphere.scale.x
    expect(preview).toBeLessThan(body.radius + altitude - flight.clearance)
    pass = { ...owner.pass(body)!, pool, queue }
    let stats = draw()
    expect(stats).toMatchObject({
      surfaceVisits: 1,
      surfaceTerrain: false,
      surfaceReliefHold: true,
    })
    expect(stats.surfacePending).toBeGreaterThan(0)
    for (let i = 0; !stats.surfaceTerrain && i < 100; i++) {
      expect(world.root.visible && sphere.visible).toBe(true)
      expect(sphere.scale.x).toBe(preview)
      while (queue.stats().running) await Promise.resolve()
      stats = draw()
    }
    expect(stats).toMatchObject({ surfaceTerrain: true, surfaceCurrent: true, surfaceHandoffs: 1 })
    expect(stats.surfacePainted).toBeGreaterThan(0)
    expect(sphere.visible).toBe(false)
    // The last upload publishes the cut at the end of a frame. The next
    // viewport update can now restore the hidden sphere at the same altitude.
    expect(draw().surfaceTerrain).toBe(true)
    expect(sphere.scale.x).toBe(body.radius)
  } finally {
    view.dispose()
    owner.dispose()
    map.dispose()
  }
})

test('a frozen view can upload the full Earth behind its compact globe until promotion', () => {
  const slot = createReservations().reserve('high')
  if (!slot.ok) throw Error(slot.reason)
  const { ticket } = slot
  ticket.bind()
  const release = [vi.fn(), vi.fn()] as const
  const pump = vi.fn((_frame: number, _preset: string, _limit: number, hidden = false) =>
    hidden ? 4096 : 0,
  )
  const stream = {
    acquire: (compact: boolean) => ({ release: release[compact ? 0 : 1] }),
    managed: new WeakSet(),
    resident: 10,
    reserved: 0,
    pump,
    stats: () => ({}),
    dispose() {},
  }
  const { view, draw, factory } = setup(stream as unknown as EarthStream, ticket)
  try {
    draw(400000)
    view.submitted()
    const compact = view.earth()
    const make = factory.getMockImplementation()!
    let status = 'loading'
    factory.mockImplementationOnce((body) => ({ ...make(body), stats: () => ({ status }) }))
    draw(400000)
    expect(view.pumpPausedEarth()).toBe(false)
    ticket.presented(true)
    expect(ticket.adopt().ok).toBe(true)
    const { session, pose } = sample(400000)
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
    const away = new Quaternion().copy(pose.attitude).multiply(turn)
    view.update(session, { ...pose, attitude: away }, 540)
    expect(compact?.root.visible).toBe(false)
    expect(view.pumpPausedEarth()).toBe(false)
    view.update(session, pose, 540)
    expect(compact?.root.visible).toBe(true)
    expect(view.pumpPausedEarth()).toBe(true)
    expect(pump).toHaveBeenLastCalledWith(expect.any(Number), 'high', ticket.upload - 65536, true)
    expect(view.earth()).toBe(compact)
    expect(view.stats()).toMatchObject({
      earthDetail: 'compact',
      pausedMapTransfers: 1,
      frameUploadBytes: 4096,
    })
    expect(release[0]).not.toHaveBeenCalled()
    status = 'ready'
    draw(400000)
    expect(view.earth()).not.toBe(compact)
    expect(view.pumpPausedEarth()).toBe(false)
    expect(release[0]).not.toHaveBeenCalled()
    view.submitted()
    expect(release[0]).toHaveBeenCalledOnce()
    expect(release[1]).not.toHaveBeenCalled()
  } finally {
    view.dispose()
    ticket.retire(Promise.resolve())
  }
  for (const free of release) expect(free).toHaveBeenCalledOnce()
})

test.each(['zoom', 'primary', 'cancel'])(
  'a distant Earth keeps the committed globe during %s',
  (reason) => {
    const release = [vi.fn(), vi.fn()] as const
    const acquire = vi.fn((_compact: boolean, tail?: boolean) => ({
      release: release[tail ? 0 : 1],
    }))
    const stream = {
      acquire,
      managed: new WeakSet(),
      resident: 0,
      reserved: 0,
      count: 0,
      pump: () => 0,
      stats: () => ({}),
      dispose() {},
    }
    const { view, factory } = setup(stream as unknown as EarthStream)
    const { session, pose } = sample(4e8)
    const { flight } = session
    const secondary = { ...session, flight: { ...flight, primary: flight.sources[2]! } }
    view.update(secondary, pose, 900)
    expect(view.stats().earthDetail).toBe('distant')
    expect(view.retainsPreview()).toBe(false)
    expect(acquire).toHaveBeenCalledExactlyOnceWith(true, true)
    const original = view.earth()
    expect(original?.root.name).toBe('earth')
    expect(view.stats().earthPromoting).toBe(false)
    expect(view.pumpPausedEarth()).toBe(false)
    if (reason === 'cancel') {
      const dispose = vi.fn()
      const make = factory.getMockImplementation()!
      factory.mockImplementationOnce((body) => ({
        ...make(body),
        stats: () => ({ status: 'loading' }),
        dispose,
      }))
      view.update(secondary, { ...pose, fov: 12 }, 900)
      expect(acquire).toHaveBeenLastCalledWith(true, false)
      expect(view.earth()).toBe(original)
      expect(view.stats().earthPromoting).toBe(true)
      expect(dispose).not.toHaveBeenCalled()
      view.update(secondary, pose, 900)
      expect(dispose).toHaveBeenCalledOnce()
      expect(release[1]).toHaveBeenCalledOnce()
      expect(release[0]).not.toHaveBeenCalled()
      expect(view.earth()).toBe(original)
      expect(view.stats()).toMatchObject({ earthDetail: 'distant', earthPromoting: false })
      expect(view.pumpPausedEarth()).toBe(false)
      view.dispose()
      expect(view.earth()).toBeUndefined()
      for (const free of release) expect(free).toHaveBeenCalledOnce()
      return
    }
    if (reason === 'zoom') view.update(secondary, { ...pose, fov: 12 }, 900)
    else view.update(session, pose, 900)
    expect(view.stats()).toMatchObject({ earthDetail: 'compact', earthPromoting: false })
    expect(view.earth()).not.toBe(original)
    expect(acquire).toHaveBeenLastCalledWith(true, false)
    expect(release[0]).toHaveBeenCalledOnce()
    expect(release[1]).not.toHaveBeenCalled()
    view.update(secondary, pose, 900)
    expect(view.stats().earthDetail).toBe('compact')
    expect(acquire).toHaveBeenCalledTimes(2)
    view.dispose()
    for (const free of release) expect(free).toHaveBeenCalledOnce()
  },
)

test.each(['submit', 'interrupt', 'dispose'])(
  'keeps the compact Earth until full submission and releases both leases on %s',
  (end) => {
    const release = [vi.fn(), vi.fn()]
    const stream = {
      acquire: vi.fn((compact: boolean) => ({ release: release[compact ? 0 : 1] })),
      managed: new WeakSet(),
      resident: 10,
      reserved: 0,
      count: 0,
      pump: () => 0,
      stats: () => ({}),
      dispose() {},
    }
    const { scene, view, draw, factory } = setup(stream as unknown as EarthStream)
    draw(400000)
    view.submitted()
    expect(view.stats().earthDetail).toBe('compact')
    draw(400000)
    expect(view.stats()).toMatchObject({ earthDetail: 'full', overlapBytes: 10 })
    const compact = factory.mock.results[0]!.value
    expect(compact.root.visible).toBe(false)
    expect(compact.root.parent).toBe(scene)
    expect(release[0]).not.toHaveBeenCalled()
    if (end === 'submit') view.submitted()
    else if (end === 'interrupt') draw(400000)
    else view.dispose()
    expect(compact.root.parent).toBeNull()
    expect(compact.dispose).toHaveBeenCalledOnce()
    expect(release[0]).toHaveBeenCalledOnce()
    if (end !== 'dispose') {
      expect(release[1]).not.toHaveBeenCalled()
      view.dispose()
    }
    expect(release[0]).toHaveBeenCalledOnce()
    expect(release[1]).toHaveBeenCalledOnce()
  },
)

test('delivers unscaled inverse-spun camera and lighting at presentation time', () => {
  const { camera, factory, view } = setup()
  const { session, pose } = sample(10)
  const { flight } = session
  const [sun, earth] = flight.sources
  const body = { ...earth!.body, spinRate: Math.PI / 84 }
  const sources = [sun!, { ...earth!, body }]
  view.update({ ...session, flight: { ...flight, sources } }, { ...pose, fov: 49 }, 540)
  const visual = factory.mock.results[0]!.value
  expect(visual.root.name).toBe('earth')
  expect(visual.eye.distanceTo(new Vector3(0, -1, Math.sqrt((radius + 10) ** 2 - 1)))).toBeLessThan(
    1e-8,
  )
  expect(visual.light.distanceTo(new Vector3(0, -0.8, 0.6))).toBeLessThan(1e-14)
  expect(visual.update).toHaveReturnedWith(42)
  expect(camera.fov).toBe(49)
  expect(camera.position.length()).toBe(0)
  expect(camera.quaternion.toArray()).toEqual([0, pose.attitude.y, 0, pose.attitude.w])
  view.dispose()
})

test('rebases at one km and on frame changes, preserving a neighbouring metre-scale object', () => {
  const { scene, view, draw, factory } = setup()
  draw(10)
  draw(1000)
  expect(view.stats().rebases).toBe(1)
  draw(1006)
  expect(view.stats().rebases).toBe(2)
  const { session, pose } = sample(1006)
  view.update(session, { ...pose, frame: { ...pose.frame, id: 'local/earth/1' } }, 540)
  expect(view.stats().rebases).toBe(3)
  const plate = scene.getObjectByName('plate')!
  const expected = new Vector3(-3.72, -0.9, -2.21)
  for (const h of [...altitudes, ...altitudes.toReversed()]) {
    draw(h)
    expect(plate.position.distanceTo(expected)).toBeLessThan(h < 3e8 ? 1e-7 : 0.00005)
  }
  expect(factory).toHaveBeenCalledTimes(2)
  view.dispose()
  expect(scene.children).toHaveLength(0)
  for (const result of factory.mock.results) expect(result.value.dispose).toHaveBeenCalledOnce()
})

test('distant worlds stay round and legible at either edge of a wide photograph', () => {
  const { scene, view, camera } = setup()
  const { session, pose } = sample(3e12)
  camera.aspect = 1.6
  const fov = 120
  view.update(session, { ...pose, fov }, 900)
  const point = scene.getObjectByName('Disc earth')!
  const front = new Vector3(0, 0, -1)
  const aim = new Quaternion().setFromUnitVectors(front, point.position.clone().normalize())
  for (const angle of [0, -65, 65]) {
    const pan = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (angle * Math.PI) / 180)
    view.update(session, { ...pose, fov, attitude: aim.clone().multiply(pan) }, 900)
    camera.updateMatrixWorld()
    expect(point.visible).toBe(true)
    const pixel = (x: number, y: number) =>
      point
        .localToWorld(new Vector3(x, y, 0))
        .project(camera)
        .multiply(new Vector3(720, 450, 0))
    const width = pixel(1, 0).distanceTo(pixel(-1, 0))
    const height = pixel(0, 1).distanceTo(pixel(0, -1))
    expect(width).toBeCloseTo(2.2, 2)
    expect(height).toBeCloseTo(width, 2)
  }
  view.dispose()
})

test('continuously covers the sphere before retiring detail and releases both LODs', () => {
  const { scene, view, draw } = setup()
  draw(4e8)
  const earth = scene.getObjectByName('earth')!
  const disc = scene.children.find(
    (node) => node instanceof Mesh && node.visible && node.position.length() < 1e9,
  ) as Mesh
  const release = vi.fn()
  disc.geometry.addEventListener('dispose', release)
  const material = Array.isArray(disc.material) ? disc.material[0]! : disc.material
  material.addEventListener('dispose', release)
  let previous = 0
  for (let height = 800; height >= 210; height--) {
    draw(4e8, height)
    const alpha = disc.visible ? material.opacity : 0
    expect(alpha).toBeGreaterThanOrEqual(previous)
    expect(alpha - previous).toBeLessThan(0.004)
    expect(earth.visible || alpha === 1).toBe(true)
    previous = alpha
  }
  expect(earth.visible).toBe(false)
  draw(4e8, 800)
  expect(earth.visible).toBe(true)
  expect(disc.visible).toBe(false)
  view.dispose()
  expect(release).toHaveBeenCalledTimes(2)
})
