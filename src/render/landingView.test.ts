import {
  DataTexture,
  Quaternion,
  Scene,
  Triangle,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Material,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { bodyRotation } from '../core/frames'
import type { ExcursionDisplay } from '../core/contracts'
import { flightGround } from '../planet/flightGround'
import { sampled } from './admission'
import * as fieldParty from './fieldParty'
import { createLandingView } from './landingView'
import { sample } from './precision/route'
import { createVehicle } from './vehicle'
import { walkDatum } from './walkAxes'

function setup() {
  const scene = new Scene()
  const craft = createVehicle(scene)
  const view = createLandingView(scene, craft, flightGround(1), 1)
  const { session } = sample(8)
  const primary = session.flight.primary
  const position = new Vector3().copy(primary.body.pole).multiplyScalar(primary.body.radius + 8)
  const ship = { ...session.flight.ship, frameId: primary.frame.id, position }
  const flight = {
    ...session.flight,
    ship,
    altitude: 8,
    clearance: undefined as number | undefined,
    excursion: null as ExcursionDisplay | null,
  }
  const chase = { ...session, flight, view: 'chase' as const }
  const eye = {
    id: 'eye',
    parent: primary.frame,
    position: position.clone().add(new Vector3(0, 32, 6)),
    velocity: new Vector3(),
  }
  const feet = craft.root.getObjectByName('Landing gear') as Mesh
  const datum = scene.getObjectByName('Local datum') as Mesh
  const stones = scene.getObjectByName('Surface fragments') as InstancedMesh
  function draw(terrain = false, hide = false, day?: DataTexture, cockpit = false) {
    const session = cockpit ? { ...chase, view: 'cockpit' as const } : chase
    const extension = view.deploy(session)
    craft.update(session, eye, 1000, hide, extension)
    view.update(session, eye, terrain, day)
    return view.stats()
  }
  return { scene, view, craft, feet, datum, stones, flight, draw, eye }
}

test('supports the ship on four flat soles, retracts gradually and respects a hidden vehicle', () => {
  const { view, craft, feet, flight, draw } = setup()
  expect(draw()).toMatchObject({ landingGear: true, landingExtension: 1, landingShadow: true })
  expect(feet.material).toBe(craft.material)
  const p = feet.geometry.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) < 8) continue
    expect(p.getZ(i)).toBe(8)
    const x = p.getX(i),
      y = p.getY(i)
    expect(Math.abs(Math.abs(x) - 3)).toBeLessThan(0.5)
    expect(Math.abs(Math.abs(y) - 3)).toBeLessThan(0.5)
  }
  const soles: Record<string, number> = {}
  const index = feet.geometry.index!
  const face = new Triangle()
  for (let i = 0; i < index.count; i += 3) {
    face.setFromAttributeAndIndices(p, index.getX(i), index.getX(i + 1), index.getX(i + 2))
    if (Math.min(face.a.z, face.b.z, face.c.z) < 8) continue
    const key = Math.sign(face.a.x) + ',' + Math.sign(face.a.y)
    soles[key] = (soles[key] ?? 0) + face.getArea()
  }
  expect(Object.keys(soles)).toHaveLength(4)
  for (const area of Object.values(soles)) expect(area).toBeGreaterThan(0.6)
  const lights = craft.root.position.clone()
  expect(draw(false, false, undefined, true)).toMatchObject({
    landingGear: false,
    landingShadow: true,
  })
  expect(craft.root.visible).toBe(false)
  expect(craft.illuminates).toBe(true)
  expect(craft.root.position).toEqual(lights)
  expect(draw(false, true)).toMatchObject({ landingGear: false, landingShadow: false })
  expect(craft.illuminates).toBe(false)
  flight.altitude = 240
  expect(draw().landingExtension).toBeCloseTo(0.5)
  flight.altitude = 6500
  expect(draw()).toMatchObject({
    landingGear: false,
    landingDatum: false,
    landingStones: 0,
    landingShadow: false,
  })
  view.dispose()
  craft.dispose()
})

test('admits sampled relief and borrowed Earth colour, releases only local allocations once', () => {
  const { view, craft, feet, datum, stones, draw, flight } = setup()
  const day = new DataTexture(null, 512, 256)
  const [grit] = sampled(datum.material as Material)
  expect(grit).toBeInstanceOf(DataTexture)
  expect(draw(false, false, day).landingDatum).toBe(true)
  expect(new Set(sampled(datum.material as Material))).toEqual(new Set([day, grit]))
  const lit = datum.material
  for (const height of [6001, 5999, 6020, 5900]) {
    flight.altitude = height
    expect(draw(false, false, day).landingDatum).toBe(height < 6000)
    expect(datum.material).toBe(lit)
  }
  const borrowed = [day, craft.material].map((item) => vi.spyOn(item, 'dispose'))
  const held = [
    feet.geometry,
    datum.geometry,
    datum.material as Material,
    grit!,
    stones,
    stones.geometry,
    stones.material as Material,
  ].map((item) => vi.spyOn(item, 'dispose'))
  view.dispose()
  view.dispose()
  for (const resource of held) expect(resource).toHaveBeenCalledTimes(1)
  for (const resource of borrowed) expect(resource).not.toHaveBeenCalled()
  expect([feet, datum, stones].every((mesh) => mesh.parent === null)).toBe(true)
  craft.dispose()
  day.dispose()
})

test('uses measured clearance through first terrain publication and restores the same scatter on return', () => {
  const { view, craft, datum, stones, flight, draw, eye } = setup()
  flight.primary = { ...flight.primary, body: { ...flight.primary.body, id: 'moon' } }
  flight.altitude = -295
  flight.clearance = 8
  expect(draw()).toMatchObject({ landingDatum: true, landingStones: 0, landingExtension: 1 })
  view.resolved()
  expect(datum.visible).toBe(false)
  const first = draw(true)
  expect(first.landingDatum).toBe(false)
  expect(first.landingStones).toBeGreaterThan(100)
  const version = stones.instanceMatrix.version
  const { count } = stones
  const matrix = stones.instanceMatrix.array.slice(0, 16 * count)
  eye.position.y += 4
  expect(draw(true).landingRebuilds).toBe(1)
  expect(stones.instanceMatrix.version).toBe(version)
  flight.ship.position.y += 40
  expect(draw(true).landingRebuilds).toBe(2)
  flight.ship.position.y -= 40
  expect(draw(true).landingRebuilds).toBe(3)
  expect(stones.count).toBe(count)
  expect(stones.instanceMatrix.array.slice(0, 16 * count)).toEqual(matrix)
  flight.clearance = 500
  expect(draw(true)).toMatchObject({ landingStones: 0, landingGear: false, landingShadow: false })
  view.dispose()
  craft.dispose()
})

test('carries the scatter with a spinning body without rebuilding it', () => {
  const { view, craft, stones, flight, draw, eye } = setup()
  const body = { ...flight.primary.body, id: 'moon', spinRate: 0.001 }
  flight.primary = { ...flight.primary, body }
  flight.clearance = 8
  const ship = new Vector3(body.radius + 8, 0, 0)
  const camera = new Vector3(body.radius + 14, 32, 0)
  const spin = new Quaternion()
  function at(time: number) {
    flight.time = time
    bodyRotation(body, time, spin)
    flight.ship.position.copy(ship).applyQuaternion(spin)
    eye.position.copy(camera).applyQuaternion(spin)
    expect(draw(true).landingRebuilds).toBe(1)
    expect(stones.quaternion.angleTo(spin)).toBeLessThan(1e-7)
    return stones.position.clone().applyQuaternion(spin.clone().invert())
  }
  const first = at(0)
  const start = spin.clone()
  const { version } = stones.instanceMatrix
  expect(at(600).distanceTo(first)).toBeLessThan(1e-6)
  expect(spin.angleTo(start)).toBeCloseTo(0.6, 6)
  expect(stones.instanceMatrix.version).toBe(version)
  view.dispose()
  craft.dispose()
})

test('keeps one field party across terrain handoff and boarding, with scatter following the boots', () => {
  const { scene, view, craft, stones, flight, draw, eye } = setup()
  const party = { update: vi.fn(), stats: () => ({ fieldTest: true }), dispose: vi.fn() }
  const create = vi.spyOn(fieldParty, 'createFieldParty').mockReturnValue(party)
  try {
    flight.primary = { ...flight.primary, body: { ...flight.primary.body, id: 'moon' } }
    flight.clearance = 8
    draw()
    expect(create).not.toHaveBeenCalled()
    const walker = {
      bodyId: 'moon',
      latitude: 90,
      longitude: 0,
      altitude: -26,
      heading: 0,
      distance: 0,
    }
    const outside = {
      walker,
      speed: 0,
      shipDistance: 7,
      shipBearing: 180,
      canBoard: true,
      sites: [],
      stakes: [],
      selected: -1,
      distance: 7,
      bearing: 180,
      canSample: false,
      message: '',
    }
    flight.excursion = outside
    // A saved preference for the seat must not hide the ship on a walk.
    expect(draw(false, false, undefined, true)).toMatchObject({
      landingDatum: true,
      landingStones: 0,
      landingGear: true,
      fieldTest: true,
    })
    const cut = craft.material.maskNode
    expect(cut).toBeTruthy()
    const version = craft.material.version
    expect(create).toHaveBeenCalledWith(scene)
    expect(party.update).toHaveBeenCalledWith(expect.objectContaining({ flight }), eye, craft.sun)
    view.resolved()
    expect(draw(true)).toMatchObject({ landingDatum: false, landingRebuilds: 1 })
    const first = stones.position.clone()
    walker.latitude = 89.994
    expect(draw(true).landingRebuilds).toBe(2)
    expect(first.distanceTo(stones.position)).toBeGreaterThan(600)
    // Neither local ground path draws, but the field party still needs its update.
    flight.clearance = 102
    expect(draw(true)).toMatchObject({ landingDatum: false, landingStones: 0 })
    expect(party.update).toHaveBeenCalledTimes(4)
    expect(craft.material.version).toBe(version)
    flight.excursion = null
    expect(draw(true, false, undefined, true).landingGear).toBe(false)
    expect(craft.material.maskNode).toBeNull()
    expect(party.update).toHaveBeenCalledTimes(5)
    flight.clearance = 8
    flight.excursion = outside
    draw(true)
    expect(craft.material.maskNode).toBe(cut)
    expect(create).toHaveBeenCalledTimes(1)
    view.dispose()
    view.dispose()
    expect(craft.material.maskNode).toBeNull()
    expect(party.dispose).toHaveBeenCalledTimes(1)
  } finally {
    create.mockRestore()
    view.dispose()
    craft.dispose()
  }
})

test('the cold proxy supports both the boots and a distant ship above or below them', () => {
  const up = new Vector3(1, 2, 3).normalize()
  const east = new Vector3(-2, 1, 0).normalize()
  const radius = 1_737_400
  const boots = up.clone().multiplyScalar(radius)
  for (const rise of [-34, 0, 58]) {
    const ship = boots
      .clone()
      .addScaledVector(east, 875)
      .setLength(radius + rise)
    const centre = ship.clone().normalize()
    const proxy = walkDatum(up, radius, radius + rise, centre)
    expect(boots.distanceTo(centre)).toBeCloseTo(proxy, 6)
    expect(ship.distanceTo(centre)).toBeCloseTo(proxy, 6)
    if (!rise) expect(centre.length()).toBe(0)
  }
})
