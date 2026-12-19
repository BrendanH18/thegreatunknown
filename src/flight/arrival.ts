import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { bodyRotation, relativeState } from '../core'
import type { Body, Borrowed, CameraPose, Ephemeris, Ship, View } from '../core/contracts'
import { createShip } from '../ship'
import { translation } from './telemetry'

const rad = Math.PI / 180
const x = new Vector3(1, 0, 0)
const y = new Vector3(0, 1, 0)
const z = new Vector3(0, 0, 1)

function turn(axis: Vector3, degrees: number) {
  return new Quaternion().setFromAxisAngle(axis, degrees * rad)
}

// Relative framing of the vehicle. Camera changes must never steer the ship.
const landscape = turn(x, -15).multiply(turn(z, 14))
const portrait = turn(y, -17).multiply(turn(x, -16)).multiply(turn(z, 14))
const mount = landscape.clone().multiply(turn(y, -14)).multiply(turn(x, 16)).multiply(turn(z, -13))
const fromShip = mount.clone().invert()
const horizon = new Quaternion().multiplyQuaternions(fromShip, landscape)
const narrow = new Quaternion().multiplyQuaternions(fromShip, portrait)

export const arrivalTime = 21_074_220

/** Angles are in degrees. Heading is inertial at launch, without surface velocity. */
export function circularStart(
  body: Body,
  epoch: number,
  height: number,
  latitude: number,
  longitude: number,
  heading: number,
): Ship {
  const distance = body.radius + height
  if (
    !(height > 0 && distance > 0 && body.mu > 0) ||
    !Number.isFinite(distance + body.mu + epoch + latitude + longitude + heading) ||
    Math.abs(latitude) > 90
  )
    throw new RangeError('Invalid orbital insertion')
  const rotation = new Quaternion()
  bodyRotation(body, epoch, rotation)
  const lat = latitude * rad
  const lon = longitude * rad
  const up = new Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
  ).applyQuaternion(rotation)
  const east = new Vector3(-Math.sin(lon), Math.cos(lon), 0).applyQuaternion(rotation)
  const tangent = up
    .clone()
    .cross(east)
    .multiplyScalar(Math.cos(heading * rad))
    .addScaledVector(east, Math.sin(heading * rad))
    .normalize()
  const attitude = new Quaternion()
    .setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), tangent, up))
    .multiply(mount)
    .normalize()
  const ship = createShip(body.id, {
    position: up.multiplyScalar(distance),
    velocity: tangent.multiplyScalar(Math.sqrt(body.mu / distance)),
  })
  const q = ship.attitude
  q.x = attitude.x
  q.y = attitude.y
  q.z = attitude.z
  q.w = attitude.w
  return ship
}

export function arrive(earth: Body, device: boolean) {
  const time = device ? 0 : arrivalTime
  const ship = circularStart(earth, time, 400_000, device ? 10 : 35, device ? -30 : -79, 47)
  return { ship, time }
}

/** Stable output is borrowed for one draw. Positive yaw turns left about local +Y. */
export function createCamera(tree: Ephemeris, initial: Borrowed<Ship>, openingBody?: Body) {
  const reference = new Quaternion().copy(initial.attitude)
  const attitude = new Quaternion()
  const shift = new Vector3()
  const position = new Vector3()
  const delta = new Quaternion()
  const framed = new Quaternion()
  const direction = new Vector3()
  const up = new Vector3()
  const zero = new Vector3()
  const offset = translation()
  const basis = new Matrix4()
  // A new Sandbox orbit can look back at its primary while the pilot
  // faces along the orbit. Fix the reference in inertial space just like
  // the ordinary chase view. Never follow a moving target or steer.
  const opening =
    openingBody &&
    new Quaternion()
      .setFromRotationMatrix(
        basis.lookAt(position.copy(initial.position), zero, up.copy(openingBody.pole)),
      )
      .multiply(turn(z, openingBody.rings ? 13 : -9))
  let revision = -1
  let centered = false
  const pose: CameraPose = { frame: tree.frame(initial.frameId), position, attitude, fov: 51 }
  return (
    ship: Borrowed<Ship>,
    view: View,
    aspect: number,
    fov: number,
    yaw: number,
    pitch: number,
    framing?: { readonly revision: number; readonly id: string | null },
  ) => {
    if (!Number.isFinite(aspect + fov + yaw + pitch) || aspect <= 0)
      throw new RangeError('Invalid camera geometry')
    pose.frame = tree.frame(ship.frameId)
    pose.fov = Math.min(120, Math.max(30, fov))
    position.copy(ship.position)

    const exterior = view !== 'cockpit'
    // Preserve screen up when possible, including a frame request from the cockpit.
    if (exterior && framing?.id && revision !== framing.revision)
      up.copy(y).applyQuaternion(attitude)
    attitude.copy(exterior ? reference : ship.attitude)
    // Blend over tablet widths so rotating a tablet doesn't snap the rig.
    const blend = Math.min(1, Math.max(0, (1.1 - aspect) / 0.57))
    if (exterior) {
      if (opening) {
        // Allow the whole disc to sit to one side of the ship on desktop.
        // Narrow views need all the horizontal room for the subject.
        const size = Math.tan(pose.fov * rad * 0.5)
        const side = size * Math.min(0.46, Math.max(0, aspect - 1.03) * 0.88)
        attitude
          .copy(opening)
          .multiply(delta.setFromAxisAngle(y, Math.atan(side)))
          .multiply(delta.setFromAxisAngle(x, -Math.atan(size * (0.12 + 0.04 * blend))))
      } else attitude.multiply(delta.slerpQuaternions(horizon, narrow, blend))
      const zoom = Math.tan(25.5 * rad) / Math.tan((pose.fov * rad) / 2)
      // Keep the tips and exhaust clear of the panels. In portrait the
      // longer arm still needs to reveal the hull and working nozzles.
      const reach = ((80 - 38 * blend) / aspect) * zoom
      const distance = Math.min(320, Math.max(32, reach))
      shift.set(0, (distance * (0.19 - 0.07 * blend)) / zoom, distance)
      if (framing?.id) {
        if (revision !== framing.revision) {
          revision = framing.revision
          relativeState(tree.frame(framing.id), pose.frame, offset)
          direction.copy(offset.position).sub(position)
          const range = direction.length()
          centered = Number.isFinite(range) && range > shift.y
          if (centered) {
            direction.divideScalar(range)
            if (Math.abs(direction.dot(up)) > 1 - 1e-10)
              up.copy(Math.abs(direction.y) < 0.9 ? y : x)
            // Rotate down just enough to compensate for the above-ship camera.
            framed
              .setFromRotationMatrix(basis.lookAt(zero, direction, up))
              .multiply(delta.setFromAxisAngle(x, -Math.asin(shift.y / range)))
              .normalize()
          }
        }
        if (centered) attitude.copy(framed)
      }
    }
    attitude.multiply(delta.setFromAxisAngle(y, yaw)).multiply(delta.setFromAxisAngle(x, pitch))
    if (exterior) position.add(shift.applyQuaternion(attitude))
    return pose
  }
}
