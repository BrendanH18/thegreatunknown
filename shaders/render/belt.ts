import {
  AdditiveBlending,
  type DataTexture,
  MeshBasicNodeMaterial,
  type Vector2,
  Vector3,
} from 'three/webgpu'
import {
  textureLoad,
  cameraViewMatrix,
  cameraWorldMatrix,
  modelViewMatrix,
  uniform,
  uniformArray,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import { sprite } from './sprite'

const au = 149_597_870_700

export function tracerMaterial(turns: Vector2[], orbitP: DataTexture, orbitQ: DataTexture) {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  })
  const origin = uniform(new Vector3())
  const star = uniform(new Vector3())
  const gain = uniform(0)
  const pixel = uniform(0)
  const { texel, corner: vertex } = sprite(orbitP.image.width)
  const p = textureLoad(orbitP, texel)
  const q = textureLoad(orbitQ, texel)
  const phase = uniformArray<'vec2'>(turns, 'vec2').element(q.w.toInt())
  const orbit = p.xyz.mul(phase.x).add(q.xyz.mul(phase.y))
  const center = origin.add(orbit)
  const depth = cameraViewMatrix.mul(vec4(center, 0)).z.negate().max(0)
  const corner = vertex.mul(0.5).mul(pixel).mul(depth)
  const position = center.add(cameraWorldMatrix.mul(vec4(corner, 0, 0)).xyz)
  // Supply the view-space point directly to Three's projection and log
  // depth paths, without allocating a redundant position attribute.
  material.setupPositionView = () => modelViewMatrix.mul(vec4(position, 1)).xyz

  // Both vectors point toward the tracer. Approximate the Lambert sphere
  // phase curve with illuminated fraction ^ 1.65 (0.319 at quadrature).
  const ray = orbit.sub(star).div(au)
  const sight = center.div(au)
  const r = ray.length().max(0.001)
  const d = sight.length().max(0.001)
  const cosine = ray.dot(sight).div(r.mul(d))
  const lit = cosine.mul(0.5).add(0.5).clamp().pow(1.65)
  // Relative unresolved flux. Bound contrast at close approach, and
  // retire the aggregate before cancellation can destabilize its bearing.
  const flux = gain.mul(p.w).mul(lit).mul(3.6).div(r.mul(r).mul(d).mul(d))
  const intensity = varying(flux.div(flux.mul(10).add(1)).mul(d.smoothstep(0.003, 0.012)))
  const spot = varying(vertex.mul(0.5))
  const profile = spot.dot(spot).mul(4).oneMinus().max(0).pow(3)
  material.colorNode = vec3(1, 0.91, 0.79).mul(intensity).mul(profile)
  return { material, origin, star, gain, pixel }
}
