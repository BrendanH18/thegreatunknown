import { AdditiveBlending, BackSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import {
  color,
  cos,
  dot,
  length,
  mix,
  mx_noise_float,
  mx_noise_vec3,
  normalize,
  positionLocal,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl'
import type { Body } from '../../src/core/contracts'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

function rotate(p: Node<'vec2'>, a: Scalar) {
  const c = cos(a)
  const s = sin(a)
  return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)))
}

// Separate rigidly advected decks. Blend across the jets instead of
// accumulating latitude shear (which would stretch every storm forever).
export function clouds(body: Body, n: Direction, phase: Scalar) {
  const jovian = body.id === 'jupiter'
  const saturn = body.id === 'saturn'
  const z = n.z
  const pixel = length(n.fwidth())
  const belts = smoothstep(-0.5, 0.65, sin(z.mul(24).add(z.mul(9).sin().mul(0.72))))
  const layer = (speed: number) => {
    const flow = vec3(rotate(n.xy, phase.mul(speed)), z.mul(2.4))
    const warp = mx_noise_vec3(flow.mul(7)).mul(0.042)
    const filament = mx_noise_vec3(flow.mul(26).add(warp.mul(23))).mul(0.014)
    const field = flow.add(warp).add(filament)
    return mx_noise_float(field.mul(11))
      .add(mx_noise_float(field.mul(45)).mul(0.49))
      .add(
        mx_noise_float(field.mul(135))
          .mul(0.29)
          .mul(smoothstep(0.002, 0.009, pixel).oneMinus()),
      )
  }
  const eddy = mix(layer(-1), layer(2), belts).mul(smoothstep(0.013, 0.072, pixel).oneMinus())
  const oval = vec2(n.y.mul(7.8), z.add(0.355).mul(13.5))
  const r = length(oval)
  const bend = oval.y.mul(r.mul(-1.22).exp()).mul(n.x.max(0))
  const band = z.add(eddy.mul(jovian ? 0.034 : 0.008)).sub(bend.mul(jovian ? 0.26 : 0.024))
  const stripe = (frequency: number) =>
    band
      .mul(frequency)
      .sin()
      .mul(smoothstep(0.72, 3.2, pixel.mul(frequency)).oneMinus())
  const silk = stripe(144).add(stripe(284).mul(0.63)).add(stripe(532).mul(0.37))
  const depth = band.abs()
  const zones = stripe(34).mul(0.42).add(stripe(59).mul(0.28)).add(silk.mul(0.14))
  const base = color(body.color).rgb
  let deck = base
    .mul(
      zones
        .mul(saturn ? 0.32 : 0.09)
        .add(eddy.mul(0.13))
        .add(1),
    )
    .mul(mix(vec3(1.13, 1.04, 0.96), vec3(0.54, 0.61, 0.76), depth))
  if (jovian) {
    const brow = smoothstep(0.078, 0.161, depth).mul(smoothstep(0.254, 0.346, depth).oneMinus())
    const wake = smoothstep(0.33, 0.52, depth).mul(smoothstep(0.53, 0.77, depth).oneMinus())
    const ochre = brow
      .mul(0.82)
      .add(wake.mul(0.34))
      .add(zones.mul(0.56))
      .add(eddy.mul(0.59))
      .saturate()
    const cream = mix(vec3(1.16, 0.96, 0.72), vec3(0.32, 0.36, 0.42), depth)
    deck = mix(cream, vec3(0.39, 0.176, 0.103), ochre).mul(
      eddy.mul(0.49).add(silk.mul(0.132)).add(1),
    )
  }
  // Rotate the texture inside a fixed oval. The back hemisphere must
  // never acquire a mirror image of the vortex.
  if (body.kind !== 'gas') return deck
  const swirl = rotate(oval, r.mul(2.7).sub(phase.mul(13)))
  const curl = mx_noise_float(swirl.mul(5)).add(mx_noise_float(swirl.mul(16)).mul(0.43))
  const distance = r.add(curl.mul(0.28)).add(eddy.mul(0.11))
  const mask = smoothstep(0.84, 1.5, distance)
    .oneMinus()
    .mul(smoothstep(0.32, 0.72, n.x))
    .mul(smoothstep(0.018, 0.095, pixel).oneMinus())
  const core = jovian ? vec3(0.82, 0.18, 0.052) : base.mul(saturn ? 0.92 : 0.45)
  const storm = mix(core, base.mul(1.36), smoothstep(0.67, 1.04, distance)).mul(
    curl.mul(0.4).add(1),
  )
  return mix(deck, storm, mask.mul(jovian || body.id === 'neptune' ? 1 : 0.34))
}

export function photosphere(body: Body, n: Direction, facing: Scalar) {
  const pixel = length(n.fwidth())
  const cells = (scale: number) =>
    mx_noise_float(n.mul(scale)).mul(smoothstep(0.44, 1.4, pixel.mul(scale)).oneMinus())
  const granules = cells(68).mul(0.24).add(cells(242).mul(0.43)).add(cells(660).mul(0.39))
  const field = cells(14).add(granules.mul(0.51))
  const spot = smoothstep(0.57, 0.81, field).mul(smoothstep(0.28, 0.55, n.z.abs()).oneMinus())
  const intensity = facing
    .mul(0.69)
    .add(0.31)
    .mul(granules.add(1).max(0.13))
    .mul(spot.mul(0.94).oneMinus())
  return color(body.color)
    .rgb.mul(mix(vec3(1, 0.29, 0.054), vec3(1, 0.86, 0.64), intensity.saturate()))
    .mul(intensity.mul(2.14))
}

export const coronaRadius = 1.85

export function corona(eye: Direction) {
  const p = positionLocal.mul(coronaRadius)
  const ray = normalize(eye.sub(p))
  const tangent = p.sub(ray.mul(dot(p, ray)))
  const h = length(tangent).sub(1).max(0)
  const streamer = mx_noise_float(normalize(tangent).mul(24)).mul(0.33).add(1)
  const falloff = h.mul(-30).exp().mul(0.74).add(h.mul(-6.9).exp().mul(0.17))
  const mat = new MeshBasicNodeMaterial({
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  mat.colorNode = vec3(1, 0.62, 0.31)
    .mul(falloff)
    .mul(streamer)
    .mul(smoothstep(0.48, 0.82, h).oneMinus())
    .mul(smoothstep(85, 300, length(eye)).oneMinus())
  return mat
}
