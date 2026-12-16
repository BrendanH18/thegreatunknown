import { MeshBasicNodeMaterial, Vector3, Vector4, type Node } from 'three/webgpu'
import {
  Fn,
  If,
  cross,
  float,
  mix,
  mx_noise_float,
  normalize,
  positionGeometry,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl'
import type { Atmosphere } from '../../src/core/contracts'
import type { Finding } from '../../src/planet/anomaly'
import { createRandom } from '../../src/core'

type V = Node<'vec3'>
type F = Node<'float'>
const noise = (p: V, k: number) => mx_noise_float(p.mul(k))
const edge = (d: F, w = d.fwidth().mul(0.5).max(0.000001)) => smoothstep(w.negate(), w, d)

const warp = (n: V) => n.add(noise(n, 3).mul(0.061))
const relief = (p: V) => noise(p, 5).add(noise(p, 14).mul(0.44)).add(noise(p, 31).mul(0.17))

// Take two small tangent steps in body coordinates. Each is less than
// 1/250 of the finest noise cell, independent of screen quads and zoom.
function reliefGradient(n: V, terrain: F) {
  const axis = n.z
    .abs()
    .lessThan(0.9)
    .select(vec3(0, 0, 1), vec3(1, 0, 0))
  const u = normalize(cross(axis, n)).toVar()
  const v = cross(n, u)
  const step = 1 / 8192
  const change = (t: V) => relief(warp(normalize(n.add(t.mul(step))))).sub(terrain)
  return u
    .mul(change(u))
    .add(v.mul(change(v)))
    .div(step)
}

// Seamless body coordinates. Fade fine ridges before they undersample.
function geology(n: V, f: Finding, hit: F) {
  const p = warp(n).toVar()
  const band = (k: number) =>
    noise(p, k).mul(smoothstep(0.28, 1.3, p.fwidth().length().mul(k)).oneMinus())
  const plates = band(3.7).add(band(8.1).mul(0.55)).add(band(19).mul(0.27))
  const base = plates.add(band(41).mul(0.16)).add(band(93).mul(0.09)).add(band(181).mul(0.045))
  const ridge = base.abs().mul(-13).exp()
  if (f.kind === 'ocean') return { height: base, ridge }
  // Sparse impact bowls distributed uniformly in solid angle. Their
  // height field is illustrative only and doesn't change the mean radius.
  const rng = createRandom(f.seed).fork(f.id + '/relief')
  const basins = float(0).toVar()
  const normal = n.toVar()
  If(hit.greaterThan(0), () => {
    const terrain = relief(p)
    const slope = reliefGradient(n, terrain)
    const gradient = slope.mul(0.0015).toVar()
    for (let i = 0; i < 24; i++) {
      const z = 2 * rng.next() - 1,
        a = rng.next() * Math.PI * 2,
        r = Math.sqrt(1 - z * z)
      const delta = n.sub(vec3(r * Math.cos(a), r * Math.sin(a), z))
      const distance = delta.length()
      const radius = 0.042 + 0.115 * rng.next() ** 2
      const d = distance.div(radius).add(terrain.mul(0.065))
      const rim = d.sub(1).pow2().mul(-58).exp().mul(0.13)
      basins.addAssign(rim.sub(smoothstep(0.23, 0.96, d).oneMinus().mul(0.205)))

      // Differentiate the Gaussian rim and smoothstep bowl analytically,
      // including the same terrain distortion as the crater's colour.
      const t = d.sub(0.23).div(0.73).saturate()
      const bowlSlope = t.mul(t.oneMinus()).mul((6 * 0.205) / 0.73)
      const profile = rim.mul(d.sub(1)).mul(-116).add(bowlSlope)
      const radial = delta.div(distance.max(1e-7).mul(radius)).add(slope.mul(0.065))
      gradient.addAssign(radial.mul(profile.mul(0.004)))
    }
    // For surface R(n)n the outward normal is Rn minus its tangent gradient.
    const radius = terrain.mul(0.0015).add(basins.mul(0.004)).add(1)
    normal.assign(normalize(n.mul(radius.add(gradient.dot(n))).sub(gradient)))
  })
  const height = base.mul(0.64).add(ridge.mul(0.056)).add(basins)
  return { height, ridge, normal }
}

export function anomalyMaterial(f: Finding, air?: Atmosphere) {
  const eye = uniform(new Vector3()),
    forward = uniform(new Vector3()),
    up = uniform(new Vector3()),
    right = uniform(new Vector3())
  const sun = uniform(new Vector3()),
    beam = uniform(new Vector3())
  const melt = uniform(0),
    gain = uniform(1),
    angular = uniform(0),
    instrument = uniform(0),
    mask = uniform(0),
    shadows = uniform(1)
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  // Restrict the costly relief pass to the projected subject. Other callers
  // can still supply an arbitrary camera and use the whole screen.
  const bounds = uniform(new Vector4(1, 1, 0, 0))
  const ndc = positionGeometry.xy.mul(bounds.xy).add(bounds.zw)
  material.vertexNode = vec4(ndc, 0, 1)
  material.colorNode = Fn(() => {
    const ray = normalize(forward.add(right.mul(ndc.x)).add(up.mul(ndc.y))).toVar()
    const along = eye.dot(ray).negate()
    const nearest = eye.add(ray.mul(along))
    const impact = nearest.length()
    const hit = edge(impact.oneMinus()).mul(float(along.greaterThan(0)))
    const half = nearest.dot(nearest).oneMinus().max(0).sqrt()
    const n = normalize(nearest.sub(ray.mul(half))).toVar()
    const mu = n.dot(sun)
    const lit = mu.max(0)
    const { height, ridge, normal } = geology(n, f, hit)
    const day = float(mu.greaterThan(0))
    let colour: V,
      alpha: F = hit,
      feature: F = float(0),
      visible: F = day
    if (f.kind === 'rogue') {
      // No visible thermal emission or reflected light. Synthetic altimetry
      // is a separate false-colour channel, never added to an optical signal.
      const range = height.mul(1.1).add(0.4).clamp(0, 1)
      const chart = mix(vec3(0.001, 0.002, 0.009), vec3(0.023, 0.16, 0.213), range.pow(2))
      const high = mix(chart, vec3(0.59, 0.287, 0.081), smoothstep(0.52, 0.87, range))
      const contour = height.mul(6).fract().sub(0.5).abs()
      const ink = smoothstep(0.01, 0.11, contour)
        .oneMinus()
        .mul(smoothstep(0.014, 0.085, n.fwidth().length()).oneMinus())
      const relief = normal!
        .sub(n)
        .dot(normalize(vec3(-1, 2, 3)))
        .mul(2)
        .add(0.65)
        .clamp(0.28, 1.2)
      colour = high.mul(relief).add(ink.mul(0.015)).mul(instrument)
    } else if (f.kind === 'ocean') {
      const boundary = melt.sub(mu)
      feature = edge(boundary)
      // Broken sea ice near the 273.15 K isotherm. Keep the diagnostic
      // boundary exact. Vary only the visible fraction within a narrow belt.
      const floes = noise(n.add(height.mul(0.09)), 78)
        .mul(0.028)
        .add(height.mul(0.042))
      const ice = smoothstep(-0.016, 0.016, boundary.add(floes.clamp(-0.029, 0.029)))
      const frost = mix(
        vec3(0.16, 0.49, 0.73),
        vec3(0.59, 0.8, 0.92),
        smoothstep(0, 0.07, boundary),
      ).mul(height.mul(0.35).add(0.86).sub(ridge.mul(0.43)))
      const shelf = smoothstep(0, 0.16, mu.sub(melt)).oneMinus()
      const sea = mix(vec3(0.009, 0.062, 0.16), vec3(0.03, 0.25, 0.34), shelf)
      const bisector = sun.sub(ray)
      const spec = n
        .dot(bisector.div(bisector.length().max(1e-7)))
        .saturate()
        .pow(370)
        .mul(1.1)
      const stream = n.add(height.mul(0.14)).mul(vec3(1, 1, 2.4))
      const vapour = noise(stream, 4)
        .add(noise(stream, 11).mul(0.58))
        .add(noise(stream, 38).mul(0.29))
      const clouds = smoothstep(0.03, 0.62, vapour)
        .mul(smoothstep(0.06, 0.39, mu))
        .mul(0.72)
      const land = mix(sea.add(spec), frost, ice)
      const albedo = mix(land, vec3(0.93, 0.9, 0.88), clouds)
      // Thin, daylit column approximation. Use tangent altitude in local
      // scale heights above the limb and a bounded slant path on the disc.
      const h = impact.sub(1).max(0).mul(f.radius)
      const column = h
        .div(-air!.scaleHeight)
        .exp()
        .mul(smoothstep(0, air!.top, h).oneMinus())
      const rim = half.mul(-6).exp()
      const haze = vec3(0.11, 0.34, 1.06)
        .mul(rim.mul(0.88).add(0.09))
        .mul(smoothstep(-0.065, 0.36, mu))
      const veil = column
        .mul(rim)
        .mul(0.78)
        .mul(float(along.greaterThan(0)))
      alpha = mix(veil, 1, hit)
      const dusk = smoothstep(-0.07, 0.11, mu).mul(mu.abs().mul(-10).exp()).mul(0.074)
      colour = albedo
        .mul(lit.add(dusk))
        .mul(hit)
        .add(haze.mul(alpha))
        .mul(beam)
        .div(alpha.max(0.00001))
    } else {
      const span = (f.outer - f.inner) / f.radius
      const inner = f.inner / f.radius
      // A normal optical depth shared by both ray directions. Filter the
      // bands over the radius footprint. The margins are centre radii.
      function dust(r: F, blur: F) {
        const x = r.sub(inner).div(span)
        const w = blur.div(span).max(0.00001)
        const band = (k: number) =>
          x
            .mul(k)
            .cos()
            .mul(smoothstep(1, 4, w.mul(k)).oneMinus())
        const tau = band(17)
          .mul(0.18)
          .add(0.62)
          .add(band(73).mul(0.12))
          .add(band(265).mul(0.18))
          .add(band(599).mul(0.11))
        const gap = edge(x.sub(0.607).abs().sub(0.027), w).mul(0.98).add(0.02)
        const division = edge(x.sub(0.79).abs().sub(0.009), w).mul(0.95).add(0.05)
        const density = mix(0.18, 1, edge(x.sub(0.23), w)).mul(mix(1, 0.3, edge(x.sub(0.81), w)))
        return {
          tau: tau.mul(gap).mul(division).mul(density),
          cover: edge(x, w)
            .sub(edge(x.sub(1), w))
            .max(0),
        }
      }
      const a = sun.z.abs().max(0.000001),
        b = ray.z.abs().max(0.000001)
      const t = eye.z.negate().mul(ray.z.sign()).div(b)
      const r = eye.add(ray.mul(t)).xy.length()
      const ring = dust(r, r.fwidth().mul(0.5))
      const front = t.greaterThan(0).and(t.lessThan(along.sub(half)).or(impact.greaterThan(1)))
      const cover = ring.cover.mul(float(front.and(eye.z.abs().greaterThan(0.000001))))
      const opacity = ring.tau.div(b).negate().exp().oneMinus().mul(cover)
      feature = cover
      const travel = n.z.negate().mul(sun.z.sign()).div(a)
      const radius = n.add(sun.mul(travel)).xy.length()
      const shadow = dust(radius, radius.fwidth().mul(0.5).max(travel.abs().mul(angular).div(a)))
      const blocked = shadow.tau
        .div(a)
        .negate()
        .exp()
        .oneMinus()
        .mul(shadow.cover)
        .mul(float(travel.greaterThan(0)))
        .mul(shadows)
      const point = eye.add(ray.mul(t))
      const behind = point.dot(sun).min(0)
      const miss = point.sub(sun.mul(behind)).length().sub(1)
      // Convolve the finite stellar disc with the optical footprint. The
      // airless body's umbra still receives no direct illumination.
      const penumbra = behind.abs().mul(angular)
      const sunlight = edge(miss, penumbra.add(miss.fwidth().mul(1.15)).max(0.00001))
      visible = mix(sunlight, day.mul(blocked.oneMinus()), hit)
      const strata = height.mul(14).sin().mul(0.08).add(height).add(0.48).saturate()
      const rock = mix(vec3(0.083, 0.063, 0.057), vec3(0.53, 0.385, 0.25), strata)
      const ground = rock
        .add(ridge.mul(0.06))
        .mul(
          normal!
            .dot(sun)
            .max(0)
            .mul(smoothstep(0, 0.035, mu)),
        )
        .mul(blocked.oneMinus())
      // Isotropic single scatter in a slab, reflected or transmitted.
      // At equal incidence and emergence secants take the analytic limit.
      const x = ring.tau.div(a),
        y = ring.tau.div(b)
      const reflected = x.add(y).negate().exp().oneMinus().mul(a).div(a.add(b))
      const delta = x.sub(y).abs()
      const transmitted = x
        .min(y)
        .negate()
        .exp()
        .mul(y)
        .mul(delta.lessThan(0.001).select(1, delta.negate().exp().oneMinus().div(delta.max(0.001))))
      const source = eye.z.mul(sun.z).greaterThan(0).select(reflected, transmitted)
      // A mix of darker fines and brighter silicate debris. Use the same
      // filtered optical depth for the material bands and the shadow.
      const grains = mix(
        vec3(0.43, 0.31, 0.25),
        vec3(0.94, 0.86, 0.75),
        smoothstep(0.08, 0.78, ring.tau),
      )
      const scatter = grains
        .mul(0.25)
        .mul(source)
        .mul(cover)
        .mul(mix(1, sunlight, shadows))
      alpha = mix(opacity, 1, hit)
      colour = ground
        .mul(hit)
        .mul(opacity.oneMinus())
        .add(scatter)
        .mul(beam)
        .div(alpha.max(0.00001))
    }
    return mix(vec4(colour.mul(gain), alpha), vec4(hit, feature, visible, 1), mask)
  })()
  return {
    material,
    eye,
    forward,
    right,
    up,
    sun,
    beam,
    gain,
    bounds,
    melt,
    angular,
    instrument,
    mask,
    shadows,
  }
}
