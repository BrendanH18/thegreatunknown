import type { Body, Vec3 } from '../core/contracts'
import { facet, type Patch } from '../planet/ground/contact'
import { prepare } from './contactPatch'
import { dot } from './integration'

// The mesh is a graph in the anchor's tangent plane. Bound its radial
// derivative by r tan(theta), theta the angle from ray to facet normal.
// The ray tilts by at most asin(16 sqrt(2)/(anchor - 5)). This bound
// applies across facet boundaries by continuity, only within the patch.
export function handoverSurface(moon: Body, mesh: Patch) {
  if (mesh.kind !== moon.kind || mesh.seed !== 1106) throw RangeError('Different terrain')
  const patch = { ...mesh, ...prepare(mesh, moon.radius), kind: mesh.kind }
  const { vertices, indices, east, north, up } = patch
  const anchor = moon.radius + patch.height
  if (!(anchor > 1.7e6 && anchor < 1.8e6)) throw RangeError('Unknown lunar site')
  let grade = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[3 * indices[i]! + 2]!
    const b = vertices[3 * indices[i + 1]! + 2]!
    const c = vertices[3 * indices[i + 2]! + 2]!
    if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) > 5) throw RangeError('Terrain slab')
    grade = Math.max(grade, Math.hypot(b - a, c - a) / 0.25)
  }
  if (grade > 0.18) throw RangeError('Unbounded grade')
  const tilt = Math.asin(23 / (anchor - 5))
  const rise = (anchor + 6) * Math.tan(Math.atan(grade) + tilt) + 1
  const normal = { x: 0, y: 0, z: 0 }
  function height(body: Body, ray: Readonly<Vec3>) {
    if (body.id !== moon.id || body.radius !== moon.radius) throw RangeError('Unknown terrain')
    const z = dot(ray, up)
    const x = dot(ray, east) / z
    const y = dot(ray, north) / z
    // The entire iteration must fit, even for a ray on a cell seam.
    if (!(z > 0 && Math.max(Math.abs(x), Math.abs(y)) * (anchor + 5) < 16))
      throw RangeError('Outside lunar patch')
    let h = anchor
    // Lipschitz constant of this fixed point map < 0.18 * 23 / 1.7e6.
    for (let i = 0; i < 3; i++) h = anchor + facet(patch, x * h, y * h, normal)
    return Math.hypot(x * h, y * h, h) - moon.radius
  }
  return { height, grade, rise }
}
