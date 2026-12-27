import { type SphereGeometry, Vector3 } from 'three/webgpu'
import type { Vec3 } from '../core/contracts'

// Keep the existing spherical grid, including the single triangle cells at
// each pole. Put neighbouring cells next to each other in the index buffer
// once, before admission. Changing the visible ranges never writes to the GPU.
function patches(geometry: SphereGeometry) {
  const { widthSegments: width, heightSegments: height } = geometry.parameters
  const size = 8
  const indices = geometry.index!.array
  const positions = geometry.attributes.position!
  const strip = indices.slice(0, 6 * width * size)
  const blocks = []
  let next = 0
  for (let y = 0; y < height; y += size) {
    const base = next
    strip.set(indices.subarray(base, base + strip.length))
    for (let x = 0; x < width; x += size) {
      const center = new Vector3().fromBufferAttribute(
        positions,
        (y + size / 2) * (width + 1) + x + size / 2,
      )
      const start = next
      let row = 0
      for (let i = y; i < y + size; i++) {
        const stride = i === 0 || i === height - 1 ? 3 : 6
        const from = row + x * stride
        indices.set(strip.subarray(from, from + size * stride), next)
        next += size * stride
        row += width * stride
      }
      blocks.push({ center, end: next, run: { start, count: 0, materialIndex: 0 } })
    }
  }
  // The spherical metric dθ² + sin²θ dφ² is bounded by the flat one.
  // Round outwards to cover conversion of the original vertices to float32.
  const diagonal = (2 * Math.PI * Math.SQRT2) / width
  return { blocks, diagonal, half: (diagonal * size) / 2 + 1e-5 }
}

/** Both the opaque surface and the far atmosphere use this same index.
 * Eye and shell radius are expressed in units of the ground radius. */
export function earthVisibility(geometry: SphereGeometry, shell: number) {
  const { blocks, diagonal, half } = patches(geometry)
  // Every triangle lies outside this sphere. Any unobstructed segment
  // from the eye to either shell stays outside it too. The two tangent
  // angles therefore bound the visible cap, including the far limb.
  const inner = Math.cos(diagonal + 1e-5)
  const beyond = Math.acos(inner / shell) + half
  const limits = new Float64Array(4)
  const { groups } = geometry
  return (eye: Vector3, sides: readonly Readonly<Vec3>[]) => {
    const distance = eye.length()
    if (distance > 2 || sides.length !== 4) return false
    const horizon =
      distance <= 1 ? -Infinity : distance * Math.cos(Math.acos(inner / distance) + beyond)
    for (let i = 0; i < 4; i++) {
      const plane = eye.dot(sides[i]!)
      limits[i] = Math.min(plane, plane / shell) - half
    }

    // Merge adjacent surviving patches into one draw. Runs and centres
    // belong to this geometry and can be reused even at maximum warp.
    // Overwrite the previous runs before trimming so the backing array
    // need not grow from empty on every frame.
    let used = 0
    let range: (typeof groups)[number] | undefined
    for (let i = 0; i < blocks.length; i++) {
      const { center, end, run } = blocks[i]!
      if (
        center.dot(eye) < horizon ||
        center.dot(sides[0]!) < limits[0]! ||
        center.dot(sides[1]!) < limits[1]! ||
        center.dot(sides[2]!) < limits[2]! ||
        center.dot(sides[3]!) < limits[3]!
      ) {
        range = undefined
        continue
      }
      if (!range) {
        range = run
        groups[used++] = range
      }
      range.count = end - range.start
    }
    groups.length = used
    return true
  }
}
