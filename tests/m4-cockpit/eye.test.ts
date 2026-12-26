import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { skiffEye } from '../../tools/flight/entry-camera/index.mjs'
import { skiffEye as exterior } from '../../tools/flight/entry-camera/eye'
import { pilotEye, requireSeat } from '../../tools/flight/entry-camera/pilot'

const ship = {
  position: new Vector3(35, -320, 6700000),
  velocity: new Vector3(-5678, 3654, 77),
  angularVelocity: new Vector3(1, 2, -3),
  attitude: new Quaternion(0.25, 0.5, 0.2, 0.7).normalize(),
}
const state = { ship, altitude: 329000, tick: 927, time: 510.5 }

test.each([390 / 844, 1280 / 720])('both chase views survive a cockpit cycle at %f', (aspect) => {
  const frozen = JSON.stringify(state)
  const cycle = [1, -1, 2, 1].map((side) => skiffEye(state, aspect, side))
  expect(cycle[0]).toEqual(exterior(state, aspect, 1))
  expect(cycle[1]).toEqual(exterior(state, aspect, -1))
  expect(cycle[2]).toEqual(pilotEye(state, aspect))
  expect(cycle[3]).toEqual(cycle[0])
  expect(JSON.stringify(state)).toBe(frozen)
})

test('the pilot follows the window and angular velocity on the same accepted tick', () => {
  const eye = pilotEye(state, 0.5)
  const arm = eye.position
    .clone()
    .sub(ship.position)
    .applyQuaternion(ship.attitude.clone().invert())
  expect(arm.x).toBeCloseTo(0, 8)
  expect(arm.y).toBeCloseTo(1.415, 8)
  expect(arm.z).toBeCloseTo(-4.33, 8)
  const w = ship.angularVelocity
  const step = (dt: number) =>
    arm
      .clone()
      .applyAxisAngle(w.clone().normalize(), w.length() * dt)
      .applyQuaternion(ship.attitude)
  const dt = 1e-5
  const spin = step(dt)
    .sub(step(-dt))
    .divideScalar(2 * dt)
  expect(eye.velocity.clone().sub(ship.velocity).distanceTo(spin)).toBeLessThan(1e-6)
  expect(eye.quaternion).toEqual(ship.attitude.toArray())
  expect(() => requireSeat(state, 0.5, eye)).not.toThrow()
  expect(() => requireSeat({ ...state, tick: state.tick + 1 }, 0.5, eye)).toThrow(/Stale/)
  expect(() => requireSeat(state, 0.5, { ...eye, velocity: ship.velocity })).toThrow(/Stale/)
  expect(() => pilotEye(state, 0)).toThrow(/geometry/)
})
