import { Vector3, type MeshStandardNodeMaterial } from 'three/webgpu'
import { dressPanels } from './craftPanels'
import { finish, Panels, type Point } from './skiff'

/** One opaque batch in the skiff's local frame. The pressure hull owns the
 * finish atlas and the light rig. Only the geometry belongs to this assembly. */
export function landingFeet(material: MeshStandardNodeMaterial) {
  const panels = new Panels()
  const pearl = finish(0xf2e9d6, 0.18, 0.42)
  const joint = finish(0x5b6a7a, 0.54, 0.43)
  const alloy = finish(0xdbdee3, 0.74, 0.27)
  const enamel = finish(0xfa7026, 0.25, 0.37)
  const rubber = finish(0x202833, 0.08, 0.87)
  const lamp = finish(0xffc57e, 0, 0.4, 2)
  const sides = 10
  const axis = new Vector3(),
    right = new Vector3(),
    up = new Vector3()
  // A turned profile about an arbitrary axle. Cross-sections run from
  // the vehicle towards the ground. Keep the lip and tread planes sharp.
  function turn(a: Vector3, b: Vector3, profile: [number, number, ReturnType<typeof finish>][]) {
    axis.subVectors(b, a).normalize()
    right.set(1, 0, 0).projectOnPlane(axis).normalize()
    up.crossVectors(axis, right)
    let rim: Point[] | undefined
    for (const [t, r, paint] of profile) {
      const p = a.clone().lerp(b, t)
      const ring: Point[] = []
      for (let k = 0; k < sides; k++) {
        const theta = (2 * Math.PI * k) / sides
        ring.push(
          p
            .clone()
            .addScaledVector(right, r * Math.cos(theta))
            .addScaledVector(up, r * Math.sin(theta))
            .toArray(),
        )
      }
      if (rim) panels.round(paint, rim, ring)
      rim = ring
    }
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const hip = new Vector3(1.05 * x, 0.24 + 0.86 * y, 3.6)
      const foot = new Vector3(3 * x, 3 * y, 7.75)
      turn(hip, foot, [
        [0, 0.22, joint],
        [0.16, 0.22, joint],
        [0.17, 0.16, alloy],
        [0.48, 0.16, pearl],
        [0.55, 0.16, enamel],
        [0.6, 0.19, joint],
        [0.67, 0.19, joint],
        [0.68, 0.11, rubber],
        [0.91, 0.11, alloy],
        [0.92, 0.17, enamel],
        [1, 0.17, joint],
      ])
      turn(new Vector3(3.77 * x, -0.62 + 0.8 * y, 3.04), hip.clone().lerp(foot, 0.63), [
        [0, 0.11, joint],
        [0.35, 0.11, pearl],
        [0.37, 0.075, joint],
        [1, 0.075, alloy],
      ])
      // The ball joint is at the centre of the contact sphere. A shallow
      // flared shoe runs out to the tangent plane at exactly +8 metres.
      turn(foot, new Vector3(3 * x, 3 * y, 8), [
        [-0.28, 0.15, joint],
        [-0.14, 0.22, alloy],
        [0.06, 0.22, lamp],
        [0.37, 0.5, joint],
        [0.48, 0.55, alloy],
        [0.73, 0.55, enamel],
        [1, 0.48, rubber],
        [1, 0, rubber],
      ])
    }
  const feet = panels.mesh(material)
  dressPanels(feet.geometry)
  feet.castShadow = true
  feet.name = 'Landing gear'
  return feet
}
