import {
  DataTexture,
  Scene,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Material,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { flightGround } from '../planet/flightGround'
import { sampled } from './admission'
import { createLandingView } from './landingView'
import { sample } from './precision/route'
import { createVehicle } from './vehicle'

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
  return { view, craft, feet, datum, stones, flight, draw, eye }
}

test('supports the ship on four flat soles, retracts gradually and respects a hidden vehicle', () => {
  const { view, craft, feet, flight, draw } = setup()
  expect(draw()).toMatchObject({ landingGear: true, landingExtension: 1, landingShadow: true })
  expect(feet.material).toBe(craft.material)
  const p = feet.geometry.getAttribute('position')
  const contacts = new Set<string>()
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) < 8) continue
    expect(p.getZ(i)).toBe(8)
    const x = p.getX(i),
      y = p.getY(i)
    expect(Math.abs(Math.abs(x) - 3)).toBeLessThan(0.5)
    expect(Math.abs(Math.abs(y) - 3)).toBeLessThan(0.5)
    contacts.add(Math.sign(x) + ',' + Math.sign(y))
  }
  expect(contacts.size).toBe(4)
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

test('uses measured clearance through first terrain publication and fixes scatter to the rotating site', () => {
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
  const matrix = stones.instanceMatrix.array.slice()
  eye.position.y += 4
  expect(draw(true).landingRebuilds).toBe(1)
  expect(stones.instanceMatrix.version).toBe(version)
  flight.ship.position.y += 40
  expect(draw(true).landingRebuilds).toBe(2)
  flight.ship.position.y -= 40
  expect(draw(true).landingRebuilds).toBe(3)
  expect(stones.instanceMatrix.array.slice(0, 16 * stones.count)).toEqual(
    matrix.slice(0, 16 * stones.count),
  )
  flight.clearance = 500
  expect(draw(true)).toMatchObject({ landingStones: 0, landingGear: false, landingShadow: false })
  view.dispose()
  craft.dispose()
})
