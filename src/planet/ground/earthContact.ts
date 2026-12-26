import type { Vec3 } from '../../core/contracts'
import { axes, exclusion, facets, type Patch } from './contact'
import { type earthGround, earthRadius as radius } from './earth'
import { contactHeight } from './relief'

// Off-thread only. Match C805's frame, topology and residual tests so the
// existing facet and pad queries work without changing their public inputs.
export function earthPatch(
  ground: ReturnType<typeof earthGround>,
  direction: Readonly<Vec3>,
): Patch {
  const { up, east, north } = axes(direction)
  const height = ground.height(up),
    anchor = radius + height
  let mx = 0,
    my = 0,
    mz = 0,
    bed = 0

  function sample(e: number, n: number, h: number) {
    const r = anchor + h
    const d = Math.sqrt(e * e + n * n + r * r)
    mx = (r * up.x + e * east.x + n * north.x) / d
    my = (r * up.y + e * east.y + n * north.y) / d
    mz = (r * up.z + e * east.z + n * north.z) / d
    bed = ground.bed(mx, my, mz)
    const surface = radius + contactHeight('ocean', bed)
    return Math.sqrt(surface * surface - e * e - n * n) - anchor
  }
  // Require a fully dry source neighbourhood at the centroid too.
  const grid = facets(sample, () => (bed > 6 && ground.dry(mx, my, mz) ? 0 : exclusion.coast))
  grid.build(grid.stats.total)
  return {
    kind: 'ocean',
    radius,
    seed: ground.seed,
    up,
    east,
    north,
    height,
    vertices: grid.vertices,
    indices: grid.indices,
    excluded: grid.excluded,
    peakError: grid.stats.peakError,
    peakGrade: grid.stats.peakGrade,
  }
}
