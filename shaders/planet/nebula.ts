import {
  AdditiveBlending,
  MeshBasicNodeMaterial,
  Vector2,
  type DataTexture,
  type Node,
  type Vector3,
} from 'three/webgpu'
import {
  atan,
  attribute,
  cameraProjectionMatrix,
  cameraProjectionMatrixInverse,
  cameraViewMatrix,
  cameraWorldMatrix,
  float,
  mix,
  positionGeometry,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'

type Frame = { along: Vector3; up: Vector3; back: Vector3; host: Vector3 }

export function nebulaMaterials(
  packet: DataTexture,
  noise: DataTexture,
  frame: Frame,
  scale: number,
) {
  const alternate = uniform(0)
  const pixel = uniform(new Vector2())
  const gas = new MeshBasicNodeMaterial({ depthWrite: false, depthTest: false })
  gas.vertexNode = vec4(positionGeometry.xy, 0, 1)
  const view = cameraProjectionMatrixInverse.mul(vec4(positionGeometry.xy, 0, 1))
  const d = varying(cameraWorldMatrix.mul(vec4(view.xyz, 0)).xyz).normalize()
  const horizontal = d.xy.length()
  const u = atan(d.y, horizontal.equal(0).select(1, d.x))
    .div(Math.PI * 2)
    .add(0.5)
  const v = atan(d.z, horizontal).div(Math.PI).add(0.5)
  const sky = texture(packet, vec2(u, v)).level(float(0))

  // Fixed stereographic chart about the ridge normal. Pan and zoom change
  // the rays only. Neither the packet seam nor the poles enter the noise.
  const p = vec2(d.dot(uniform(frame.along)), d.dot(uniform(frame.up)))
    .mul(2)
    .div(d.dot(uniform(frame.back)).oneMinus().max(0.1))
  function lattice(q: Node<'vec2'>) {
    const f = q.fract()
    const t = f.mul(f).mul(f.mul(-2).add(3))
    return texture(noise, q.floor().add(t).add(0.5).div(256)).level(float(0)).sub(0.5)
  }
  function cascade(q: Node<'vec2'>, octaves: number) {
    let sum: Node<'vec4'> = lattice(q)
    for (let i = 1; i < octaves; i++) {
      q = vec2(q.x.mul(1.67).sub(q.y.mul(1.23)), q.x.mul(1.23).add(q.y.mul(1.67))).add(13.7)
      sum = sum.add(lattice(q).mul(0.63 ** i))
    }
    return sum
  }
  // A sub-grid turbulence model. Fold a stretched sheet through a second,
  // finer one and bring out tangent filaments in the line exposure.
  const flow = cascade(p.mul(2.4).add(21), 6)
  const q = p.add(flow.xy.mul(0.24))
  const billow = cascade(q.mul(vec2(4, 7)).add(71), 8)
  const crease = billow.y.add(flow.z.mul(0.55)).abs()
  const rim = crease.mul(-18).exp()
  const density = billow.x.mul(2.1).add(flow.w.mul(2.3)).add(rim.mul(0.85)).exp()
  const host = d.dot(uniform(frame.host)).oneMinus().max(0)
  const core = host.mul(-6).exp()
  // Packet R and G are already extincted Hα and Hβ. Only the unresolved
  // background passes through the full V column. False-colour line mix.
  const alpha = sky.r.mul(scale)
  const beta = sky.g.mul(scale * 2.86)
  // Enhance contrast along the ridge using the Balmer decrement. In clear
  // gas the two scaled lines agree. Foreground dust suppresses Hβ first.
  // Use their ratio for the display stretch, without reapplying τV to gas.
  const decrement = beta.div(alpha.max(0.00001)).oneMinus().clamp(0, 0.2)
  const contrast = decrement.mul(billow.z.mul(5).add(9).max(0)).negate().exp()
  const warm = vec3(0.13, 0.025, 0.014).mul(alpha)
  const cool = vec3(0.022, 0.105, 0.22).mul(beta)
  const exposure = density.mul(contrast).mul(core.mul(1.6).add(0.23))
  const lines = mix(warm, cool, core.mul(0.95)).mul(exposure)
  const light = lines
    .add(vec3(0.004, 0.006, 0.013).mul(sky.a))
    .add(vec3(0.18, 0.36, 0.74).mul(host.mul(-60).exp()).mul(beta))
  const extinction = sky.b.negate().exp().oneMinus()
  const dust = vec3(0.008, 0.014, 0.03).add(vec3(0.78, 0.42, 0.14).mul(extinction))
  gas.colorNode = mix(light, dust, alternate)

  const stars = new MeshBasicNodeMaterial({
    depthWrite: false,
    depthTest: false,
    transparent: true,
    blending: AdditiveBlending,
  })
  const ray = attribute('nebulaRay', 'vec4')
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(ray.xyz, 0)))
  const strength = ray.w.mul(7600).add(1).log()
  const halo = strength.sub(3.8).max(0).mul(0.21)
  const size = halo.mul(halo).mul(7).add(4)
  const corner = uv().mul(2).sub(1).mul(size)
  stars.vertexNode = vec4(clip.xy.add(corner.mul(pixel).mul(clip.w)), 0, clip.w)
  const offset = varying(corner)
  const r = offset.length()
  const peak = varying(strength)
  const sigma = peak.mul(0.085).add(0.72)
  const centre = r.div(sigma).pow(2).mul(-0.5).exp().mul(peak)
  const wings = r.div(varying(size)).mul(-5.5).exp().mul(varying(halo))
  const spike = offset.x.abs().min(offset.y.abs()).mul(-1.8).exp()
  const energy = centre.add(wings.mul(spike.mul(1.5).add(0.23)))
  stars.colorNode = varying(attribute('nebulaTint', 'vec3'))
    .mul(energy)
    .mul(alternate.mul(-0.9).add(1))
  return { gas, stars, alternate, pixel }
}
