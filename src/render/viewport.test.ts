import { expect, test, vi } from 'vitest'
import { Group, Mesh, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three/webgpu'
import type { Body, Vec3 } from '../core/contracts'
import { altitudes, radius, sample } from './precision/route'
import { createReservations, type GraphicsTicket } from './reservations'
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
