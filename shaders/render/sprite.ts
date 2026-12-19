import type { DataTexture, Node } from 'three/webgpu'
import { ivec2, textureLoad, uint, vec2, vertexIndex } from 'three/tsl'

// One stream of triangles avoids a separate instance for every tiny
// sprite. The six corners follow PlaneGeometry's two triangles in order.
export function sprite(side: number, selection?: DataTexture) {
  const width = uint(side)
  const address = (i: Node<'uint'>) => ivec2(i.mod(width).toInt(), i.div(width).toInt())
  const slot = vertexIndex.div(uint(6))
  const index = selection ? textureLoad(selection, address(slot)).r.toUint() : slot
  const k = vertexIndex.mod(uint(6))
  const x = k
    .equal(uint(2))
    .or(k.greaterThanEqual(uint(4)))
    .select(1, -1)
  const y = k
    .equal(uint(0))
    .or(k.equal(uint(2)))
    .or(k.equal(uint(5)))
    .select(1, -1)
  return { index, texel: address(index), corner: vec2(x, y) }
}
