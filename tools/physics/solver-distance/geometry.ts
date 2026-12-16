import { Quaternion, Triangle, Vector3 } from 'three'
import { facet, type Patch } from '../../../src/planet/ground/contact'
import type { LocalPose } from '../../../src/core/localPose'
import { check } from '../../flight/earth-support/rig'

// Inspect the committed pose without using the solver's projections.
// The plane under the centre need not contain the closest mesh point.
export function padDistances(p: Patch) {
  const q = new Quaternion(),
    c = new Vector3(),
    n = new Vector3(),
    tri = new Triangle(),
    point = new Vector3()
  return (l: LocalPose) => {
    q.copy(l.attitude).normalize()
    const mesh = [],
      plane = []
    for (const x of [-3, 3])
      for (const y of [-3, 3]) {
        c.set(x, y, 7.75).applyQuaternion(q).add(l.position)
        const i = Math.floor(4 * c.x) + 64,
          j = Math.floor(4 * c.y) + 64
        check(i > 0 && i < 127 && j > 0 && j < 127, 'Outside pad audit')
        const z = c.z - facet(p, c.x, c.y, n)
        check(z > 0 && z * p.peakGrade < 0.24, 'Pad audit needs wider search')
        plane.push(z * n.z - 0.25)
        // On a continuous patch a closest interior point is at most
        // z * maxGrade away horizontally, including at a shared edge.
        let squared = Infinity
        for (let b = j - 1; b <= j + 1; b++)
          for (let a = i - 1; a <= i + 1; a++) {
            for (const k of [6 * (128 * b + a), 6 * (128 * b + a) + 3]) {
              tri.a.fromArray(p.vertices, 3 * p.indices[k]!)
              tri.b.fromArray(p.vertices, 3 * p.indices[k + 1]!)
              tri.c.fromArray(p.vertices, 3 * p.indices[k + 2]!)
              tri.closestPointToPoint(c, point)
              squared = Math.min(squared, point.distanceToSquared(c))
            }
          }
        mesh.push(Math.sqrt(squared) - 0.25)
      }
    return { mesh, plane }
  }
}
