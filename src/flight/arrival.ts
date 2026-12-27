import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { bodyRotation, relativeState } from '../core'
import type {
  Body,
  Borrowed,
  CameraPose,
  Ephemeris,
  Flight,
  Ship,
  Surface,
  View,
} from '../core/contracts'
import { flightReliefBound, hasFlightGround } from '../planet/flightGround'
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
const departure = turn(x, -2).multiply(turn(z, 5)).multiply(horizon.clone().invert())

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
  const lens = new Quaternion()
  const shift = new Vector3()
  const position = new Vector3()
  const delta = new Quaternion()
  const framed = new Quaternion()
  const direction = new Vector3()
  const up = new Vector3()
  const zero = new Vector3()
  const offset = translation()
  const basis = new Matrix4()
  // A fresh upright approach has no orbital heading. Use its shoulder
  // view as the inertial horizon reference for the subsequent climb.
  const home = tree.sources.find(({ body }) => body.id === initial.frameId)?.body
  if (
    home &&
    (home.id === 'earth' || hasFlightGround(home)) &&
    up.copy(initial.position).length() - home.radius < flightReliefBound(home) + 2400 &&
    direction.copy(z).applyQuaternion(reference).dot(up.normalize()) < -0.75
  ) {
    direction.set(0.47, 1, 0).applyQuaternion(reference).projectOnPlane(up)
    reference.setFromRotationMatrix(basis.lookAt(direction, zero, up)).multiply(departure)
  }
  // A Sandbox orbit can look back at its primary while the pilot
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
  const close = landingCamera()
  return (
    ship: Borrowed<Ship>,
    view: View,
    aspect: number,
    fov: number,
    yaw: number,
    pitch: number,
    framing?: { readonly revision: number; readonly id: string | null },
    landing = false,
    flight?: Flight,
    maxCentre = 1,
  ) => {
    if (!Number.isFinite(aspect + fov + yaw + pitch) || aspect <= 0)
      throw new RangeError('Invalid camera geometry')
    pose.frame = tree.frame(ship.frameId)
    pose.attitude = attitude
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
    // An explicit Frame takes precedence until the player changes view.
    // Its inertial bearing still permits panning and a safe eye position.
    pose.keepDirection = exterior && !!framing?.id && centered
    if (exterior) {
      if (flight && !pose.keepDirection)
        close(flight, attitude, shift, pose.fov, aspect, yaw, pitch)
      if (landing && !pose.keepDirection) {
        // Rotate only the lens around the eye. Keep the ship clear of
        // the console even after the terrain camera has eased out.
        const width = typeof window === 'undefined' ? aspect * 844 : window.innerWidth
        const bottom = aspect < 1 && width <= 760
        const side = bottom ? 0 : Math.min(0.18, 210 / width)
        const field = Math.tan((pose.fov * rad) / 2)
        // Maintain room for the wing tips on square tablets and leave
        // the lower 37% plus the thermal strip clear on phones.
        const range = Math.max(shift.length(), 23 / (field * (bottom ? 1 : aspect)))
        direction.set(-side * aspect * field, -(bottom ? 0.23 : 0.08) * field, 1).normalize()
        attitude.multiply(delta.setFromUnitVectors(direction, shift.normalize()))
        shift.copy(direction).multiplyScalar(range)
      }
      if (maxCentre < 1 && aspect < 1 && view === 'chase' && !landing && !framing?.id) {
        // Tilt the lens about the existing eye. Leave the underlying rig
        // alone so a subsequent Frame uses exactly the same screen up.
        const field = Math.tan((pose.fov * rad) / 2)
        const tilt = Math.atan((2 * maxCentre - 1) * field) - Math.atan2(shift.y, shift.z)
        const clearance = flight?.clearance ?? flight?.altitude ?? Infinity
        if (tilt < 0 && clearance > 2400)
          pose.attitude = lens
            .copy(attitude)
            .multiply(delta.setFromAxisAngle(x, tilt * fade(2400, 4800, clearance)))
      }
      position.add(shift.applyQuaternion(attitude))
    }
    return pose
  }
}

function fade(a: number, b: number, v: number) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Ordinary chase only. Transport a tangent with the turning ground, so a
 * pilot can see their own pitch, roll and drift, even at either pole. */
function landingCamera() {
  const radial = new Vector3()
  const fixed = new Vector3()
  const projectedAt = new Vector3()
  const azimuth = new Vector3()
  const back = new Vector3()
  const spin = new Quaternion()
  const inverse = new Quaternion()
  const local = new Quaternion()
  const turn = new Quaternion()
  const basis = new Matrix4()
  const anchor = new Vector3()
  const zero = new Vector3()
  let last: Body | undefined
  return (
    flight: Flight,
    attitude: Quaternion,
    arm: Vector3,
    fov: number,
    aspect: number,
    yaw: number,
    pitch: number,
  ) => {
    const {
      primary: { body },
      ship,
      altitude,
      time,
    } = flight
    if ((body.id !== 'earth' && !hasFlightGround(body)) || (flight.clearance ?? altitude) > 2400) {
      last = undefined
      return
    }
    bodyRotation(body, time, spin)
    inverse.copy(spin).invert()
    radial.copy(ship.position).normalize()
    fixed.copy(radial).applyQuaternion(inverse)
    const height = flight.clearance ?? altitude
    const weight = 1 - fade(110, 2400, height)
    if (!weight) return
    // Transport only when the ground normal changes. Reprojecting the
    // same tangent can alternate between two rounded orientations and
    // force a paused backdrop to redraw forever. Look input still applies.
    if (last !== body || !projectedAt.equals(fixed)) {
      if (last !== body) {
        // Start over a shoulder. Looking exactly down +Y hides both rear feet.
        last = body
        azimuth.set(0.47, 1, 0).applyQuaternion(ship.attitude).applyQuaternion(inverse)
      }
      projectedAt.copy(fixed)
      azimuth.projectOnPlane(fixed)
      if (azimuth.lengthSq() < 1e-8)
        azimuth.copy(Math.abs(fixed.x) < 0.8 ? x : y).projectOnPlane(fixed)
      azimuth.normalize()
    }
    back.copy(azimuth).applyQuaternion(spin).applyAxisAngle(radial, yaw)
    // Open up the foreground as the pads rise. Ease back to a low horizon
    // on contact. The look gesture can orbit but never swing below the feet.
    const gap = Math.max(0, height - 8)
    const high = fade(0, 45, gap)
    const inclination = Math.max(
      0,
      Math.min(1.4, (11 + 11 * high - 12 * fade(70, 460, gap)) * rad - pitch),
    )
    local
      .setFromRotationMatrix(basis.lookAt(back, zero, radial))
      .multiply(turn.setFromAxisAngle(x, -inclination))
    const field = Math.tan((fov * rad) / 2)
    const reach = Math.max(20, ((15.8 + high * 8) * Math.max(1, 0.92 / aspect)) / field)
    anchor.set(0, -(0.06 + high * 0.12) * field, 1).normalize()
    local.multiply(turn.setFromUnitVectors(anchor, z))
    arm.lerp(anchor.multiplyScalar(reach), weight)
    attitude.slerp(local, weight)
  }
}

export function createGroundCheck(ground: Surface) {
  const radial = new Vector3(),
    fixed = new Vector3(),
    arm = new Vector3(),
    correction = new Vector3()
  const inverse = new Quaternion(),
    turn = new Quaternion(),
    local = new Quaternion()
  // The final photo orbit can rotate the arm again. Correct the actual eye
  // on the same rotating height field, preserving the aim at the spacecraft.
  return (pose: CameraPose, flight: Flight) => {
    const {
      primary: { body },
      ship,
    } = flight
    if (
      (flight.clearance ?? flight.altitude) > 500 ||
      (body.id !== 'earth' && !hasFlightGround(body))
    )
      return
    bodyRotation(body, flight.time, inverse)
    inverse.invert()
    radial.copy(pose.position)
    let range = radial.length()
    if (!range) return
    radial.divideScalar(range)
    let lift =
      body.radius + ground.height(body, fixed.copy(radial).applyQuaternion(inverse)) + 2 - range
    if (lift <= 0) return
    arm.subVectors(pose.position, ship.position)
    correction.copy(arm).addScaledVector(radial, lift)
    if (correction.lengthSq() < 20 ** 2) {
      // A downward photo orbit can otherwise lift the lens into the
      // engine bells. Preserve a useful tangent and re-sample that site.
      correction.copy(arm).projectOnPlane(radial)
      if (correction.lengthSq() < 1e-6)
        correction.copy(y).applyQuaternion(pose.attitude).projectOnPlane(radial)
      correction.setLength(20).add(ship.position)
      range = correction.length()
      radial.copy(correction).normalize()
      lift = Math.max(
        0,
        body.radius + ground.height(body, fixed.copy(radial).applyQuaternion(inverse)) + 2 - range,
      )
      correction.addScaledVector(radial, lift).sub(ship.position)
    }
    if (!pose.keepDirection) {
      turn.setFromUnitVectors(arm.normalize(), correction.normalize())
      local.copy(pose.attitude).premultiply(turn)
      pose.attitude.x = local.x
      pose.attitude.y = local.y
      pose.attitude.z = local.z
      pose.attitude.w = local.w
    }
    radial.multiplyScalar(range + lift)
    pose.position.x = radial.x
    pose.position.y = radial.y
    pose.position.z = radial.z
  }
}
