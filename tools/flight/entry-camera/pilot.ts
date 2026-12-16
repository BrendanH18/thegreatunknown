import { Quaternion, Vector3 } from 'three/webgpu'
import type { ReturnSample } from '../return-guidance'

type Sample = Pick<ReturnSample, 'tick' | 'time'> & {
  ship: Pick<ReturnSample['ship'], 'position' | 'velocity' | 'attitude' | 'angularVelocity'>
}

// Body metres, within the glazed deck (-5.38 to -4.10 m). The dorsal
// crown is at 1.55 m here, the forward sill at 1.34 m. No gimbal.
export function pilotEye(s: Sample, aspect: number) {
  const { ship, tick, time } = s
  const q = new Quaternion().copy(ship.attitude)
  if (!(Number.isFinite(aspect) && aspect > 0 && Math.abs(q.lengthSq() - 1) < 1e-9))
    throw RangeError('Invalid cockpit geometry')
  const arm = new Vector3(0, 1.415, -4.33).applyQuaternion(q)
  const position = arm.clone().add(ship.position)
  const velocity = new Vector3()
    .copy(ship.angularVelocity)
    .applyQuaternion(q)
    .cross(arm)
    .add(ship.velocity)
  return { tick, time, position, velocity, quaternion: q.toArray(), fov: 51, skiff: 2 as const }
}

export function requireSeat(s: Sample, aspect: number, pose: ReturnType<typeof pilotEye>) {
  const p = pilotEye(s, aspect)
  if (!(
    pose.tick === p.tick &&
    pose.time === p.time &&
    pose.skiff === 2 &&
    pose.fov === p.fov &&
    p.position.equals(pose.position) &&
    p.velocity.equals(pose.velocity) &&
    p.quaternion.every((v, i) => pose.quaternion[i] === v)
  ))
    throw Error('Stale cockpit pose')
}
