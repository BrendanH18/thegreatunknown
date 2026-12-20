import {
  Data3DTexture,
  Group,
  LinearFilter,
  type Mesh,
  type Node,
  RepeatWrapping,
} from 'three/webgpu'
import { createRandom } from '../core/random'

// One small body-fixed volume per resolved world. All materials, including
// the approach drawn on the terrain mesh, borrow this same allocation.
export const latticeSide = 16
export function orbitalDetail(id: string) {
  const stream = createRandom(1).fork('orbital/' + id)
  const cells = new Uint8Array(4 * latticeSide ** 3)
  for (let i = 0; i < cells.length; i += 4) {
    const word = stream.uint32()
    cells[i] = word
    cells[i + 1] = word >>> 8
    cells[i + 2] = word >>> 16
    cells[i + 3] = word >>> 24
  }
  const map = new Data3DTexture(cells, latticeSide, latticeSide, latticeSide)
  map.name = 'Orbital detail'
  map.magFilter = map.minFilter = LinearFilter
  map.wrapR = map.wrapS = map.wrapT = RepeatWrapping
  map.needsUpdate = true
  return map
}

type V = Node<'vec3'>

// Terrain takes the place of the opaque sphere alone. Keep the same
// atmosphere and ring plane in flight through the whole descent.
export class OrbitalSurface extends Group {
  constructor(
    readonly sphere: Mesh,
    readonly shade: (normal: V) => V,
    readonly aerial: ((ground: V, up: V, point: V) => V) | undefined,
  ) {
    super()
    this.add(sphere)
  }
}
