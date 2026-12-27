import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import type { CameraPose, Flight, Surface } from '../core/contracts'
import { bodyRotation } from '../core/frames'
import { smooth as ease } from '../core/smooth'
import { walkAxes } from '../render/walkAxes'

const rad = Math.PI / 180
const shortArm = 1.5

/** Overwrite the ordinary camera's borrowed pose for this draw only. */
export function createWalkCamera(surface: Surface) {
  const spin = new Quaternion()
  const attitude = new Quaternion()
  const basis = new Matrix4()
  const up = new Vector3()
  const forward = new Vector3()
  const right = new Vector3()
  const eye = new Vector3()
  const probe = new Vector3()
  const back = new Vector3()
  const vertical = new Vector3()
  return (pose: CameraPose, flight: Flight, aspect: number, yaw: number, pitch: number) => {
    if (!flight.excursion) return pose
    const { walker, shipDistance, shipBearing } = flight.excursion
    const { body, frame } = flight.primary
    // Keep both feet above the bottom sheet, or between the navigation
    // panel and the thumb controls. Pull back for the return to the ship.
    const width = typeof window === 'undefined' ? aspect * 844 : window.innerWidth
    const portrait = width < 760 && aspect <= 1
    const facing = Math.cos((walker.heading - shipBearing) * rad - yaw)
    const approach = ease((52 - shipDistance) / 46) * ease((facing - 0.35) / 0.6)
    const close = ease((-facing - 0.22) / 0.65)
    // The swept vanes reach 8.6 m from the ship, beyond the boarding
    // circle. Look past the helmet until the eye is clear of the tips.
    const underWing = close * ease((14 - shipDistance) / 4.5)
    walkAxes(walker, up, forward, yaw - 11 * rad * underWing)
    right.crossVectors(forward, up)
    // See over the pack on the last steps toward a guided specimen.
    // Use range alone so passing over the site cannot flip the view.
    const { selected, distance: siteRange } = flight.excursion
    const inspect = selected < 0 ? 0 : ease((8 - siteRange) / 6)
    const fov = Math.min(84, Math.max(portrait ? 64 : 56, pose.fov))
    const span = portrait ? 3.9 : Math.min(4.25, Math.max(3.15, 2.95 / aspect))
    const range = (span + 0.45 * inspect) / Math.tan(fov * rad * 0.5)
    const arm = range + approach * ((portrait ? 9.8 : 8.6) - range)
    const elevation = (portrait ? 22 : 25) - 11 * approach + 39 * inspect
    const angle = Math.min(1.13, Math.max(0, elevation * rad - pitch))
    // Follow the pilot out from underneath before extending the boom.
    const reach = arm * Math.cos(angle)
    const room = Math.max(shortArm, shipDistance - 8.9)
    const distance = reach - Math.max(0, reach - room) * close
    const side = portrait
      ? Math.min(0.25, aspect * 0.54) * (1 - approach) * (1 - 0.25 * underWing)
      : Math.min(0.72, aspect * 0.54) * ease((width - 580) / 550) * (1 - 0.75 * underWing)
    const radius = body.radius + walker.altitude
    eye
      .copy(up)
      .multiplyScalar(radius)
      .addScaledVector(forward, -distance)
      .addScaledVector(right, -side)
    const floor = surface.height(body, probe.copy(eye).normalize()) - walker.altitude
    // Also clear the spherical proxy during a cold terrain load. Leave
    // enough margin for the ordinary 2 m photo safety check to do nothing.
    // Ease up over the pack as the wing clears. Basing the whole lift on
    // the extending arm would swing the view up in a single stride.
    const rise = arm * Math.sin(angle)
    const height = Math.max(
      2.15 + Math.max(0, floor),
      Math.min(shortArm, distance) * Math.tan(angle),
      rise - underWing * Math.max(0, rise - 2.15),
    )
    eye.addScaledVector(up, height)
    const wide = fov + approach * ((portrait ? 104 : 86) - fov)
    const field = Math.tan(wide * rad * 0.5)
    pose.fov = (2 * Math.atan(Math.max(field, (field * arm) / Math.hypot(distance, height)))) / rad
    const lookUp = ease(pitch / 0.95)
    const boots = portrait
      ? 0.53 + approach * 0.025 + lookUp * 0.014 + inspect * 0.02
      : 0.7 + approach * 0.055 + lookUp * 0.035 + inspect * 0.03
    const aim =
      Math.atan2(height, distance) - Math.atan((2 * boots - 1) * Math.tan(pose.fov * rad * 0.5))
    // Keep the upper edge just above the horizon below the low-running
    // navigation light. A deliberate look up still reveals the wing.
    const tilt = aim + underWing * (1 - lookUp) * Math.max(0, (pose.fov * 0.5 - 2.25) * rad - aim)
    back.copy(forward).multiplyScalar(-Math.cos(tilt)).addScaledVector(up, Math.sin(tilt))
    vertical.crossVectors(back, right)
    bodyRotation(body, flight.time, spin)
    eye.applyQuaternion(spin)
    attitude.setFromRotationMatrix(basis.makeBasis(right, vertical, back)).premultiply(spin)
    pose.frame = frame
    pose.keepDirection = false
    pose.position.x = eye.x
    pose.position.y = eye.y
    pose.position.z = eye.z
    pose.attitude.x = attitude.x
    pose.attitude.y = attitude.y
    pose.attitude.z = attitude.z
    pose.attitude.w = attitude.w
    return pose
  }
}
