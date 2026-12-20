import { AdditiveBlending, BackSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import {
  color,
  cos,
  float,
  dot,
  length,
  mix,
  normalize,
  positionLocal,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl'
import type { Body } from '../../src/core/contracts'
import { granulation, type Field } from './detail'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

function rotate(p: Node<'vec2'>, a: Scalar) {
  const c = cos(a)
  const s = sin(a)
  return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)))
}

// Venus and Titan have deep, optically thick decks. Use a narrow
// high-altitude band on Titan and sweeping chevrons on Venus.
export function clouds(body: Body, n: Direction, phase: Scalar, volume: Field) {
  const titan = body.id === 'titan'
  const z = n.z
  const pixel = length(n.fwidth())
  const arc = z
    .abs()
    .pow2()
    .mul(titan ? 0.46 : 1.18)
  const q = vec3(rotate(n.xy, phase.add(arc)), z.mul(titan ? 3 : 1.8))
  const w = volume.noise(q.mul(5)).xyz
  const flow = q.add(w.mul(0.082)).add(volume.noise(q.mul(19)).xyz.mul(0.024))
  const curl = volume
    .noise(flow.mul(8))
    .w.add(volume.noise(flow.mul(24)).w.mul(0.52))
    .add(
      volume
        .noise(flow.mul(71))
        .w.mul(0.27)
        .mul(smoothstep(0.004, 0.017, pixel).oneMinus()),
    )
  const soft = smoothstep(0.021, 0.09, pixel).oneMinus()
  const band = z.add(curl.mul(0.035).mul(soft))
  const waves = band
    .mul(titan ? 19 : 10)
    .add(n.x.mul(3))
    .sin()
  const veil = curl
    .mul(titan ? 0.094 : 0.182)
    .add(waves.mul(0.052))
    .mul(soft)
    .add(1)
  const hood = smoothstep(0.72, 0.93, band.abs())
  const base = color(body.color).rgb
  return mix(base, titan ? vec3(0.26, 0.158, 0.082) : vec3(1.12, 0.94, 0.62), hood).mul(veil)
}

export function photosphere(body: Body, n: Direction, facing: Scalar, volume: Field) {
  const pixel = length(n.fwidth())

  // Anchor active regions to the rotating body. Separate the near-black
  // umbra from its cooler penumbra and the faculae surrounding both.
  const active = volume.noise(n.mul(9)).w
  const q = n.add(volume.noise(n.mul(19)).xyz.mul(0.014))
  const coverage = (scale: number) => smoothstep(0.56, 1.8, pixel.mul(scale)).oneMinus()
  const lanes = granulation(volume, q, pixel)
  const spot = active.add(volume.noise(q.mul(32)).w.mul(0.29))
  const belt = smoothstep(0.04, 0.21, n.z.abs()).mul(smoothstep(0.32, 0.55, n.z.abs()).oneMinus())
  const dark = smoothstep(0.838, 1.03, spot)
    .mul(0.54)
    .add(smoothstep(0.702, 0.86, spot).mul(0.427))
  const facula = smoothstep(0.448, 0.76, spot).mul(0.43).mul(facing.oneMinus().add(0.34))
  const radiant = lanes.add(active.mul(0.075)).add(1).add(facula.mul(belt))
  const heat = facing
    .mul(0.64)
    .add(0.36)
    .mul(radiant)
    .mul(dark.mul(belt).mul(coverage(16)).oneMinus())
  const tint =
    body.id === 'sun'
      ? mix(vec3(1, 0.302, 0.052), vec3(1, 0.758, 0.416), smoothstep(0.21, 1.26, heat))
      : mix(vec3(1, 0.67, 0.51), vec3(1), heat.saturate())
  return color(body.color).rgb.mul(tint).mul(heat.mul(2.14))
}

export const coronaRadius = 1.85

export function corona(eye: Direction, volume: Field, body: Body) {
  const p = positionLocal.mul(coronaRadius)
  const ray = normalize(eye.sub(p))
  const tangent = p.sub(ray.mul(dot(p, ray)))
  const h = length(tangent).sub(1).max(0)
  const normal = tangent.div(length(tangent).max(0.00001))
  const knot = volume.noise(normal.mul(5)).w
  const w = normal.add(knot.mul(h).mul(0.12))
  const brush = volume.noise(w.mul(26)).w.add(volume.noise(w.mul(81)).w.mul(0.35))
  const streamer = knot.mul(0.826).add(brush.mul(0.385)).sub(normal.z.abs().mul(0.47)).exp()
  const falloff = h.mul(-33).exp().mul(0.374).add(h.mul(-6.88).exp().mul(0.088))
  // The thin chromosphere becomes subpixel long before the broad
  // streamers. Attenuate it and its texture at that footprint.
  const pixel = length(tangent.fwidth())
  const detail = (k: number) => {
    const weight = smoothstep(0.48, 1.71, pixel.mul(k)).oneMinus()
    return weight.greaterThan(0).select(volume.noise(tangent.mul(k)).x.mul(weight), float(0))
  }
  const grain = detail(56).add(detail(174).mul(0.62))
  // Body-fixed arches. Their footpoints drift into and out of view as
  // the tangent circle crosses the active latitudes. Use a broad strand
  // inside the bright, broken outer filament.
  const arch = (x: number, y: number, z: number, width: number, height: number) => {
    const offset = length(normal.sub(normalize(vec3(x, y, z))).add(normal.zxy.mul(h).mul(0.39)))
    const d = length(vec2(offset.div(width), h.div(height))).add(grain.mul(0.061))
    return d.sub(1).abs().mul(-18).exp().add(d.sub(0.817).abs().mul(-9).exp().mul(0.46))
  }
  const arcs = arch(0.164, 0.91, 0.39, 0.108, 0.156)
    .add(arch(0.229, -0.839, 0.488, 0.062, 0.092))
    .add(arch(0.214, -0.894, -0.406, 0.131, 0.094))
  const chromosphere = h
    .mul(-108)
    .add(grain.mul(1.36))
    .exp()
    .mul(pixel.mul(63).max(1).reciprocal())
    .add(
      arcs
        .mul(grain.add(1).max(0.12))
        .mul(0.82)
        .mul(smoothstep(0.008, 0.063, pixel).oneMinus()),
    )
  const tint = body.id === 'sun' ? vec3(1, 0.583, 0.344) : color(body.color).rgb
  const mat = new MeshBasicNodeMaterial({
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  mat.colorNode = tint
    .mul(falloff)
    .mul(streamer)
    .add(tint.mul(vec3(1, 0.278, 0.106)).mul(chromosphere))
    .mul(smoothstep(0.48, 0.82, h).oneMinus())
    .mul(smoothstep(85, 300, length(eye)).oneMinus())
  return mat
}

// Evaluate the tangent column of a sunlit exponential atmosphere. The
// opaque planet masks the interior. Clamp the tangent to the eye for rays
// that leave the air directly during descent.
export function atmosphere(body: Body, eye: Direction, sun: Direction, light: Scalar) {
  const titan = body.id === 'titan'
  const mars = body.id === 'mars'
  const air = body.atmosphere
  if (!air || (!titan && !mars && body.id !== 'venus')) return
  const scale = 1 + air.top / body.radius
  const p = positionLocal.mul(scale)
  const ray = normalize(p.sub(eye))
  const horizon = p.sub(ray.mul(dot(ray, p)))
  const closest = dot(ray, eye).greaterThan(0).select(eye, horizon)
  const h = length(closest)
    .sub(1)
    .max(0)
    .mul(body.radius / air.scaleHeight)
  function weight(up: Direction, direction: Direction) {
    const mu = dot(up, sun)
    const day = smoothstep(-0.235, 0.38, mu).mul(mu.max(0).mul(0.54).add(0.51))
    const forward = dot(direction, sun).max(0).pow(6).mul(1.22).add(1)
    return day.mul(forward).mul(light)
  }
  const elevation = length(eye)
    .sub(1)
    .mul(body.radius / air.scaleHeight)
  const low = mars
    ? vec3(0.81, 0.44, 0.24)
    : titan
      ? vec3(0.92, 0.44, 0.13)
      : mix(vec3(1.01, 0.573, 0.296), vec3(1.23, 1.04, 0.72), smoothstep(0.61, 4.5, elevation))
  const thin = mars
    ? vec3(0.16, 0.38, 0.72)
    : titan
      ? vec3(0.174, 0.321, 0.557)
      : vec3(0.5, 0.84, 1.2)
  const density = h.mul(titan ? -0.39 : -0.55).exp()
  const layer = titan ? h.sub(6.3).pow2().mul(-0.36).exp().mul(0.242) : float(0)
  const change = smoothstep(titan ? 2.7 : 0, titan ? 5.5 : 4.5, h)
  const mat = new MeshBasicNodeMaterial({
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  mat.colorNode = mix(low, thin, change)
    .mul(density.add(layer))
    .mul(weight(closest.div(length(closest).max(1e-6)), ray))
    .mul(smoothstep(0.8, 1, h.mul(air.scaleHeight / air.top)).oneMinus())
    .div(dot(ray, eye).max(0).mul(3.5).add(1))

  // A bounded plane-parallel air column from the displaced terrain back
  // to the eye. Short paths stay clear. At grazing angles the terrain and
  // shell converge on the same sunlit haze. Tints are illustrative.
  const H = air.scaleHeight
  const extinction = mars
    ? vec3(0.109, 0.094, 0.087)
    : titan
      ? vec3(0.529, 0.631, 0.839)
      : vec3(0.339, 0.419, 0.535)
  function aerial(ground: Direction, up: Direction, point: Direction) {
    const toward = normalize(point)
    const cosine = dot(toward, up).negate().max(0.038)
    const column = length(point).mul(cosine).div(-H).exp().oneMinus().div(cosine)
    const transmission = extinction.mul(column).negate().exp()
    const rock = mars
      ? ground.mul(vec3(0.968, 0.811, 0.754))
      : titan
        ? ground
        : ground.mul(vec3(0.83, 0.668, 0.518))
    return mix(low.mul(weight(up, toward)), rock, transmission)
  }
  return { mat, scale, aerial }
}
