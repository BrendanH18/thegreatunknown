import { Color, type Node, type Texture } from 'three/webgpu'
import {
  attribute,
  cameraWorldMatrix,
  dot,
  float,
  mix,
  normalLocal,
  normalize,
  positionView,
  smoothstep,
  texture,
  vec3,
  vec4,
} from 'three/tsl'
import type { Body } from '../../src/core/contracts'
import type { OrbitalSurface } from '../../src/planet/orbitalDetail'
import { receivers } from '../render/landingLight'

type V = Node<'vec3'>
type S = Node<'float'>
// Loose sediment, exposed rock, high ground (sRGB), perceptual roughness.
const profiles = {
  rocky: [0x988573, 0x514b47, 0xbab6ae, 0.83],
  ice: [0x83b2c0, 0x39738c, 0xf2faff, 0.49],
  desert: [0xeca966, 0x873f26, 0xe1bb83, 0.91],
  volcanic: [0x7b4833, 0x312d2d, 0xb0977b, 0.78],
  ocean: [0xd1b383, 0x51493d, 0x777955, 0.84],
  lava: [0x332725, 0x1d1a1c, 0x655a51, 0.7],
} as const

// Triplanar gradients in the body frame. Reduce each period in JS doubles
// before adding camera-relative metres. Hardware derivatives see continuous
// coordinates even across a wrap, cube corner or tile anchor change.
function layer(map: Texture, p: V, w: V) {
  const a = texture(map, p.yz).mul(w.x)
  const b = texture(map, p.zx).mul(w.y)
  const c = texture(map, p.xy).mul(w.z)
  const field = a.add(b).add(c)
  return {
    grain: field.r.sub(0.5),
    tilt: vec3(b.b.add(c.g), a.g.add(c.b), a.b.add(b.g)).sub(w.oneMinus().mul(0.5)),
    cracks: field.a,
  }
}

function fresnel(cosine: S, f0: S) {
  return f0.add(f0.oneMinus().mul(cosine.oneMinus().pow(5)))
}

// GGX with correlated Smith visibility. Irradiance in units of pi so
// normal-incidence Lambert is albedo. Bound half-vector and grazing limits.
function sunlight(n: V, v: V, l: V, albedo: V, rough: S, f0: S) {
  const sum = v.add(l)
  const h = sum.div(dot(sum, sum).max(1e-8).sqrt())
  const nl = dot(n, l).saturate()
  const nv = dot(n, v).saturate()
  const f = fresnel(dot(v, h).saturate(), f0)
  const a2 = rough.pow(4)
  const d = dot(n, h).saturate().pow(2).mul(a2.sub(1)).add(1)
  const smith = (x: S) => x.mul(x).mul(a2.oneMinus()).add(a2).sqrt()
  const vis = nl
    .mul(smith(nv))
    .add(nv.mul(smith(nl)))
    .max(0.0001)
  const specular = f.mul(a2).mul(0.5).div(d.mul(d).mul(vis))
  return albedo
    .mul(f.oneMinus())
    .add(specular.mul(smoothstep(0, 0.035, nv)))
    .mul(nl)
}

export function ground(
  kind: keyof typeof profiles,
  unit: number,
  map: Texture,
  bands: readonly { period: number; phase: V }[],
  camera: V,
  sun: V,
  bodyRelative?: V,
  surface?: OrbitalSurface,
) {
  const [sand, rock, high, roughness] = profiles[kind]
  const point = bodyRelative ?? cameraWorldMatrix.mul(vec4(positionView, 0)).xyz
  const up = normalize(camera.add(point))
  const view = normalize(point.negate())
  const floor = attribute('bed', 'float').div(unit)
  const normal = normalize(normalLocal)
  const weights = up.abs().pow(4)
  const w = weights.div(weights.x.add(weights.y).add(weights.z))
  const band = (i: number) => {
    const { period, phase } = bands[i]!
    return layer(map, point.div(period).add(phase), w)
  }
  const fine = band(0),
    medium = band(1),
    coarse = band(2),
    mass = band(3)
  const region = band(4)
  const detail = fine.grain
    .add(medium.grain)
    .add(coarse.grain)
    .add(mass.grain)
    .add(region.grain.mul(0.62))
  const relief = fine.tilt.add(medium.tilt).add(coarse.tilt).add(mass.tilt)
  const slope = normal.sub(up).length()
  const cliff = smoothstep(0.035, 0.19, slope.add(detail.mul(0.06)))
  const elevation =
    kind === 'volcanic'
      ? smoothstep(1900, 5500, floor.add(detail.mul(1600)))
      : smoothstep(-850, 1900, floor.add(detail.mul(820)))
  const frost = kind === 'ice'
  const deposit = mix(
    vec3(...new Color(sand).toArray()),
    vec3(...new Color(high).toArray()),
    elevation,
  )
  let albedo = mix(deposit, vec3(...new Color(rock).toArray()), cliff).mul(
    detail
      .mul(kind === 'ocean' ? 0.88 : 0.52)
      .add(0.95)
      .clamp(0.28, 1.65),
  )
  let rough = float(roughness).sub(cliff.mul(0.14)).add(detail.mul(0.15))
  let n = normalize(normal.add(relief.mul(cliff.mul(0.115).add(frost ? 0.055 : 0.097))))
  let f0: S = float(frost ? 0.019 : 0.04)
  let emission: V = vec3(0)
  let sky: V = vec3(0)
  const mu = dot(up, sun)
  const day = smoothstep(-0.0047, 0.0047, mu)
  const air = kind === 'ocean' || kind === 'desert'
  const tint = air ? mix(vec3(1, 0.32, 0.1), vec3(1, 0.97, 0.91), smoothstep(0, 0.36, mu)) : vec3(1)
  if (frost) {
    const veins = coarse.cracks
      .add(medium.cracks.mul(0.44))
      .mul(smoothstep(-0.28, 0.15, mass.grain))
    albedo = mix(albedo, vec3(0.018, 0.09, 0.16), veins.saturate())
    rough = rough.sub(veins.mul(0.18))
  }
  if (kind === 'ocean') {
    const depth = floor.negate().max(0)
    const wet = smoothstep(0, 2.3, floor).oneMinus()
    const aa = floor.fwidth().mul(0.5).max(0.045)
    const water = smoothstep(aa.negate(), aa, floor).oneMinus()
    const waves = fine.tilt.mul(0.17).add(medium.tilt.mul(0.105)).add(coarse.tilt.mul(0.044))
    n = normalize(mix(n, up.add(waves), water))
    const transmission = depth.mul(vec3(-0.6, -0.19, -0.12)).exp()
    const bottom = albedo.mul(0.32).add(vec3(0, 0.055, 0.061))
    const froth = smoothstep(0, 0.24, depth)
      .oneMinus()
      .mul(smoothstep(0.14, 0.47, fine.grain.add(medium.grain)))
    const sea = mix(vec3(0.002, 0.024, 0.054), bottom, transmission).add(froth.mul(0.35))
    albedo = mix(albedo.mul(wet.mul(0.56).oneMinus()), sea, water)
    rough = mix(mix(rough, float(0.38), wet), float(0.205), water)
    f0 = mix(f0, float(0.0204), wet)
    const horizon = fresnel(dot(n, view).saturate(), f0)
    sky = mix(vec3(0.27, 0.38, 0.53), vec3(0.078, 0.18, 0.39), dot(up, view).saturate())
      .mul(horizon)
      .mul(wet)
      .mul(smoothstep(-0.09, 0.28, mu))
  }
  if (kind === 'lava') {
    const basin = smoothstep(-2000, 900, floor).oneMinus().mul(cliff.oneMinus())
    const crust = coarse.grain.add(mass.grain).add(medium.grain.mul(0.48)).add(fine.grain.mul(0.21))
    const cracks = medium.cracks.add(fine.cracks.mul(0.47)).add(coarse.cracks.mul(0.68))
    const melt = smoothstep(0.33, 0.89, basin.mul(0.68).add(crust).add(cracks.mul(0.23)))
    const heat = melt.mul(cracks.mul(1.8).add(0.26).saturate())
    emission = vec3(heat.mul(3.9), heat.pow(3).mul(0.64), heat.pow(6).mul(0.046))
  }
  // Replace this sky irradiance and direct-beam tint with the atmosphere LUT.
  const fill = air ? vec3(0.09, 0.14, 0.23).mul(smoothstep(-0.08, 0.52, mu)) : vec3(0.022).mul(day)
  const direct = sunlight(n, view, sun, albedo.saturate(), rough.clamp(0.2, 1), f0)
  const lamp = surface && receivers.get(surface)
  const diffuse = lamp ? fill.add(lamp.suit(point).mul(2.1)) : fill
  return direct.mul(day).mul(tint).add(albedo.mul(diffuse)).add(sky).add(emission)
}

// Retain the orbital shading on the new geometry during the high pass.
// Split the programs where the weight reaches zero. Even a uniform branch
// around the impact field is expensive on software WebGPU near the pad.
export function orbitalApproach(body: Body, point: V, camera: V, surface: OrbitalSurface, lit: V) {
  const up = normalize(camera.add(point))
  const altitude = camera.length().sub(body.radius)
  const material = body.id === 'moon' ? lit.mul(vec3(0.54, 0.67, 0.83)) : lit
  const near = surface.aerial?.(material, up, point) ?? material
  // Venus and Titan hide the ground under cloud decks until the camera
  // enters their atmospheres. Start resolving terrain at the cloud tops.
  const deck = body.id === 'venus' || body.id === 'titan' ? body.atmosphere : undefined
  const start = deck ? deck.scaleHeight * 0.75 : 0.025 * body.radius
  const end = deck ? deck.top * (body.id === 'venus' ? 0.59 : 0.91) : 0.16 * body.radius
  const far = mix(near, surface.shade(up), smoothstep(start, end, altitude))
  const receiver = receivers.get(surface)
  return { near: receiver?.shade(near, point) ?? near, far, threshold: body.radius + start }
}
