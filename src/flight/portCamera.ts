import { MathUtils, Quaternion, Vector3 } from 'three/webgpu'
import type { CameraPose, Flight, Subsystem } from '../core/contracts'
import { collarOffset, stagingRange } from '../core/ports'

const rad = Math.PI / 180
const seat = new Vector3(0, 0, collarOffset)

/** Fit a rotating skiff and the port in the unobstructed part of the chase
 * view. Both centres and the port frame come from the same presentation. */
export function createPortCamera(): Subsystem & {
  read(flight: Flight, aspect: number): CameraPose
} {
  const position = new Vector3()
  const attitude = new Quaternion()
  const axis = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const back = new Vector3()
  const delta = new Vector3()
  const turn = new Quaternion()
  let pose: CameraPose | undefined
  let distance = 0

  // For a frustum edge with slope s, bound dot(point, across + s * back)
  // over both hulls. A sphere encloses even the tips of the swept arrays
  // during alignment. The station is a cylinder along the port axis.
  function extent(across: Vector3, side: number, s: number, radius: number, length: number) {
    axis.copy(across).multiplyScalar(side).addScaledVector(back, s)
    const ship = axis.dot(delta) + 12.3 * axis.length()
    const station = radius * Math.hypot(axis.x, axis.y) + length * Math.max(0, -axis.z)
    return Math.max(ship, station)
  }

  function read(flight: Flight, aspect: number) {
    const station = flight.station
    if (!station) throw new RangeError('Missing station')
    if (!(aspect > 0 && Number.isFinite(aspect))) throw new RangeError('Invalid camera aspect')
    const port = station.pose
    delta
      .subVectors(flight.ship.position, port.position)
      .applyQuaternion(turn.copy(port.attitude).invert())

    // Hold the rig still through the entire capture envelope (0.65 m
    // lateral and 0.85 m axial). The 12.3 m bound includes the 10.6 m
    // swept wing radius and up to 1.7 m of travel from the eased centre.
    const lock = 1 - MathUtils.smoothstep(delta.distanceTo(seat), 1.1, 4)
    delta.lerp(seat, lock)

    const portrait = aspect <= 1
    const width = typeof window === 'undefined' ? 844 * aspect : window.innerWidth
    const top = Math.min(0.4, (70 * aspect) / width)
    const panel = portrait ? 0 : Math.min(0.4, 340 / width)
    const sheet = portrait ? 0.4 : 0
    const range = delta.length()
    const far = MathUtils.smoothstep(range, stagingRange, 600)
    const fov = portrait ? 54 - 14 * far : 34 - 10 * far
    const field = Math.tan((fov * rad) / 2)

    // Ease around to the flank as the nose reaches the seal. Keep the
    // bearing through capture, refits and release, independent of ship roll.
    const gap = Math.max(0, delta.z - collarOffset)
    const near = 1 - MathUtils.smoothstep(gap, 0, 80)
    const behind = MathUtils.smoothstep(-delta.z, 0, 45)
    const flank = 1 / (1 + (gap * gap) / (24 * (gap + 5)))
    const bearing = (portrait ? 4 : 9) + 46 * flank + 45 * behind
    const elevation = portrait ? 14 + 12 * near - 6 * far : 10 + 13 * near - 3 * far
    const yaw = bearing * rad - Math.atan(field * aspect * panel)
    const pitch = elevation * rad - Math.atan(field * (top - sheet))
    attitude
      .setFromAxisAngle(axis.set(0, 1, 0), yaw)
      .multiply(turn.setFromAxisAngle(axis.set(1, 0, 0), -pitch))
    right.set(1, 0, 0).applyQuaternion(attitude)
    up.set(0, 1, 0).applyQuaternion(attitude)
    back.set(0, 0, 1).applyQuaternion(attitude)

    // Include the entire station at the waiting point. As we close, keep
    // the lit approach bars in frame and let the distant trusses run out.
    const wide = Math.max(behind, MathUtils.smoothstep(range, 30, stagingRange))
    const radius = MathUtils.lerp(13, 55, wide)
    const length = MathUtils.lerp(4, 42, wide)
    // Leave a 4% gutter inside each visible edge.
    const left = field * aspect * 0.92
    const rightEdge = field * aspect * (0.92 - 2 * panel)
    const upper = field * (0.92 - 2 * top)
    const lower = field * (0.92 - 2 * sheet)
    const xMax = extent(right, 1, rightEdge, radius, length)
    const xMin = -extent(right, -1, left, radius, length)
    const yMax = extent(up, 1, upper, radius, length)
    const yMin = -extent(up, -1, lower, radius, length)
    // At depth d the eye's feasible interval is [max - sMax*d, min + sMin*d].
    // Take the closest depth with room on both axes, then centre any slack.
    // With the long lens, stand back so a turning wing can't cover the port.
    const depth = Math.max(
      (xMax - xMin) / (left + rightEdge),
      (yMax - yMin) / (upper + lower),
      back.dot(delta) + 110 * far,
    )
    position
      .copy(back)
      .multiplyScalar(depth)
      .addScaledVector(right, (xMin + xMax + depth * (left - rightEdge)) / 2)
      .addScaledVector(up, (yMin + yMax + depth * (lower - upper)) / 2)
    position.applyQuaternion(port.attitude).add(port.position)
    distance = position.distanceTo(flight.ship.position)
    attitude.premultiply(turn.copy(port.attitude))
    pose ??= { frame: flight.primary.frame, position, attitude, fov }
    pose.frame = flight.primary.frame
    pose.fov = fov
    return pose
  }

  return {
    read,
    stats: () => ({ distance, fov: pose?.fov ?? 0 }),
    dispose() {
      pose = undefined
      distance = 0
    },
  }
}
