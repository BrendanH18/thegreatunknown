import { Vector2, type Node } from 'three/webgpu'
import { uniform, vec3 } from 'three/tsl'
import { wind } from '../../src/planet/weather/wind'

// Advect the composite storm field as a single shell. Rotate only the
// sampling direction, never the light, physical ray or terrain normal.
export function cloudMotion(radius: number) {
  const phase = uniform(new Vector2(1, 0))
  return {
    update(seconds: number) {
      wind(seconds, radius, phase.value)
    },
    sample(n: Node<'vec3'>) {
      return vec3(
        n.x.mul(phase.x).sub(n.y.mul(phase.y)),
        n.y.mul(phase.x).add(n.x.mul(phase.y)),
        n.z,
      )
    },
  }
}
