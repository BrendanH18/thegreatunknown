import {
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  RenderTarget,
  Scene,
  Vector3,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { sample } from './precision/route'
import { createSurfaceNight } from './surfaceNight'
import { createVehicle } from './vehicle'

function setup(display?: Parameters<typeof createVehicle>[1]) {
  const scene = new Scene()
  const craft = createVehicle(scene, display)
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
