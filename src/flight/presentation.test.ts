import { Vector3 } from 'three/webgpu'
import { it, expect } from 'vitest'
import { relativeState } from '../core'
import { createEphemeris } from '../physics/ephemeris'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { arrive } from './arrival'
import { createPresentation } from './presentation'

const system = solarSystem()
const earth = system.bodies.find((b) => b.id === 'earth')!
function unexpected(): never {
  throw new Error('Short motion used the high-warp solver')
}

it('samples a cubic and its derivative, retaining no borrowed ship or simulation frames', () => {
  const sim = createEphemeris(system)
  const vis = createEphemeris(system)
  const before = structuredClone(sim.frame('earth').position)
  const ship = createShip('earth', {
    position: { x: earth.radius + 10, y: 0, z: 2 },
    velocity: { x: 0, y: 1, z: 0 },
  })
  const track = createPresentation(vis, ship, 0, unexpected)
  ship.position.y = 10
  ship.velocity.y = 13
  ship.attitude.z = -Math.SQRT1_2
  ship.attitude.w = -Math.SQRT1_2
  ship.fuel = 10
  track.push(ship, 2, false)
  ship.position.y = 999
  const view = track.sample(0.5)
  const pos = view.ship.position
  expect(view.time).toBe(1)
  expect(pos.x - earth.radius).toBe(10)
  expect(pos.y).toBeCloseTo(2, 12) // t³ + t
  expect(view.ship.velocity.y).toBeCloseTo(4, 12)
  expect(view.ship.attitude.z).toBeCloseTo(Math.sin(Math.PI / 8), 12)
  expect(view.ship.attitude.w).toBeCloseTo(Math.cos(Math.PI / 8), 12)
  expect(view.ship.fuel).toBe(9005)
  expect(sim.frame('earth').position).toEqual(before)
  sim.sample(1)
  expect(sim.frame('earth').position).toEqual(vis.frame('earth').position)
  expect(track.sample(1)).toBe(view)
  expect(view.ship.position).toBe(pos)
  expect(pos.y).toBe(10)
  expect(track.sample(0).ship.position.y).toBe(0)
  expect(() => track.sample(-1)).toThrow(RangeError)
  expect(() => track.push(ship, -1, false)).toThrow(RangeError)
})

it('translates the old endpoint in its own epoch on entering a moving frame, then returns', () => {
  const vis = createEphemeris(system)
  const stamp = createEphemeris(system)
  const moon = stamp.frame('moon')
  const earthFrame = stamp.frame('earth')
  const pv = { position: new Vector3(), velocity: new Vector3() }
  relativeState(moon, earthFrame, pv)
  const ship = createShip('earth', pv)
  const track = createPresentation(vis, ship, 0, unexpected)
  ship.frameId = 'moon'
  ship.position = { x: 0, y: 0, z: 0 }
  ship.velocity = { x: 0, y: 0, z: 0 }
  track.push(ship, 1, false)
  let view = track.sample(0.5)
  expect(view.ship.frameId).toBe('moon')
  expect(view.ship.position).toEqual(ship.position)
  expect(view.ship.velocity).toEqual(ship.velocity)
  stamp.sample(2)
  relativeState(moon, earthFrame, pv)
  ship.frameId = 'earth'
  Object.assign(ship.position, pv.position)
  Object.assign(ship.velocity, pv.velocity)
  track.push(ship, 2, false)
  view = track.sample(0.5)
  expect(view.ship.frameId).toBe('earth')
  expect(
    new Vector3().subVectors(view.ship.position, vis.frame('moon').position).length(),
  ).toBeLessThan(1e-5)
  expect(
    new Vector3().subVectors(view.ship.velocity, vis.frame('moon').velocity).length(),
  ).toBeLessThan(1e-5)
  track.reset(ship, 100)
  expect(track.sample(0.3).time).toBe(100)
  expect(track.sample(0.9).ship).toEqual(ship)
})

it('delegates the curved coast instead of drawing a chord through the planet', () => {
  const vis = createEphemeris(system)
  const { ship } = arrive(earth, true)
  const radius = earth.radius + 400000
  const rate = Math.sqrt(earth.mu / radius ** 3)
  const coastTime = Math.PI / rate
  const atStart = new Vector3().copy(ship.position)
  const along = new Vector3().copy(ship.velocity).normalize()
  const track = createPresentation(vis, ship, 0, (start, t, seconds, out) => {
    expect(start.position).toEqual(ship.position)
    expect(t).toBe(0)
    const phase = rate * seconds
    Object.assign(
      out.position,
      atStart
        .clone()
        .multiplyScalar(Math.cos(phase))
        .addScaledVector(along, radius * Math.sin(phase)),
    )
    Object.assign(
      out.velocity,
      atStart
        .clone()
        .multiplyScalar(-rate * Math.sin(phase))
        .addScaledVector(along, radius * rate * Math.cos(phase)),
    )
    return 'earth'
  })
  const end = structuredClone(ship)
  Object.assign(end.position, atStart.clone().negate())
  Object.assign(end.velocity, along.clone().multiplyScalar(-radius * rate))
  track.push(end, coastTime, true)
  const p = track.sample(0.5).ship
  expect(new Vector3().copy(p.position).length() - earth.radius).toBeCloseTo(400000, 7)
  expect(new Vector3().copy(p.velocity).angleTo(atStart.clone().negate())).toBeLessThan(3e-8)
  expect(track.sample(1).ship).toEqual(end)
  end.landed = true
  track.push(end, coastTime, false)
  expect(track.sample(0).ship.landed).toBe(true)
})
