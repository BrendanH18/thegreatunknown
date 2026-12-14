import type { Texture } from 'three/webgpu'
import { ivec2, texture, vec3, vec4 } from 'three/tsl'

// A stair step has two adjacent neighbours across the edge and two on
// this side. Round just these corners, leaving straight rules, isolated
// stars and low-contrast texture alone. Blend radiance before ACES.
export function smoothEdges(source: Texture) {
  const centre = texture(source)
  const left = centre.offset(ivec2(-1, 0))
  const right = centre.offset(ivec2(1, 0))
  const up = centre.offset(ivec2(0, 1))
  const down = centre.offset(ivec2(0, -1))
  const y = vec3(0.2126, 0.7152, 0.0722)
  const light = centre.rgb.dot(y)
  const dx = left.rgb.dot(y).sub(right.rgb.dot(y)).abs()
  const dy = up.rgb.dot(y).sub(down.rgb.dot(y)).abs()
  const contrast = dx.min(dy).div(dx.max(dy).max(light).max(0.08))
  const weight = contrast.smoothstep(0.35, 0.95).mul(0.125)
  const delta = left.rgb.add(right.rgb).add(up.rgb).add(down.rgb).sub(centre.rgb.mul(4))
  return vec4(centre.rgb.add(delta.mul(weight)), centre.a)
}
