import {
  Mesh,
  MeshBasicNodeMaterial,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import type { ExcursionDisplay, FieldSample, FieldSite } from '../core/contracts'
import { sampleKinds } from '../core/field'
import { offsetPoint } from '../planet/footing'
import { createFieldParty } from './fieldParty'
import { fieldSuit } from './fieldSuit'
import { radius, sample } from './precision/route'

function setup() {
  const scene = new Scene()
  const party = createFieldParty(scene)
  const { session } = sample(8)
  const body = {
    ...session.flight.primary.body,
    mu: 9.81 * radius ** 2,
    pole: { x: 0, y: 0, z: 1 },
    spinRate: Math.PI / 2,
  }
  const primary = { ...session.flight.primary, body }
  const eye = {
    id: 'eye',
    parent: primary.frame,
    position: new Vector3(radius + 2, 0.013, -4),
    velocity: new Vector3(),
  }
  const sun = new Vector3(1, 0, 0)
  const walker = {
    bodyId: body.id,
    latitude: 0,
    longitude: 0,
    altitude: 0,
    heading: 0,
    distance: 0,
  }
  const sites: FieldSite[] = sampleKinds.map((kind, index) => ({
    ...offsetPoint(radius, walker, 30 * index, 8, { latitude: 0, longitude: 0 }),
    altitude: 0,
    sampled: false,
    kind,
    name: kind,
    finding: '',
  }))
  const field = {
    walker,
    speed: 0,
    sites,
    stakes: [] as FieldSample[],
    shipDistance: 10,
    shipBearing: 0,
    selected: 0,
    distance: 8,
    bearing: 0,
    canBoard: false,
    canSample: false,
    message: '',
  }
  const ship = {
    ...session.flight.ship,
    position: new Vector3(radius + 8, 0, 10),
    frameId: body.id,
  }
  const flight = {
    ...session.flight,
    primary,
    ship,
    time: 0,
    excursion: field as ExcursionDisplay | null,
  }
  const current = { ...session, flight, settings: { ...session.settings } }
  function draw() {
    party.update(current, eye, sun)
    scene.updateMatrixWorld()
    return party.stats()
  }
  return { scene, party, session, current, flight, field, body, sun, eye, walker, draw }
}

test('anchors boots and outcrops relative to the eye through spin, heading changes and polar crossings', () => {
  const { scene, party, walker, eye, flight, draw } = setup()
  draw()
  const suit = scene.getObjectByName('Survey suit')!
  const vein = scene.getObjectByName('Field site · vein')!
  expect(suit.position.distanceTo(new Vector3(-2, -0.013, 4))).toBeLessThan(1e-7)
  const front = () => new Vector3(0, 0, -1).applyQuaternion(suit.quaternion)
  expect(front().z).toBeCloseTo(1)
  expect(vein.getWorldPosition(new Vector3()).distanceTo(suit.position)).toBeCloseTo(8, 6)
  flight.time = 1
  walker.heading = 90
  eye.position.set(-0.013, radius + 2, -4)
  draw()
  expect(suit.position.distanceTo(new Vector3(0.013, -2, 4))).toBeLessThan(1e-7)
  expect(front().x).toBeCloseTo(-1)
  expect(vein.getWorldPosition(new Vector3()).z).toBeCloseTo(12, 6)
  walker.latitude = 90
  walker.longitude = 180
  eye.position.set(0, 0, radius + 2)
  draw()
  expect(suit.position.length()).toBeCloseTo(2)
  expect(front().length()).toBeCloseTo(1)
  party.dispose()
})

test('moves from actual ground displacement, stops on a blocked step and does not animate on a paused redraw', () => {
  const { scene, party, field, walker, flight, draw } = setup()
  draw()
  const boots = scene.getObjectsByProperty('name', 'Boot')
  const chest = scene.getObjectByName('Life support')!
  expect(boots).toHaveLength(2)
  const left = boots[0]!
  const right = boots[1]!
  field.speed = 2
  function walk(heading: number, metres: number) {
    offsetPoint(radius, walker, heading, metres, walker)
    walker.distance += metres
    draw()
  }
  walk(0, 0.12)
  const stance = left.getWorldPosition(new Vector3())
  walk(0, 0.12)
  expect(left.getWorldPosition(new Vector3()).distanceTo(stance)).toBeLessThan(1e-6)
  expect(right.position.y).toBeGreaterThan(left.position.y)
  const held = right.matrix.clone()
  flight.time = 2
  draw()
  expect(right.matrix).toEqual(held)
  field.speed = 0
  draw()
  expect(left.position.y).toBeCloseTo(0.12)
  expect(right.position.y).toBeCloseTo(0.12)
  expect(chest.rotation.x).toBeCloseTo(0)
  field.speed = 2
  walk(90, 0.1)
  expect(left.position.z).toBeCloseTo(0, 6)
  expect(right.position.x).toBeGreaterThan(0.14)
  party.dispose()
})

test('keeps knees connected on a 25 degree slope, reduces secondary motion and changes stride in lunar gravity', () => {
  const material = new MeshBasicNodeMaterial()
  const suit = fieldSuit(material)
  const grade = new Vector3(0, 0, Math.tan((25 * Math.PI) / 180))
  const hip = suit.root.getObjectByName('Life support')!
  const leg = suit.limbs[0]!
  suit.pose(0.12, 2, 1.62, false, 0, 1, grade)
  const stride = leg.boot.position.z
  expect(hip.rotation.x).toBeLessThan(0)
  for (const { thigh, shin, boot } of suit.limbs) {
    expect(thigh.position.distanceTo(shin.position)).toBeCloseTo(0.433, 6)
    expect(shin.position.distanceTo(boot.position)).toBeCloseTo(0.433, 6)
  }
  suit.pose(0, 0, 9.81, false, 0, 1, grade)
  suit.pose(0.12, 2, 9.81, false, 0, 1, grade)
  expect(Math.abs(leg.boot.position.z - stride)).toBeGreaterThan(0.02)
  suit.pose(0.1, 4, 9.81, true, 0, 1, grade)
  expect(hip.quaternion.angleTo(suit.root.quaternion)).toBeCloseTo(0)
  expect(leg.arm.rotation.x).toBeCloseTo(-0.13)
  const geometry = new Set<BufferGeometry>()
  suit.root.traverse((m) => {
    if (m instanceof Mesh) geometry.add(m.geometry)
  })
  for (const g of geometry) g.dispose()
  material.dispose()
})

test('marks fresh sites optically, plants only logged stakes and lights the field after sunset', () => {
  const { scene, party, field, sun, draw } = setup()
  expect(draw()).toMatchObject({
    fieldParty: true,
    fieldSites: 4,
    fieldGuide: 'Guide · site',
    fieldLamp: 0,
  })
  const stakes = scene.getObjectsByProperty('name', 'Sample stake')
  const cues = scene.getObjectsByProperty('name', 'Survey cue')
  expect(stakes.filter((m) => m.visible)).toHaveLength(0)
  expect(cues.filter((m) => m.visible)).toHaveLength(4)
  const shapes = sampleKinds.map((kind) => {
    const { geometry } = scene.getObjectByName('Field site · ' + kind) as Mesh
    return geometry.getAttribute('position').array.join()
  })
  expect(new Set(shapes).size).toBe(4)
  expect((scene.getObjectByName('Guide · site') as Mesh).material).toMatchObject({
    depthTest: false,
    depthWrite: false,
  })
  field.canSample = true
  expect(draw().fieldGuide).toBe('Guide · ready')
  field.sites[0] = { ...field.sites[0]!, sampled: true }
  sun.negate()
  expect(draw()).toMatchObject({ fieldGuide: 'Guide · logged', fieldLamp: 1 })
  expect(stakes.filter((m) => m.visible)).toHaveLength(1)
  expect(cues.filter((m) => m.visible)).toHaveLength(3)
  field.selected = -1
  expect(draw().fieldGuide).toBe('Guide · ship')
  field.canBoard = true
  expect(draw().fieldGuide).toBe('Guide · board')
  field.sites.length = 0
  expect(draw().fieldSites).toBe(0)
  expect(cues.some((m) => m.visible)).toBe(false)
  party.dispose()
})

test('draws a previous stake at the logged position without adding a survey cue', () => {
  const { scene, field, walker, draw, party } = setup()
  field.stakes.push({
    ...offsetPoint(radius, walker, 90, 36, { latitude: 0, longitude: 0 }),
    bodyId: walker.bodyId,
    altitude: 0,
    kind: 'core',
    time: 12,
  })
  expect(draw()).toMatchObject({ fieldSites: 4, fieldPastSites: 1, fieldGuide: 'Guide · site' })
  const stakes = scene.getObjectsByProperty('name', 'Sample stake').filter((m) => m.visible)
  const cues = scene.getObjectsByProperty('name', 'Survey cue').filter((m) => m.visible)
  expect(stakes).toHaveLength(1)
  expect(cues).toHaveLength(4)
  const suit = scene.getObjectByName('Survey suit')!
  const point = stakes[0]!.parent!
  expect(point.position.distanceTo(suit.position)).toBeCloseTo(36, 5)
  // At longitude zero and no spin, east is +Y and north is +Z.
  expect(point.position.y - suit.position.y).toBeCloseTo(36, 5)
  expect(point.position.z - suit.position.z).toBeCloseTo(0, 5)
  expect(point.getObjectByName('Field site · core')).toBeDefined()
  field.stakes.length = 0
  expect(draw().fieldPastSites).toBe(0)
  expect(point.visible).toBe(false)
  party.dispose()
})

test('clears the helmet on boarding and keeps a cue small as the eye passes a site', () => {
  const { scene, party, field, flight, eye, draw } = setup()
  field.selected = -1
  field.canBoard = true
  field.shipDistance = 6.8
  eye.position.set(radius + 2.15, 0, -9.8)
  flight.ship.position.set(radius + 8, 0, field.shipDistance)
  draw()
  const board = scene.getObjectByName('Guide · board')!
  expect(board.position.y).toBeLessThan(-board.scale.x * 1.5)
  expect(board.position.y / board.position.z).toBeLessThan(-0.08)
  field.selected = 0
  eye.position.set(radius + 2.15, 0, 7.99)
  draw()
  const pin = scene.getObjectByName('Guide · site')!
  expect(pin.scale.x / pin.position.length()).toBeCloseTo(0.055, 2)
  party.dispose()
})

test('creates no aboard resources, hides everything on boarding and retires shared parts once', () => {
  const { scene, party, session, flight, field, eye, sun, draw } = setup()
  party.update(session, eye, sun)
  expect(scene.children).toHaveLength(0)
  draw()
  const root = scene.getObjectByName('Field party')!
  const resources = new Set<BufferGeometry | Material>()
  const guides = new Set<unknown>()
  // One marker mesh swaps between five geometries.
  for (const change of [
    {},
    { canSample: true },
    { sites: [{ ...field.sites[0]!, sampled: true }, ...field.sites.slice(1)] },
    { selected: -1 },
    { canBoard: true },
  ]) {
    Object.assign(field, change)
    guides.add(draw().fieldGuide)
    root.traverse((m) => {
      if (m instanceof Mesh) {
        resources.add(m.geometry)
        resources.add(m.material)
      }
    })
  }
  expect(guides.size).toBe(5)
  const release = Array.from(resources, (r) => vi.spyOn(r, 'dispose'))
  flight.excursion = null
  expect(draw()).toMatchObject({
    fieldParty: false,
    fieldSites: 0,
    fieldLamp: 0,
    fieldGuide: 'none',
  })
  expect(root.visible).toBe(false)
  flight.excursion = field
  draw()
  expect(scene.children).toEqual([root])
  party.update(session, eye, sun)
  expect(root.visible).toBe(false)
  party.dispose()
  party.dispose()
  expect(draw().fieldParty).toBe(false)
  expect(scene.children).toHaveLength(0)
  for (const dispose of release) expect(dispose).toHaveBeenCalledTimes(1)
})
