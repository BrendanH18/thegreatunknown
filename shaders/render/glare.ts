import {
  Color,
  CustomBlending,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Vector2,
} from 'three/webgpu'
import { positionGeometry, uniform, uv, vec3, vec4 } from 'three/tsl'

/** The small angle response of the lens, in apparent stellar radii.
 * Confine the scattered light to one depth-tested quad per visible sun. */
export function stellarGlare() {
  const tint = uniform(new Color())
  const span = uniform(1)
  const centre = uniform(new Vector2())
  const extent = uniform(new Vector2())
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
  // Project as part of the celestial sphere. Interpolating a wide quad
  // at 1 AU can lose its UVs against the far clip plane. Here w stays 1
  // and opaque foregrounds can reject the fragment before shading.
  material.setupDepth = () => {}
  material.vertexNode = vec4(centre.add(positionGeometry.xy.mul(extent)), 1, 1)
  const uvRay = uv().mul(2).sub(1)
  const p = uvRay.mul(span)
  const r2 = p.dot(p)
  const r = r2.sqrt()
  // A tight warm aureole and a slower fading, slightly cooler skirt.
  // Use a finite core so a subpixel source cannot blow out the HDR buffer.
  const core = vec3(1, 0.87, 0.67).mul(r2.mul(-0.19).exp().mul(1.8))
  const halo = vec3(1, 0.81, 0.55).mul(r2.add(1.6).reciprocal().mul(4.25))
  const veil = vec3(0.65, 0.79, 1).mul(r.mul(-0.095).exp().mul(0.045))

  // Six-blade aperture. Integrate the thin rays over a pixel at low
  // resolution so they fade instead of flashing as the sun moves.
  const axis = p.y.abs().min(p.x.abs().mul(0.8660254).sub(p.y.abs().mul(0.5)).abs())
  const width = r.mul(0.018).add(0.12)
  const filter = p.fwidth().x.max(width)
  const spikes = axis
    .div(filter)
    .pow2()
    .add(1)
    .reciprocal()
    .mul(width.div(filter))
    .mul(r.mul(-0.26).exp())
    .mul(0.16)
  material.colorNode = tint.rgb
    .mul(core.add(halo).add(veil).add(spikes))
    .mul(uvRay.dot(uvRay).smoothstep(0.28, 1).oneMinus())
  // Mask only the catalogue behind the glare. A field star should not
  // shine through the aureole, even on a high-exposure photograph.
  material.opacityNode = tint.r
    .max(tint.g)
    .max(tint.b)
    .saturate()
    .mul(r2.mul(-0.0045).exp())
    .mul(uvRay.dot(uvRay).smoothstep(0.28, 1).oneMinus())
  return { material, tint, span, centre, extent }
}
