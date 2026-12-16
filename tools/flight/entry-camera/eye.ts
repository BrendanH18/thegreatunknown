import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { skiffEye as close } from '../return-skiff/eye'

type Picture = Parameters<typeof close>[0] & { altitude: number }

function ease(x: number) {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

// A fixed arm on the port quarter. The vehicle turns through retrograde
// and then points radially out. Never interpolate the offset between them.
// The original starboard close-up remains a manual, same-tick choice.
export function skiffEye(s: Picture, aspect: number, side: 1 | -1 = 1) {
  if (side === -1) return close(s, aspect, side)
  if (side !== 1 || !Number.isFinite(aspect) || aspect <= 0 || !Number.isFinite(s.altitude))
    throw RangeError('Invalid entry camera')
  const { ship } = s
  const arm = new Vector3(-17, 20, -1.3)
    .multiplyScalar(Math.max(1, 0.89 / aspect))
    .applyQuaternion(ship.attitude)
  if (arm.length() > 99) throw RangeError('Entry viewport too narrow')
  const position = arm.clone().add(ship.position)
  const velocity = new Vector3()
    .copy(ship.angularVelocity)
    .applyQuaternion(ship.attitude)
    .cross(arm)
    .add(ship.velocity)

  const up = new Vector3().copy(ship.position).normalize()
  const back = arm.normalize()
  const right = new Vector3().crossVectors(up, back)
  if (right.lengthSq() < 1e-10) right.set(1, 0, 0).applyQuaternion(ship.attitude).cross(back)
  right.normalize()

  // Gimbal only. Aim toward the sunlit arc during the orbital leg.
  // Reference the sphere so local terrain noise cannot shake the lens.
  // Keep sky above the edge during the steep fall, then release the
  // extra pitch as the ship turns upright. Ease down to the pad shadows.
  const orbit = ease((s.altitude - 60000) / 180000)
  // Leave the lower left clear of the long guidance title on short screens.
  const wide = ease((aspect - 1.75) / 0.4)
  const pan = Math.min(0.22, aspect * 0.2) * orbit + 0.32 * wide * (1 - orbit)
  right.applyAxisAngle(up, pan)
  back.applyAxisAngle(up, pan)
  const fall = ease((back.dot(up) - 0.45) / 0.3) * ease((50000 - s.altitude) / 43000)
  const pitch = -0.09 + ease((s.altitude - 500) / 3700) * (0.26 - 0.07 * orbit + 0.135 * fall)
  back.applyAxisAngle(right, pitch)
  const basis = new Matrix4().makeBasis(right, up.crossVectors(back, right), back)
  return {
    tick: s.tick,
    time: s.time,
    position,
    velocity,
    quaternion: new Quaternion().setFromRotationMatrix(basis).toArray(),
    fov: 78,
    skiff: side,
  }
}
