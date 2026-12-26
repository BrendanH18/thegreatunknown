import {
  type BufferAttribute,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  RenderTarget,
  Scene,
  Vector3,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { ranks } from '../core/missions'
import { portPose } from '../core/ports'
import { createStation } from './station'
import { flightGround } from '../planet/flightGround'
import { createAdmission } from './admission'
import { createLandingView } from './landingView'
import { sample } from './precision/route'
import { createSurfaceNight } from './surfaceNight'
import { createVehicle } from './vehicle'

function setup(display?: Parameters<typeof createVehicle>[1], live = false) {
  const scene = new Scene()
  const craft = createVehicle(scene, display, live)
  const root = scene.getObjectByName('survey craft')!
  const { session, pose } = sample(400000)
  const { primary, ship } = session.flight
  const attitude = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.45)
  const position = new Vector3().copy(pose.position).add(new Vector3(-6, 3, -46))
  const flight = {
    ...session.flight,
    ship: { ...ship, frameId: primary.frame.id, position, attitude, fuel: 300 },
    controls: { ...session.flight.controls },
  }
  const eye = { id: 'eye', parent: pose.frame, position: pose.position, velocity: new Vector3() }
  const chase = { ...session, flight, view: 'chase' as const }
  return { scene, craft, root, chase, eye }
}

test('a local precision seat needs no catalogue frame but an exterior ship does', () => {
  const { craft } = setup()
  const { session, pose } = sample(10)
  const eye = { id: 'eye', parent: pose.frame, position: pose.position, velocity: new Vector3() }
  craft.update(session, eye, 900)
  expect(craft.root.visible).toBe(false)
  expect(craft.illuminates).toBe(false)
  expect(craft.root.position.length()).toBe(0)
  expect(() => craft.update({ ...session, view: 'chase' }, eye, 900)).toThrow('Unknown ship frame')
  craft.dispose()
})

test('keeps the instrument per scene and the original optical materials and exhaust intact', () => {
  const instrument = createSurfaceNight({
    up: new Vector3(0, 0, 1),
    east: new Vector3(1, 0, 0),
    north: new Vector3(0, 1, 0),
    radius: 1.7e6,
    height: 39,
  })
  const { root, craft, chase, eye } = setup(instrument.vehicle)
  const other = setup()
  const surfaces = root.children.slice(0, 3) as Mesh[]
  const optical = surfaces.map((mesh) => mesh.material)
  const jets = root.children[3]!
  const plume = (jets.children[0] as Mesh).material
  const pads = root.getObjectByName('Pad centres') as InstancedMesh
  const collars = root.getObjectByName('Pad locators') as InstancedMesh
  const ticks = root.getObjectByName('Pad range ticks') as InstancedMesh
  expect(other.root.getObjectByName(pads.name)).toBeUndefined()
  expect(pads.visible).toBe(false)
  expect(instrument.stats()).toEqual({ attached: true, active: false })
  chase.flight.controls.throttle = 0.2
  craft.update(chase, eye, 900)
  const before = craft.stats()
  instrument.set(true)
  const hull = surfaces[0]!.material,
    rods = surfaces[2]!.material
  expect(hull).not.toBe(optical[0])
  expect(surfaces[1]!.material).toBe(hull)
  expect(rods).not.toBe(optical[2])
  const resources = [
    hull,
    rods,
    pads.geometry,
    collars.geometry,
    ticks.geometry,
    ticks,
    pads,
    collars,
    pads.material,
    ...new Set(optical),
  ]
  const spies = resources.map((resource) => vi.spyOn(resource as { dispose(): void }, 'dispose'))
  root.updateMatrixWorld()
  for (const mesh of [pads, collars]) {
    expect(mesh.visible).toBe(true)
    expect(mesh.material).toMatchObject({ depthTest: true, depthWrite: true })
    expect(mesh.count).toBe(4)
    for (let i = 0; i < 4; i++) {
      const m = new Matrix4()
      mesh.getMatrixAt(i, m)
      const point = new Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld)
      const expected = new Vector3(i & 2 ? 3 : -3, i & 1 ? 3 : -3, 7.75)
        .applyQuaternion(chase.flight.ship.attitude)
        .add(new Vector3(-6, 3, -46))
      expect(point.distanceTo(expected)).toBeLessThan(1e-10)
    }
  }
  for (let i = 0; i < 20; i++) {
    instrument.set(false)
    for (const [j, mesh] of surfaces.entries()) expect(mesh.material).toBe(optical[j])
    expect(pads.visible || collars.visible || ticks.visible).toBe(false)
    instrument.set(true)
    expect(surfaces[0]!.material).toBe(hull)
    expect(surfaces[2]!.material).toBe(rods)
  }
  craft.update(chase, eye, 900)
  expect(craft.stats()).toEqual(before)
  expect((jets.children[0] as Mesh).material).toBe(plume)
  expect(jets.visible).toBe(true)
  chase.flight.controls.throttle = 0
  craft.update(chase, eye, 900)
  expect(jets.visible).toBe(false)
  craft.update({ ...chase, view: 'cockpit' }, eye, 900)
  expect(root.visible).toBe(false)
  craft.dispose()
  expect(instrument.stats().attached).toBe(false)
  instrument.set(true)
  expect(pads.parent).toBeNull()
  for (const spy of spies) expect(spy).toHaveBeenCalledOnce()
  other.craft.dispose()
})

test('places a borrowed pose across parent changes and aims sunlight at the hull', () => {
  const { scene, craft, root, chase, eye } = setup()
  const { ship, primary } = chase.flight
  const light = scene.children.find((node) => node instanceof DirectionalLight)!
  const sun = new Vector3().copy(primary.frame.position).add(ship.position).negate().normalize()
  craft.update(chase, eye, 900)
  expect(root.position.toArray()).toEqual([-6, 3, -46])
  expect(root.quaternion.equals(ship.attitude)).toBe(true)
  const direction = light.position.clone().sub(light.target.position).normalize()
  expect(direction.distanceTo(sun)).toBeLessThan(1e-12)

  const offset = new Vector3().copy(primary.frame.position).add(eye.position)
  craft.update(chase, { ...eye, parent: primary.frame.parent!, position: offset }, 900)
  expect(root.position.distanceTo(new Vector3(-6, 3, -46))).toBeLessThan(0.00005)
  ship.attitude.identity()
  ship.position.setScalar(0)
  expect(root.quaternion.x).toBeCloseTo(Math.sin(0.225))
  expect(root.position.x).toBeCloseTo(-6, 4)
  craft.dispose()
})

test('gates all three shared plumes on fuel, view and main thrust, with pressure confinement', () => {
  const { craft, chase, eye, root } = setup()
  const { flight } = chase
  const gas = { pressure: 101325, density: 1.225, top: 1e5, scaleHeight: 8500, composition: 'air' }
  flight.primary = { ...flight.primary, body: { ...flight.primary.body, atmosphere: gas } }
  function draw() {
    craft.update(chase, eye, 900)
    let visible = 0
    root.traverseVisible((node) => {
      if (node instanceof Mesh && node.material.transparent) visible++
    })
    return visible
  }
  flight.controls.surge = 1
  expect(draw()).toBe(0)
  flight.controls.throttle = 0.5
  expect(draw()).toBe(3)
  expect(craft.stats().confinement).toBe(0)
  flight.density = gas.density
  expect(draw()).toBe(3)
  expect(craft.stats().confinement).toBeCloseTo(101325 / 119325)
  craft.update({ ...chase, view: 'cockpit' }, eye, 900)
  expect(craft.stats()).toMatchObject({ vehicle: 'hidden', plume: false })
  flight.ship.fuel = 0
  expect(draw()).toBe(0)
  craft.dispose()
})

test('retires the trim at distance and disposes shared resources once', () => {
  const { scene, craft, root, chase, eye } = setup()
  const resources = new Set<{ dispose(): void }>()
  root.traverse((node) => {
    if (node instanceof Mesh) {
      resources.add(node.geometry)
      resources.add(node.material)
      if (node instanceof InstancedMesh) resources.add(node)
    }
  })
  expect(resources.size).toBe(8)
  const spies = Array.from(resources, (node) => vi.spyOn(node, 'dispose'))
  craft.update(chase, eye, 900)
  expect(craft.stats().vehicle).toBe('full')
  chase.flight.ship.position.z -= 2000
  craft.update({ ...chase, view: 'photo' }, eye, 900)
  expect(craft.stats().vehicle).toBe('distant')
  craft.dispose()
  expect(scene.children).toHaveLength(0)
  for (const spy of spies) expect(spy).toHaveBeenCalledOnce()
})

test('planetshine faces the primary and fades with phase, solid angle and albedo', () => {
  const { scene, craft, root, chase, eye } = setup()
  const { primary, ship } = chase.flight
  const light = scene.children.find((node) => node instanceof DirectionalLight)!
  const fill = scene.children.find((node) => node instanceof HemisphereLight)!
  const axis = new Vector3().copy(primary.frame.position).normalize()
  ship.position.copy(axis).multiplyScalar(primary.body.radius + 400000)
  craft.update(chase, eye, 900)
  expect(light.intensity).toBe(0)
  expect(craft.stats()).toMatchObject({ planetshine: 0, vehicleShadows: false })
  expect(fill.color.equals(fill.groundColor)).toBe(true)
  expect(fill.color.b).toBeCloseTo(craft.stats().visibilityFloor)
  ship.position.negate()
  craft.update(chase, eye, 900)
  expect(light.intensity).toBeGreaterThan(0)
  expect(root.visible).toBe(true)
  expect(fill.position.dot(axis)).toBeCloseTo(1)
  expect(fill.color.b).toBeGreaterThan(fill.groundColor.b)
  expect(fill.color.b).toBeGreaterThan(fill.color.r)
  const full = craft.stats().planetshine
  ship.position.multiplyScalar(10)
  craft.update(chase, eye, 900)
  expect(craft.stats().planetshine).toBeGreaterThan(0)
  expect(craft.stats().planetshine).toBeLessThan(full / 10)
  ship.position.set(0, primary.body.radius + 400000, 0)
  craft.update(chase, eye, 900)
  expect(craft.stats().sunlight).toBe(1)
  expect(craft.stats().planetshine).toBeGreaterThan(0)
  expect(craft.stats().planetshine).toBeLessThan(full)
  chase.flight.primary = { ...primary, body: { ...primary.body, color: 0 } }
  craft.update(chase, eye, 900)
  expect(craft.stats().planetshine).toBe(0)
  chase.flight.primary = chase.flight.sources[0]!
  craft.update(chase, eye, 900)
  expect(craft.stats()).toMatchObject({ planetshine: 0, sunlight: 1 })
  craft.dispose()
})

test('avoids Low and cockpit shadows and restores the high chase pass', () => {
  const { scene, craft, root, chase, eye } = setup()
  const light = scene.children.find((node) => node instanceof DirectionalLight)!
  craft.update({ ...chase, settings: { ...chase.settings, preset: 'low' } }, eye, 900)
  expect(light.shadow.autoUpdate).toBe(false)
  expect(root.children[0]!.receiveShadow).toBe(false)
  craft.update(chase, eye, 900)
  expect(light.shadow.autoUpdate).toBe(true)
  expect(root.children[0]!.receiveShadow).toBe(true)
  craft.update({ ...chase, view: 'cockpit' }, eye, 900)
  expect(light.shadow.autoUpdate).toBe(false)
  craft.update(chase, eye, 900)
  expect(light.shadow.autoUpdate).toBe(true)
  craft.dispose()
})

// Simulate the renderer hook without synthesizing a GPU or a screen.
function shadowFixture() {
  const state = setup()
  const { scene, root } = state
  const light = scene.children.find((node) => node instanceof DirectionalLight)!
  const { shadow } = light
  const hull = root.children[0]!
  function renderShadow() {
    scene.updateMatrixWorld()
    shadow.map ??= new RenderTarget(512, 512)
    shadow.updateMatrices(light)
    Reflect.apply(hull.onAfterShadow, hull, [null, scene, shadow.camera, shadow.camera])
  }
  return { ...state, shadow, renderShadow }
}

test('reuses the actual ship-space depth map through a pan and invalidates changed casters', () => {
  const { scene, craft, root, chase, eye, shadow, renderShadow } = shadowFixture()
  const update = () => craft.update(chase, eye, 900)
  update()
  update()
  expect(shadow.autoUpdate).toBe(true)
  renderShadow()
  const initial = shadow.matrix.clone().multiply(root.matrixWorld)
  eye.position = new Vector3().copy(eye.position).add(new Vector3(14, 0, -12))
  update()
  expect(shadow.autoUpdate).toBe(false)
  expect(craft.stats()).toMatchObject({ vehicleShadowDraws: 1, vehicleShadows: true })
  scene.updateMatrixWorld()
  const projected = shadow.matrix.clone().multiply(root.matrixWorld)
  projected.elements.forEach((value, i) => expect(value).toBeCloseTo(initial.elements[i]!, 10))

  // Several sub-texel steps accumulate against the map, not each other.
  const { attitude } = chase.flight.ship
  for (let i = 0; i < 6; i++) {
    attitude.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.00003))
    update()
    if (i === 0) expect(shadow.autoUpdate).toBe(false)
  }
  expect(shadow.autoUpdate).toBe(true)
  renderShadow()
  update()
  expect(shadow.autoUpdate).toBe(false)
  Object.assign(chase.flight.primary.frame.position, { y: 1e10 })
  update()
  expect(shadow.autoUpdate).toBe(true)
  renderShadow()
  update()
  expect(shadow.autoUpdate).toBe(false)
  craft.update(chase, eye, 55)
  expect(craft.stats().vehicle).toBe('distant')
  expect(shadow.autoUpdate).toBe(true)
  renderShadow()
  update()
  expect(shadow.autoUpdate).toBe(true)
  renderShadow()
  update()
  expect(shadow.autoUpdate).toBe(false)
  shadow.map?.dispose()
  shadow.map = null
  update()
  expect(shadow.autoUpdate).toBe(true)
  craft.dispose()
})

test('photographs without the ship suppress thrust and invalidate any cached shadow', () => {
  const { craft, root, chase, eye, shadow, renderShadow } = shadowFixture()
  const photo = { ...chase, view: 'photo' as const }
  chase.flight.controls.throttle = 1
  craft.update(chase, eye, 900)
  renderShadow()
  craft.update(photo, eye, 900)
  expect(shadow.autoUpdate).toBe(false)
  craft.update(photo, eye, 900, true)
  expect(root.visible).toBe(false)
  expect(shadow.autoUpdate).toBe(false)
  expect(craft.stats()).toMatchObject({ plume: false, vehicle: 'hidden', vehicleShadows: false })
  craft.update(photo, eye, 900)
  expect(shadow.autoUpdate).toBe(true)
  expect(craft.stats()).toMatchObject({ plume: true, vehicle: 'full', vehicleShadows: true })
  craft.dispose()
})

test.each([false, true])('refits restore every stock colour and finish bit (atlas %s)', (live) => {
  const { craft, root, chase, eye } = setup(undefined, live)
  const original = (root.children.slice(0, 2) as Mesh[]).map(({ geometry }) => {
    const dye = geometry.getAttribute('color') as BufferAttribute
    const surface = geometry.getAttribute('finish') as BufferAttribute
    return { dye, surface, rgb: dye.array.slice(), finish: surface.array.slice() }
  })
  const update = () => craft.update(chase, eye, 900)
  update()
  const hull = original[0]!
  const colours = new Set<string>()
  for (const finish of ['ivory', 'cobalt', 'graphite', 'vermilion'] as const) {
    chase.flight.outfit = { finish, payload: 'standard' }
    update()
    colours.add(hull.dye.array.toString())
    expect(craft.stats().vehicleFinish).toBe(finish)
    const version = hull.dye.version
    chase.flight.outfit = { ...chase.flight.outfit }
    update()
    expect(hull.dye.version).toBe(version)
  }
  expect(colours.size).toBe(4)
  for (const { dye, surface, rgb, finish } of original) {
    expect(dye.array).not.toEqual(rgb)
    expect(surface.array).not.toEqual(finish)
  }
  delete chase.flight.outfit
  update()
  for (const { dye, surface, rgb, finish } of original) {
    expect(dye.array).toEqual(rgb)
    expect(surface.array).toEqual(finish)
  }
  expect(root.children).toHaveLength(4)
  craft.dispose()
})

test('the paired instruments clear the probes, crew and engines and share the landed hull', () => {
  const { craft, root, chase, eye, scene } = setup(undefined, true)
  const landing = createLandingView(scene, craft, flightGround(1), 1)
  const { flight } = chase
  flight.ship.landed = true
  flight.ship.position.set(0, 0, -flight.primary.body.radius - 8)
  flight.altitude = 8
  eye.position = flight.ship.position.clone().add(new Vector3(19, 12, -3))
  const update = () => craft.update(chase, eye, 900, false, landing.deploy(chase))
  const fitted = new Set<InstancedMesh>()
  for (const payload of ['relay', 'spectrometer', 'relay'] as const) {
    flight.outfit = { finish: 'cobalt', payload }
    update()
    landing.update(chase, eye, false)
    expect(landing.stats().landingGear).toBe(true)
    const mesh = root.getObjectByName(payload) as InstancedMesh
    fitted.add(mesh)
    expect(mesh.visible && mesh.castShadow && mesh.receiveShadow).toBe(true)
    expect(mesh.material).toBe(craft.material)
    expect([...fitted].filter((head) => head.visible)).toEqual([mesh])
    const { geometry } = mesh
    mesh.computeBoundingBox()
    const { min, max } = mesh.boundingBox!
    expect(min.x).toBeCloseTo(-max.x)
    expect(max.x).toBeGreaterThan(4.5)
    expect(min.y).toBeGreaterThan(0.25)
    expect(min.z).toBeGreaterThan(-2)
    expect(max.z).toBeLessThan(0.5)
    const p = geometry.getAttribute('position')
    const surface = geometry.getAttribute('finish')
    const lit = new Set<number>()
    let inboard = Infinity
    const matrix = new Matrix4()
    const point = new Vector3()
    for (let side = 0; side < mesh.count; side++) {
      mesh.getMatrixAt(side, matrix)
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(matrix)
        inboard = Math.min(inboard, Math.abs(point.x))
        if (surface.getZ(i) > 0.25) lit.add(Math.sign(point.x))
      }
    }
    expect(inboard).toBeGreaterThan(3)
    expect(lit).toEqual(new Set([-1, 1]))
  }
  expect(fitted.size).toBe(2)
  craft.update({ ...chase, view: 'photo' }, eye, 900, true)
  expect(root.visible).toBe(false)
  delete flight.outfit
  update()
  expect([...fitted].some((mesh) => mesh.visible)).toBe(false)
  const disposals = [...fitted].flatMap((mesh) => [
    vi.spyOn(mesh.geometry, 'dispose'),
    vi.spyOn(mesh, 'dispose'),
  ])
  const finish = vi.spyOn(craft.material, 'dispose')
  landing.dispose()
  expect(finish).not.toHaveBeenCalled()
  craft.dispose()
  for (const release of [...disposals, finish]) expect(release).toHaveBeenCalledOnce()
})

test.each([
  ['spectrometer', 0],
  ['spectrometer', 30],
  ['relay', 0],
  ['relay', 30],
] as const)(
  'Low can reveal a cold %s at %i merit from the cockpit near Meridian',
  (payload, merit) => {
    const { craft, chase, eye, scene } = setup(undefined, true)
    const budget = createAdmission(scene, new PerspectiveCamera())
    budget.begin('low', 390, 844)
    chase.settings = { ...chase.settings, preset: 'low' }
    chase.flight.merit = merit
    chase.flight.outfit = { finish: 'graphite', payload }
    const station = createStation(scene)
    const pose = portPose()
    Object.assign(pose.position, chase.flight.ship.position)
    pose.position.z -= 160
    chase.flight.station = {
      id: 'earth',
      range: 160,
      pose,
      selected: false,
      ready: false,
      docked: false,
    }
    craft.update({ ...chase, view: 'cockpit' }, eye, 900)
    station.update(chase, eye, craft.sun)
    expect(station.stats().station).toBe('Meridian')
    budget.finish(0)
    craft.update(chase, eye, 900)
    budget.finish(0)
    expect(budget.stats().uploadMisses).toBe(0)
    expect(budget.stats().frameUploadBytes).toBeGreaterThan(0)
    // Leave the same headroom as the live stream for uniforms and pass setup.
    expect(budget.stats().frameUploadBytes + 65536).toBeLessThanOrEqual(
      budget.stats().uploadLimitBytes,
    )
    station.update(chase, eye, craft.sun)
    station.dispose()
    const mesh = craft.root.getObjectByName(payload) as InstancedMesh
    expect(mesh.receiveShadow).toBe(false)
    const panel = mesh.geometry.getAttribute('finish')
    function peak() {
      let max = 0
      for (let i = 0; i < panel.count; i++) max = Math.max(max, panel.getZ(i) * 4)
      return max
    }
    const before = peak()
    // A scan lights the entrance slit. A jump dims the relay until ready.
    const working = { ...chase, scanProgress: 0.35, journal: { ...chase.journal, cooldown: 30 } }
    craft.update(working, eye, 900)
    if (payload === 'spectrometer') expect(peak()).toBeGreaterThan(before)
    else expect(peak()).toBeLessThan(before)
    budget.finish(0)
    expect(budget.stats().frameUploadBytes).toBe(panel.array.byteLength)
    craft.update({ ...working, scanProgress: 0.5 }, eye, 900)
    budget.finish(0)
    expect(budget.stats().frameUploadBytes).toBe(0)
    budget.dispose()
    craft.dispose()
  },
)

test('changing payload invalidates a submitted shadow but paint alone keeps it', () => {
  const { craft, chase, eye, shadow, renderShadow } = shadowFixture()
  const update = () => craft.update(chase, eye, 900)
  update()
  renderShadow()
  for (const payload of ['spectrometer', 'relay', 'standard'] as const) {
    chase.flight.outfit = { finish: 'ivory', payload }
    update()
    update()
    expect(shadow.autoUpdate).toBe(true)
    renderShadow()
    chase.flight.outfit = { finish: 'graphite', payload }
    update()
    expect(shadow.autoUpdate).toBe(false)
  }
  craft.dispose()
})

test.each([false, true])('paused promotions reuse one flight stencil (atlas %s)', (live) => {
  const { craft, root, chase, eye, scene } = setup(undefined, live)
  const budget = createAdmission(scene, new PerspectiveCamera())
  budget.begin('low', 390, 844)
  chase.settings = { ...chase.settings, preset: 'low' }
  const draw = () => {
    craft.update(chase, eye, 900)
    budget.finish(0)
    return budget.stats().frameUploadBytes
  }
  const { flight } = chase
  expect(flight.paused).toBe(true)
  draw()
  flight.merit = 0
  expect(draw()).toBe(0)
  expect(root.getObjectByName('Flight insignia')).toBeUndefined()
  flight.merit = 2
  const initial = draw()
  expect(initial).toBeGreaterThan(0)
  if (live) expect(initial).toBeLessThan(4096)
  const marks = root.getObjectByName('Flight insignia') as InstancedMesh
  expect(marks.material).toBe(craft.material)
  expect(marks.receiveShadow || marks.castShadow).toBe(false)
  const { geometry } = marks
  const select = vi.spyOn(geometry, 'setDrawRange')
  let count = 0
  for (const [i, rank] of ranks.entries()) {
    flight.merit = rank.merit
    expect(draw()).toBe(0)
    expect(craft.stats().vehicleRank).toBe(rank.name)
    expect(marks.visible).toBe(i > 0)
    if (i > 0) expect(geometry.drawRange.count).toBeGreaterThan(count)
    count = geometry.drawRange.count
    flight.merit++
    expect(draw()).toBe(0)
    expect(select).toHaveBeenCalledTimes(i + 1)
  }
  expect(count).toBe(geometry.index?.count ?? geometry.getAttribute('position').count)
  delete flight.merit
  expect(draw()).toBe(0)
  expect(marks.visible).toBe(false)
  expect(craft.stats().vehicleRank).toBe('Cadet')
  const releases = [marks, geometry, craft.material].map((node) => vi.spyOn(node, 'dispose'))
  craft.dispose()
  expect(marks.parent).toBeNull()
  expect(scene.children).toHaveLength(0)
  for (const release of releases) expect(release).toHaveBeenCalledOnce()
  budget.dispose()
})

test('painted insignia follow the five panels, trim visibility and cached shadows', () => {
  const { craft, root, chase, eye, shadow, renderShadow } = shadowFixture()
  craft.update(chase, eye, 900)
  renderShadow()
  chase.flight.merit = 30
  craft.update(chase, eye, 900)
  expect(shadow.autoUpdate).toBe(false)
  const marks = root.getObjectByName('Flight insignia') as InstancedMesh
  expect(marks.count).toBe(5)
  expect(marks.receiveShadow).toBe(true)
  const hull = root.children[0] as Mesh
  const positions = marks.geometry.getAttribute('position')
  const transform = new Matrix4()
  const ray = new Raycaster()
  ray.far = 0.02
  for (let i = 0; i < marks.count; i++) {
    marks.getMatrixAt(i, transform)
    transform.premultiply(root.matrixWorld)
    ray.ray.direction.set(0, 0, -1).transformDirection(transform)
    // Trace the border back to the stock panel. A lifted corner or a
    // reversed stencil misses the supporting face.
    const corners = new Set<string>()
    for (let j = 0; j < positions.count; j++) {
      if (positions.getZ(j) !== 0) continue
      ray.ray.origin.fromBufferAttribute(positions, j).applyMatrix4(transform)
      expect(ray.intersectObject(hull, false)[0]?.distance).toBeGreaterThan(0)
      corners.add([positions.getX(j), positions.getY(j)].join())
    }
    expect(corners.size).toBe(6)
  }
  function visible() {
    let found = false
    root.traverseVisible((node) => {
      if (node === marks) found = true
    })
    return found
  }
  expect(visible()).toBe(true)
  craft.update(chase, eye, 55)
  expect(visible()).toBe(false)
  craft.update({ ...chase, view: 'cockpit' }, eye, 900)
  expect(visible()).toBe(false)
  craft.update({ ...chase, view: 'photo' }, eye, 900, true)
  expect(visible()).toBe(false)
  for (const [finish, payload] of [
    ['vermilion', 'spectrometer'],
    ['cobalt', 'relay'],
    ['graphite', 'standard'],
    ['ivory', 'standard'],
  ] as const) {
    chase.flight.outfit = { finish, payload }
    craft.update({ ...chase, view: 'photo' }, eye, 900)
    expect(visible()).toBe(true)
    expect(craft.stats()).toMatchObject({
      vehicleRank: 'Fellow',
      vehicleFinish: finish,
      vehiclePayload: payload,
    })
  }
  craft.dispose()
})
