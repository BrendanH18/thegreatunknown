import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import type {
  Borrowed,
  DockReading,
  MakePort,
  PortPose,
  Quaternion as Rotation,
  Ship,
  ShipLog,
  StarSystem,
  Vec3,
} from '../core/contracts'
import {
  collarOffset,
  dockReading,
  portIds,
  portNames,
  portPose,
  stagingRange,
} from '../core/ports'
import { arrive } from '../flight/arrival'
import { sandboxStart } from '../flight/journeyOrbit'

function write(out: Vec3, v: Readonly<Vec3>, scale = 1) {
  out.x = v.x * scale
  out.y = v.y * scale
  out.z = v.z * scale
}

function orient(out: Rotation, q: Readonly<Rotation>) {
  out.x = q.x
  out.y = q.y
  out.z = q.z
  out.w = q.w
}

export const makePort: MakePort = (system, id) => {
  const bodyId = portIds.find((key) => key === id)
  if (!bodyId || system.star.id !== 'sun') return null
  const body = system.bodies.find((world) => world.id === bodyId)
  if (!body) return null

  // Use the actual opening, including Jupiter's later epoch. Only the
  // orbital plane, radius and phase survive construction.
  const { ship, time: epoch } =
    bodyId === 'earth' ? arrive(body, false) : sandboxStart(system, 'sandbox', bodyId)
  const radial = new Vector3().copy(ship.position)
  // The starts specify radii to whole millimetres. Remove rotation roundoff
  // before deriving the period so it cannot accumulate across a long save.
  const radius = Math.round(radial.length() * 1000) / 1000
  const speed = Math.sqrt(body.mu / radius)
  const rate = speed / radius
  const period = (2 * Math.PI) / rate
  radial.normalize()
  const right = new Vector3().crossVectors(radial, ship.velocity).normalize()
  const prograde = new Vector3().crossVectors(right, radial)
  const up = new Vector3()
  const out = new Vector3()
  const basis = new Matrix4()
  const attitude = new Quaternion()
  return {
    bodyId,
    name: portNames[bodyId],
    world: body.name,
    radius,
    period,
    mu: body.mu,
    sample(time, pose) {
      if (!Number.isFinite(time)) throw new RangeError('Invalid station epoch')
      const phase = ((time - epoch) % period) * rate - stagingRange / radius
      up.copy(radial).multiplyScalar(Math.cos(phase)).addScaledVector(prograde, Math.sin(phase))
      out.crossVectors(right, up)
      attitude.setFromRotationMatrix(basis.makeBasis(right, up, out)).normalize()
      write(pose.position, up, radius)
      write(pose.velocity, out, speed)
      write(pose.right, right)
      write(pose.up, up)
      write(pose.out, out)
      write(pose.spin, right, rate)
      orient(pose.attitude, attitude)
    },
  }
}

// Synchronous scratch only. Never publish these vectors to a ship or pose.
const displacement = new Vector3()
const velocity = new Vector3()
const axis = new Vector3()
const degrees = 180 / Math.PI

// Allow for the last bits lost when subtracting inertial coordinates at
// Saturn's radius and orbital velocities of tens of kilometres per second.
const metreError = 1e-7
const speedError = 1e-11
const degreeError = 1e-12

export function dockFlightProblem(ship: Borrowed<Ship>, r: Readonly<DockReading>) {
  if (ship.landed || ship.hold === 'pilot') return 'Return to free flight'
  if (!(ship.integrity > 0 && ship.integrity <= 1)) return 'Hull lost'
  const q = ship.attitude
  if (
    !(ship.dryMass > 0 && ship.fuel >= 0 && ship.fuel <= 18_000 && ship.deltaV >= 0) ||
    !(ship.heat >= 0 && ship.heat <= 1) ||
    !Number.isFinite(ship.dryMass + ship.fuel + ship.deltaV) ||
    !(Math.abs(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w - 1) < 1e-6) ||
    !Number.isFinite(r.range + r.offset + r.gap + r.closing + r.drift + r.angle + r.spin)
  )
    return 'Invalid flight state'
  return ''
}

function captureWarning(r: DockReading) {
  if (r.gap < -0.3 - metreError) return 'Past the collar · back away'
  if (r.closing > 0.3 + speedError) return 'Brake to 0.30 m/s or less'
  if (r.closing < -0.08 - speedError) return 'Moving away · match speed'
  if (r.drift > 0.16 + speedError) return 'Reduce drift to 0.16 m/s'
  if (r.offset > 0.65 + metreError) return 'Centre within 0.65 m'
  if (!r.aligned) return 'Aim within 5° of the port axis'
  if (r.spin > 0.9 + degreeError) return 'Reduce spin to 0.9°/s'
  if (r.gap > 0.85 + metreError) return 'Close to 0.85 m or less'
  return ''
}

export function readDock(ship: Borrowed<Ship>, pose: Borrowed<PortPose>, out: DockReading): void {
  displacement.subVectors(ship.position, pose.position)
  out.range = displacement.length()
  // A distant ship can approach from any side. The docking axis only
  // describes the gap at the collar, not the change in distance.
  velocity.subVectors(ship.velocity, pose.velocity)
  out.rangeRate = out.range > 0 ? displacement.dot(velocity) / out.range : 0
  out.right = displacement.dot(pose.right)
  out.up = displacement.dot(pose.up)
  out.gap = displacement.dot(pose.out) - collarOffset
  out.offset = Math.hypot(out.right, out.up)

  // Subtract the motion of the rotating frame at the ship centre.
  axis.crossVectors(pose.spin, displacement)
  velocity.sub(axis)
  out.across = velocity.dot(pose.right)
  out.vertical = velocity.dot(pose.up)
  out.closing = -velocity.dot(pose.out)
  out.drift = Math.hypot(out.across, out.vertical)

  // Compare +Z to +Z, leaving roll unconstrained. The ship reports its
  // rate in its own axes, even when rolled or facing away from the port.
  axis.set(0, 0, 1).applyQuaternion(ship.attitude)
  out.angle =
    Math.atan2(Math.hypot(axis.dot(pose.right), axis.dot(pose.up)), axis.dot(pose.out)) * degrees
  axis.copy(ship.angularVelocity).applyQuaternion(ship.attitude)
  out.spin = axis.distanceTo(pose.spin) * degrees
  out.aligned = out.offset <= 0.65 + metreError && out.angle <= 5 + degreeError
  out.warning = dockFlightProblem(ship, out) || captureWarning(out)
  out.ready = out.warning === ''
}

/** Constrain the ship centre to the rotating seat. Flight owns the inputs. */
export function seatShip(ship: Ship, pose: Borrowed<PortPose>): void {
  displacement.copy(pose.out).multiplyScalar(collarOffset)
  velocity.crossVectors(pose.spin, displacement).add(pose.velocity)
  write(ship.position, displacement.add(pose.position))
  write(ship.velocity, velocity)
  orient(ship.attitude, pose.attitude)
  ship.angularVelocity.x = axis.copy(pose.spin).dot(pose.right)
  ship.angularVelocity.y = axis.dot(pose.up)
  ship.angularVelocity.z = axis.dot(pose.out)
  ship.hold = 'damp'
  ship.landed = false
}

/** Archive has checked the log shape. Verify the physical constraint at
 * the saved clock, which can be well after the recorded capture. */
export function verifyBerth(
  system: StarSystem,
  ship: Borrowed<Ship>,
  time: number,
  log: ShipLog,
): void {
  const { berth } = log
  if (berth === null) return
  const port = makePort(system, berth.bodyId)
  const call = log.calls.find((row) => row.bodyId === berth.bodyId)
  if (
    !port ||
    ship.frameId !== berth.bodyId ||
    ship.hold !== 'damp' ||
    !call ||
    !(
      call.count > 0 &&
      call.last === berth.time &&
      Number.isFinite(berth.time) &&
      berth.time <= time
    )
  )
    throw new RangeError('Invalid station berth')

  const pose = portPose()
  port.sample(time, pose)
  const r = dockReading()
  readDock(ship, pose, r)
  // Capture is roll-tolerant. A seated ship has already matched the port's
  // full orientation, allowing either sign for the same quaternion.
  const a = ship.attitude
  const b = pose.attitude
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1
  const rotationError = Math.hypot(
    a.x - sign * b.x,
    a.y - sign * b.y,
    a.z - sign * b.z,
    a.w - sign * b.w,
  )
  if (!(
    r.ready &&
    Math.hypot(r.gap, r.offset) < 1e-4 &&
    Math.hypot(r.closing, r.drift) < 1e-7 &&
    r.spin < 1e-8 &&
    rotationError < 1e-8
  ))
    throw new RangeError('Saved ship does not match the moving berth')
}
