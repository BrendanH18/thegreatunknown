import type { DataArrayTexture, MeshStandardNodeMaterial, Node } from 'three/webgpu'
import { attribute, mix, normalMap, texture, uv, vec3 } from 'three/tsl'

export function finishPanels(
  material: MeshStandardNodeMaterial,
  map: DataArrayTexture,
  bevel: Node<'float'>,
) {
  const plate = attribute('craftPlate', 'float')
  const layer = plate.max(0).round()
  const strength = plate.greaterThanEqual(0).select(1, 0)
  const surface = texture(map, uv()).depth(layer)
  const response = texture(map, uv()).depth(layer.add(4))
  const base = attribute('finish', 'vec3')
  const tint = mix(1, surface.a.mul(255 / 224), strength)
  const ao = mix(1, surface.b, strength)
  // UV derivatives provide the actual tangent frame, including mirrored
  // faces. Slopes are signed about 128 in units of 1/128, not sRGB.
  const slope = surface.rg.mul(255).sub(128).mul(strength).div(256)
  material.normalNode = normalMap(vec3(slope.add(0.5), 1))
  material.aoNode = ao
  material.colorNode = vec3(bevel.mul(tint).mul(ao))
  material.roughnessNode = mix(base.y, response.r, strength.mul(0.7))
  material.metalnessNode = mix(base.x, response.g, strength.mul(0.65))
  return tint.mul(ao)
}
