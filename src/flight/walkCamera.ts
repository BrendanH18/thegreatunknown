import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import type { CameraPose, Flight, Surface } from '../core/contracts'
import { bodyRotation } from '../core/frames'
import { walkAxes } from '../render/walkAxes'

const rad = Math.PI / 180

function ease(t: number) {
  const a = Math.max(0, Math.min(1, t))
  return a * a * (3 - 2 * a)
}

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
    walkAxes(walker, up, forward, yaw)
    right.crossVectors(forward, up)

    // Keep both feet above the bottom sheet, or between the navigation
    // panel and the thumb controls. Pull back for the return to the ship.
    const width = typeof window === 'undefined' ? aspect * 844 : window.innerWidth
    const portrait = width < 760 && aspect <= 1
    const facing = Math.cos((walker.heading - shipBearing) * rad - yaw)
    const approach = ease((52 - shipDistance) / 46) * ease((facing - 0.35) / 0.6)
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
    // As the pilot walks out from under the wings, retract the boom
    // before it crosses the splayed legs. Release it smoothly on turning.
    const reach = arm * Math.cos(angle)
    const room = Math.max(1.35, shipDistance - 3.9)
    const close = ease((-facing - 0.22) / 0.65)
    const distance = reach - Math.max(0, reach - room) * close
    const side = portrait
      ? Math.min(0.25, aspect * 0.54) * (1 - approach) * ease((distance - 1.35) / 1.5)
      : Math.min(0.72, aspect * 0.54) * ease((width - 580) / 550)
    const radius = body.radius + walker.altitude
    eye
      .copy(up)
      .multiplyScalar(radius)
      .addScaledVector(forward, -distance)
      .addScaledVector(right, -side)
    const floor = surface.height(body, probe.copy(eye).normalize()) - walker.altitude
    // Also clear the spherical proxy during a cold terrain load. Leave
    // enough margin for the ordinary 2 m photo safety check to do nothing.
    const height = Math.max(2.15 + Math.max(0, floor), distance * Math.tan(angle))
    eye.addScaledVector(up, height)
    const wide = fov + approach * ((portrait ? 104 : 86) - fov)
    const field = Math.tan(wide * rad * 0.5)
    pose.fov = (2 * Math.atan(Math.max(field, (field * arm) / Math.hypot(distance, height)))) / rad
    const lookUp = ease(pitch / 0.95)
    const boots = portrait
      ? 0.53 + approach * 0.025 + lookUp * 0.014 + inspect * 0.02
      : 0.7 + approach * 0.055 + lookUp * 0.035 + inspect * 0.03
    const tilt =
      Math.atan2(height, distance) - Math.atan((2 * boots - 1) * Math.tan(pose.fov * rad * 0.5))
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
