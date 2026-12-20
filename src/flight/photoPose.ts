import { Quaternion, Vector3 } from 'three/webgpu'
import type { CameraPose, Vec3 } from '../core/contracts'

// One rig per visit. The normal camera lends its vectors for a single draw.
// Always start from that camera, including after an aspect or frame change.
export function photoRig(fov: number) {
  const lens = { yaw: 0, pitch: 0, fov, exposureEV: 0, hideVehicle: false }
  const x = new Vector3(1, 0, 0)
  const y = new Vector3(0, 1, 0)
  const rotation = new Quaternion()
  const attitude = new Quaternion()
  const position = new Vector3()
  let pose: CameraPose | undefined

  function compose(base: CameraPose, pilot: Readonly<Vec3>) {
    pose ??= { frame: base.frame, position, attitude, fov }
    pose.frame = base.frame
    pose.fov = lens.fov
    pose.exposureEV = lens.exposureEV
    pose.hideVehicle = lens.hideVehicle
    pose.keepDirection = base.keepDirection ?? false
    position.copy(base.position)
    attitude.copy(base.attitude)
    if (lens.yaw === 0 && lens.pitch === 0 && lens.fov === base.fov) return pose

    // Express the chase arm in the original camera's axes. A cockpit eye
    // has zero arm, so it turns in place. Neither view steers the vehicle.
    position.sub(pilot).applyQuaternion(rotation.copy(attitude).invert())
    if (lens.fov !== base.fov && position.z > 0) {
      // Preserve the ship's screen anchor as the lens magnifies it. Without
      // this adjustment a narrow field crops the entire ship off the bottom.
      const half = Math.PI / 360
      const scale = Math.tan(lens.fov * half) / Math.tan(base.fov * half)
      const distance = position.length()
      position.x *= scale
      position.y *= scale
      position.setLength(distance)
    }
    attitude
      .multiply(rotation.setFromAxisAngle(y, lens.yaw))
      .multiply(rotation.setFromAxisAngle(x, lens.pitch))
      .normalize()
    position.applyQuaternion(attitude).add(pilot)
    return pose
  }
  return { lens, compose }
}
