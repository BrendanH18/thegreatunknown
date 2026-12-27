import { Box3, Quaternion, Triangle, Vector3 } from 'three/webgpu'
import type { Body, Ship, Surface } from '../core/contracts'
import { feet, footRadius, hullBoxes, landingPatch, nearPadGap } from './landingContact'
import { quietSupport } from './landingGear'

/** The account document has no live contact world. Project each stationary
 * foot onto the actual terrain mesh and test the hull in ship coordinates. */
export function verifyParkedSupport(body: Body, ship: Ship, surface: Surface, time: number) {
  const { pose, vertices, indices, field } = landingPatch(body, ship, surface, time)
  field.sample(pose.position, pose.velocity, pose.angularVelocity)
  if (!(-field.g.z > 0)) throw new RangeError('Unsupported landing')
  const origin = new Vector3().copy(pose.position)
  const q = new Quaternion().copy(pose.attitude)
  const tilt = (Math.acos(Math.min(1, 2 * (q.x * q.x + q.y * q.y) - 1)) * 180) / Math.PI
  const pads = feet.map(([x, y, z]) => ({
    centre: new Vector3(x, y, z).applyQuaternion(q).add(origin),
    distance: Infinity,
  }))
  const inverse = q.invert()
  const hull = hullBoxes.map(([a, b, c, x, y, z]) =>
    new Box3().setFromCenterAndSize(new Vector3(x, y, z), new Vector3(2 * a, 2 * b, 2 * c)),
  )
  const triangle = new Triangle()
  const point = new Vector3()
  for (let i = 0; i < indices.length; i += 3) {
    triangle.a.fromArray(vertices, 3 * indices[i]!)
    triangle.b.fromArray(vertices, 3 * indices[i + 1]!)
    triangle.c.fromArray(vertices, 3 * indices[i + 2]!)
    for (const pad of pads) {
      triangle.closestPointToPoint(pad.centre, point)
      const d = pad.centre.distanceTo(point)
      if (d < Math.abs(pad.distance)) pad.distance = point.z > pad.centre.z ? -d : d
    }
    triangle.a.sub(origin).applyQuaternion(inverse)
    triangle.b.sub(origin).applyQuaternion(inverse)
    triangle.c.sub(origin).applyQuaternion(inverse)
    for (const box of hull)
      if (box.intersectsTriangle(triangle)) throw new RangeError('Landing gear obstructed')
  }
  const gaps = pads.map(({ distance }) => distance - footRadius)
  const nearPads = gaps.filter((gap) => Math.abs(gap) < nearPadGap).length
  const reading = { hull: false, tilt, nearPads, padClearance: Math.min(...gaps) }
  if (!quietSupport({ pose, reading })) throw new RangeError('Unsupported landing')
}
