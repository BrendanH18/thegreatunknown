import { Vector3, type Quaternion } from 'three'
import { facet, padExclusions, type Patch } from '../../../src/planet/ground/contact'
import { earthRadius, maskHash, maskBytes, earthGround } from '../../../src/planet/ground/earth'
import { check, v, type Ground } from './frame'

export async function terrain(input: Uint8Array) {
  check(input.length === maskBytes, 'Mask size')
  const bits = new Uint8Array(input)
  const digest = await crypto.subtle.digest('SHA-256', bits)
  check(
    Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') ===
      maskHash,
    'Changed mask',
  )
  return earthGround(bits, 596)
}
export function inspect(g: Ground, p: Patch) {
  check(
    g.seed === 596 &&
      p.seed === 596 &&
      p.radius === earthRadius &&
      p.kind === 'ocean' &&
      p.height === g.height(p.up),
    'Terrain identity',
  )
  // Reproject the actual Float32 mesh radially, including perimeter edges.
  const up = v(p.up),
    point = new Vector3(),
    east = v(p.east),
    north = v(p.north)
  let vertex = 0,
    edge = 0,
    centre = 0,
    grade = 0,
    samples = 0,
    excluded = 0,
    wet = 0,
    minBed = Infinity
  function error(x: number, y: number, z: number) {
    point
      .copy(up)
      .multiplyScalar(p.radius + p.height + z)
      .addScaledVector(east, x)
      .addScaledVector(north, y)
    const r = point.length()
    point.divideScalar(r)
    minBed = Math.min(minBed, g.bed(point.x, point.y, point.z))
    if (!g.dry(point.x, point.y, point.z)) wet++
    samples++
    return Math.abs(r - p.radius - g.height(point))
  }
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  for (let j = 0; j < p.vertices.length; j += 3) {
    a.fromArray(p.vertices, j)
    vertex = Math.max(vertex, error(a.x, a.y, a.z))
  }
  const mid = (u: Vector3, w: Vector3) => error((u.x + w.x) / 2, (u.y + w.y) / 2, (u.z + w.z) / 2)
  for (let j = 0; j < p.indices.length; j += 3) {
    a.fromArray(p.vertices, p.indices[j]! * 3)
    b.fromArray(p.vertices, p.indices[j + 1]! * 3)
    c.fromArray(p.vertices, p.indices[j + 2]! * 3)
    edge = Math.max(edge, mid(a, b), mid(a, c), mid(b, c))
    centre = Math.max(
      centre,
      error((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3),
    )
    const normal = b.sub(a).cross(c.sub(a))
    check(normal.z > 0, 'Reversed facet')
    grade = Math.max(grade, Math.hypot(normal.x, normal.y) / normal.z)
    if (p.excluded[j / 3]) excluded++
  }
  const errorM = Math.max(vertex, edge, centre)
  check(Number.isFinite(grade + errorM + minBed), 'Invalid geometry')
  const reasons = []
  if (grade > 0.18) reasons.push('unsafe grade')
  if (wet || minBed <= 6) reasons.push('water or coast')
  if (errorM > 0.001 || vertex > 1e-6) reasons.push('sample residual')
  if (excluded) reasons.push('excluded facets')
  const normal = new Vector3()
  facet(p, 0, 0, normal)
  return {
    height: p.height,
    surfaceRadius: p.radius + p.height,
    up,
    normal,
    grade,
    gradeMargin: 0.18 - grade,
    vertex,
    edge,
    centre,
    errorM,
    errorMargin: 0.001 - errorM,
    minBed,
    wet,
    samples,
    excluded,
    reasons,
  }
}

// Shadow of the existing four 250 mm balls at the accepted attitude.
// A vertical gap to a facet is neither a collision query nor a load.
export function footprint(p: Patch, position: Vector3, attitude: Quaternion, down: Vector3) {
  const pads = [
    [-3, -3],
    [3, -3],
    [3, 3],
    [-3, 3],
  ].map(([x, y]) => {
    const arm = new Vector3(x!, y!, 7.75).applyQuaternion(attitude)
    const centre = arm.clone().add(position)
    const margin = 16 - 0.25 - Math.max(Math.abs(centre.x), Math.abs(centre.y))
    check(margin > 0, 'Outside footprint')
    const flags = padExclusions(p, centre.x, centre.y)
    const normal = new Vector3()
    const height = facet(p, centre.x, centre.y, normal)
    const gap = centre.z - height - 0.25 / normal.z
    return { centre, arm, margin, flags, height, normal, gap }
  })
  // Intersect the effective gravity line with the plane of the pad centres.
  const axis = new Vector3(0, 0, 1).applyQuaternion(attitude)
  check(axis.dot(down) > 0 && axis.z < 0, 'Inverted footprint')
  const line = down.clone().multiplyScalar(7.75 / axis.dot(down))
  const radius = Math.min(
    ...pads.map(({ arm }, i) => {
      const tangent = pads[(i + 1) % 4]!.arm.clone().sub(arm).normalize()
      return tangent.cross(line.clone().sub(arm)).dot(axis)
    }),
  )
  const gaps = pads.map((a) => a.gap)
  const heights = pads.map((a) => a.height)
  const span = Math.max(...gaps) - Math.min(...gaps)
  const margin = Math.min(...pads.map((a) => a.margin))
  const flags = pads.reduce((acc, pad) => acc | pad.flags, 0)
  check(Number.isFinite(radius + span + margin), 'Invalid pad geometry')
  return {
    pads,
    flags,
    margin,
    radius,
    span,
    lowest: Math.min(...gaps),
    relief: Math.max(...heights) - Math.min(...heights),
    outerRadius: Math.max(...pads.map((a) => Math.hypot(a.centre.x, a.centre.y))) + 0.25,
  }
}
