import {
  type BufferAttribute,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Triangle,
  Vector3,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createCockpit } from './cockpit'
import { sampled } from './admission'
import { instruments } from './instruments'
import { radius, sample } from './precision/route'
import { createViewport } from './viewport'
import { createVehicle } from './vehicle'

function setup() {
  const { session, pose } = sample(400000)
  const flight = {
    ...session.flight,
    orbit: { ...session.flight.orbit, periapsis: radius + 400000 },
    ship: { ...session.flight.ship, frameId: 'earth', position: pose.position, fuel: 18000 },
    controls: { ...session.flight.controls },
  }
  return { session: { ...session, flight }, pose }
}

test('the canopy shades only the edge strips and borrows the live hull texture', () => {
  const vehicle = createVehicle(new Scene(), undefined, true)
  const seat = createCockpit(vehicle.material, vehicle.cabin)
  const trim = seat.housing.material
  const retired = vi.spyOn(trim, 'dispose')
  const texture = vehicle.atlas!.map
  const released = vi.spyOn(texture, 'dispose')
  expect(sampled(trim)).toContain(texture)
  const mesh = seat.root.getObjectByName('Canopy reflections') as Mesh
  const uv = mesh.geometry.getAttribute('uv')
  const index = mesh.geometry.index!
  const position = mesh.geometry.getAttribute('position')
  const face = new Triangle()
  // The clear middle, both side strips and the upper pane.
  const points = [
    [0, -262],
    [-635, -262],
    [635, -262],
    [0, 524],
  ].map(([x, y]) => new Vector3(x, y, 0))
  const layers = [0, 0, 0, 0]
  let area = 0
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    const cross =
      (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) -
      (uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a))
    expect(cross).toBeGreaterThan(0)
    area += cross / 2
    face.setFromAttributeAndIndices(position, a, b, c)
    for (const [j, point] of points.entries()) if (face.containsPoint(point)) layers[j]!++
  }
  expect(area).toBeGreaterThan(0.5)
  expect(area).toBeLessThan(0.56)
  expect(layers).toEqual([0, 1, 1, 1])
  seat.dispose()
  expect(retired).toHaveBeenCalledOnce()
  expect(released).not.toHaveBeenCalled()
  vehicle.dispose()
  expect(released).toHaveBeenCalledOnce()
})

test('decodes signed altitude above the reference surface, mass, normalized heat and throttle from the mesh', () => {
  const panel = instruments()
  const { session } = setup()
  const { ship, controls, orbit } = session.flight
  const uv = panel.mesh.geometry.getAttribute('uv') as BufferAttribute
  // Read the glyphs actually selected for drawing, right to left.
  function read(start: number, count: number) {
    let text = ''
    for (let i = 0; i < count; i++) {
      const u = uv.getX((1 + start + i) * 4)
      text = '0123456789- <'[Math.floor(u * 32)]! + text
    }
    return text
  }
  panel.update(session)
  expect(read(0, 7)).toBe('    400')
  expect(read(7, 5)).toBe('18000')
  expect(read(12, 3)).toBe('  0')
  expect(read(15, 3)).toBe('  0')
  ship.fuel = 9.7
  ship.heat = 1
  controls.throttle = 0.73
  orbit.periapsis = radius - 17432
  panel.update(session)
  expect(read(0, 7)).toBe('    -17')
  expect(read(7, 5)).toBe('   10')
  expect(read(12, 3)).toBe('100')
  expect(read(15, 3)).toBe(' 73')
  expect(panel.stats()).toEqual({ cockpitSideReadings: true, atlasUpdates: 1, digitUpdates: 2 })
  orbit.periapsis = radius + 203
  panel.update(session)
  expect(read(0, 7)).toBe('    203')
  expect(panel.stats().atlasUpdates).toBe(2)
  // A Rate hold on Enceladus can burn fuel for a minute at 0.19%.
  ship.fuel = 0.25
  controls.throttle = 0.0019
  panel.update(session)
  expect(read(7, 5)).toBe('   <1')
  expect(read(15, 3)).toBe(' <1')
  controls.throttle = 0.01
  panel.update(session)
  expect(read(15, 3)).toBe('  1')
  ship.fuel = 0
  panel.update(session)
  expect(read(7, 5)).toBe('    0')
  expect(read(15, 3)).toBe('  0')
  expect(panel.stats().atlasUpdates).toBe(2)
  panel.dispose()
})

test('opening and closing the steering tray masks and restores the side readings without repainting', () => {
  const panel = instruments()
  const { session } = setup()
  for (const trayInstruments of [false, true, false]) {
    panel.update({ ...session, trayInstruments })
    expect(panel.stats()).toEqual({
      cockpitSideReadings: !trayInstruments,
      atlasUpdates: 1,
      digitUpdates: 1,
    })
  }
  panel.dispose()
})

test('charges the glyph atlas and its mips for either preset', () => {
  const context = new Proxy(
    {},
    {
      get: (_, name) => (x: number, y: number, w: number, h: number) =>
        name === 'getImageData' ? { data: new Uint8ClampedArray(w * h * 4) } : undefined,
      set: () => true,
    },
  )
  vi.stubGlobal('document', {
    createElement: () => ({ width: 300, height: 150, getContext: () => context }),
  })
  const material = new MeshStandardNodeMaterial()
  const seat = createCockpit(material)
  try {
    const { session } = setup()
    const camera = new PerspectiveCamera()
    for (const [preset, bytes] of [
      ['low', 196606],
      ['high', 349527],
    ] as const) {
      const settings = { ...session.settings, preset }
      seat.update({ ...session, settings }, camera, new Vector3(0, -1, 0), 900)
      expect(seat.stats().cockpitTextureBytes).toBe(bytes)
    }
  } finally {
    seat.dispose()
    material.dispose()
    vi.unstubAllGlobals()
  }
})

test('coast and sub-digit changes reuse all glyphs, target and rename refresh only the face', () => {
  const panel = instruments()
  const { session } = setup()
  const { flight } = session
  const uv = panel.mesh.geometry.getAttribute('uv') as BufferAttribute
  panel.update(session)
  const version = uv.version
  for (let i = 0; i < 10000; i++) {
    flight.ship.fuel -= 0.00001
    panel.update(session)
  }
  expect(panel.stats()).toEqual({ cockpitSideReadings: true, atlasUpdates: 1, digitUpdates: 1 })
  const target = { ...flight, target: flight.primary }
  panel.update({ ...session, flight: target })
  const discovery = { bodyId: 'earth', time: 42, first: true, name: 'Home' }
  panel.update({
    ...session,
    flight: target,
    journal: { ...session.journal, discoveries: [discovery] },
  })
  expect(panel.stats()).toEqual({ cockpitSideReadings: true, atlasUpdates: 3, digitUpdates: 1 })
  expect(uv.version).toBe(version)
  panel.dispose()
})

test('keeps the screen above the reticle and inside the forward view across aspect and FOV changes', () => {
  const material = new MeshStandardNodeMaterial()
  const seat = createCockpit(material)
  const { session } = setup()
  const camera = new PerspectiveCamera()
  camera.quaternion.copy(session.flight.ship.attitude)
  camera.updateMatrixWorld()
  for (const [width, height] of [
    [390, 844],
    [1024, 768],
    [1440, 900],
    [844, 390],
  ] as const) {
    const aspect = width / height
    for (const fov of [30, 51, 120]) {
      camera.aspect = aspect
      camera.fov = fov
      camera.updateProjectionMatrix()
      seat.update(session, camera, new Vector3(0, -1, 0), height)
      seat.root.updateMatrixWorld()
      const display = seat.root.getObjectByName('instruments') as Mesh
      const vertices = display.geometry.getAttribute('position')
      expect(vertices.count).toBe(76)
      for (let i = 0; i < vertices.count; i++) {
        const ndc = new Vector3()
          .fromBufferAttribute(vertices, i)
          .applyMatrix4(display.matrixWorld)
          .project(camera)
        expect(Math.abs(ndc.x)).toBeLessThan(0.9)
        expect(ndc.y).toBeGreaterThan(0.12)
        expect(ndc.y).toBeLessThan(0.81)
        expect(Math.abs(ndc.z)).toBeLessThan(1)
      }
    }
  }
  seat.dispose()
  material.dispose()
})

test('local vertical follows ship roll independently of look, switches retain one seat, disposal releases it once', () => {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const view = createViewport(scene, camera, () => ({
    root: new Group(),
    update() {},
    dispose() {},
    stats: () => ({}),
  }))
  const { session, pose } = setup()
  const { ship } = session.flight
  const attitude = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
  ship.attitude = attitude
  const down = new Vector3(0, -1, 0)
  const facing = { ...pose, position: down.clone().multiplyScalar(-radius - 400000) }
  ship.position = facing.position
  const exterior = { ...session, view: 'chase' as const }
  view.update(exterior, facing, 900)
  expect(scene.getObjectByName('pilot seat')).toBeUndefined()
  view.update(session, facing, 900)
  const seat = scene.getObjectByName('pilot seat')!
  expect(seat.quaternion.equals(attitude)).toBe(true)
  expect(view.stats().cockpitUpX).toBeCloseTo(1, 12)
  expect(view.stats().cockpitUpY).toBeCloseTo(0, 12)
  expect(view.stats().cockpitUpZ).toBeCloseTo(0, 12)
  expect(camera.quaternion.toArray()).not.toEqual(attitude.toArray())
  const resources = new Set<{ dispose(): void }>()
  seat.traverse((node) => {
    if (node instanceof Mesh) {
      resources.add(node.geometry)
      resources.add(node.material)
      if (node.material.map) resources.add(node.material.map)
    }
  })
  const spies = Array.from(resources, (r) => vi.spyOn(r, 'dispose'))
  expect(spies).toHaveLength(8)
  view.update(exterior, facing, 900)
  expect(seat.visible).toBe(false)
  expect(view.stats().cockpitGeometryBytes).toBeGreaterThan(0)
  view.update(session, facing, 900)
  expect(seat.visible).toBe(true)
  expect(seat).toBe(scene.getObjectByName('pilot seat'))
  expect(view.stats()).toMatchObject({
    atlasUpdates: 1,
    digitUpdates: 1,
    cockpit: true,
    vehicle: 'hidden',
  })
  view.dispose()
  expect(view.stats()).toMatchObject({
    cockpit: false,
    cockpitGeometryBytes: 0,
    cockpitTextureBytes: 0,
  })
  for (const spy of spies) expect(spy).toHaveBeenCalledOnce()
  expect(scene.children).toHaveLength(0)
})
