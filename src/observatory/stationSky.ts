import type { Star, Vec3, Voyage } from '../core/contracts'
import { verifyCatalogue } from '../universe/catalogue'
import { targets } from './contracts'

// One immutable optical input per flight. Never retain a Voyage, worker,
// texture, index, proof or sampled star's authority to form a system.
export interface StationSky {
  field?: { eye: Readonly<Vec3>; stars: readonly Star[] }
}

function same(a: Readonly<Vec3>, b: Readonly<Vec3>) {
  return a.x === b.x && a.y === b.y && a.z === b.z
}

export async function stationSky(
  cache: StationSky,
  voyage: Voyage,
  eye: Readonly<Vec3>,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const { id, seed } = targets[0]
  const authority = voyage.authority
  if (authority.mode !== 'sandbox' || authority.seed !== seed || authority.generatorVersion !== 1)
    throw RangeError('Expected the v1 Sandbox station')
  const position = { x: eye.x, y: eye.y, z: eye.z }
  let field = cache.field
  if (field && same(field.eye, position)) {
    // The exact field already has its projected stars. Recheck the HYG
    // bytes without decompressing, indexing and projecting 4,049 rows again.
    await verifyCatalogue(signal)
  } else {
    field = { eye: position, stars: await voyage.sample(position, id, signal) }
  }
  signal.throwIfAborted()
  const { stars } = field
  // Only the telescope's optical sample can reuse the rows. All lookups,
  // including the independent route verification, use the fresh Voyage.
  const telescope: Voyage = {
    ...voyage,
    async sample(observer, primary, caller) {
      signal.throwIfAborted()
      caller?.throwIfAborted()
      if (primary !== id || !same(position, observer))
        return voyage.sample(observer, primary, caller)
      return stars
    },
  }
  return {
    telescope,
    publish() {
      signal.throwIfAborted()
      if (stars.length <= 16384) cache.field = field
    },
  }
}
