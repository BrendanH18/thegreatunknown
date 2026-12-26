import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { bodyRotation } from '../../src/core/frames'
import { createEphemeris } from '../../src/physics'
import { earthGround } from '../../src/planet/ground/earth'
import { reliefMask } from '../../src/planet/ground/earthRelief'
import { solarSystem } from '../../src/universe/sol'
import { station } from '../../tools/worlds/surface-sunset/station.mjs'

const system = solarSystem()
const earth = system.bodies.find((b) => b.id === 'earth')!
const sun = system.bodies[0]!
const up = new Vector3(0.685633040343894, 0.24618488345498085, 0.6850549884111823)
const bits = Uint8Array.from(gunzipSync(readFileSync('public/approach.bin')))
const ground = earthGround(bits, 596)
const scene = { earth, sun, ground }

function support(time: number) {
  const spin = new Quaternion()
  bodyRotation(earth, time, spin)
  const position = up
    .clone()
    .multiplyScalar(earth.radius + ground.height(up) + 8)
    .applyQuaternion(spin)
  const velocity = new Vector3().crossVectors(earth.pole, position).multiplyScalar(earth.spinRate)
  return {
    phase: 'supported',
    permitted: true,
    tick: 39401,
    time,
    bodyFixedUp: up,
    bodyRotation: spin,
    ship: {
      landed: true,
      attitude: new Quaternion(),
      position,
      velocity,
      angularVelocity: new Vector3().copy(earth.pole).multiplyScalar(earth.spinRate),
    },
  }
}

test('the released coastline admits the landing site and excludes open ocean', async () => {
  await reliefMask(bits)
  const picture = support(21075815)
  expect(ground.dry(...up.toArray())).toBe(true)
  const pacific = new Vector3(-1, 0, 0)
  expect(ground.bed(...pacific.toArray())).toBeLessThan(0)
  expect(() => station(scene, { ...picture, bodyFixedUp: pacific })).toThrow(/dry/)
  expect(() => station(scene, { ...picture, permitted: false })).toThrow(/supported/)
  expect(() => station(scene, { ...picture, phase: 'departing' })).toThrow(/supported/)
})

test.each([21075815, 21105000])('locates the next setting from day or night at %i', (time) => {
  const picture = support(time)
  const before = structuredClone(picture)
  const { point, pose, setting, q } = station(scene, picture)
  expect(pose.time).toBe(time)
  expect(pose.tick).toBe(picture.tick)
  expect(point.length() - earth.radius - ground.height(up)).toBeCloseTo(36)
  expect(pose.position.distanceTo(picture.ship.position)).toBeCloseTo(28)
  // The eye turns with the ground, whatever arm the ship state gives it.
  const ground36 = new Vector3().crossVectors(earth.pole, pose.position)
  expect(pose.velocity.distanceTo(ground36.multiplyScalar(earth.spinRate))).toBeLessThan(1e-6)
  expect(pose.quaternion).toEqual(picture.bodyRotation.clone().multiply(q).toArray())
  expect(setting).toBeGreaterThan(0)
  expect(setting).toBeLessThan(90000)
  const tree = createEphemeris(system)
  const spin = new Quaternion()
  function light(offset: number) {
    const epoch = time + setting + offset
    tree.sample(epoch)
    bodyRotation(earth, epoch, spin)
    return new Vector3()
      .copy(tree.frame('earth').position)
      .negate()
      .normalize()
      .applyQuaternion(spin.invert())
  }
  expect(light(-120).dot(up)).toBeGreaterThan(0)
  expect(light(120).dot(up)).toBeLessThan(0)
  const centre = light(0).applyQuaternion(q.clone().invert())
  expect(Math.abs(centre.x)).toBeLessThan(0.001)
  expect(centre.z).toBeLessThan(-0.99)
  expect(structuredClone(picture)).toEqual(before)
})
