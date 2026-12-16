import type { Node, Texture } from 'three/webgpu'
import { cloudLayer } from './earthBake'
import {
  If,
  Loop,
  atan,
  float,
  mix,
  normalize,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'

type F = Node<'float'>
type V = Node<'vec3'>

// The composite supplies coverage, no measured altitude or water content.
// Distribute C1905's 2.45 vertical depth over unresolved low and middle
// clouds. Each cubic ramp integrates to half its width. Both ends have
// zero value and slope. All distances are metres.
const base = 250,
  peak = 1250,
  top = 9600
const extinction = 2.45 / ((top - base) / 2)

export function cloudVolume(
  R: number,
  map: Texture,
  sun: V,
  clouds: F,
  weather: (n: V) => F,
  advect: (n: V) => V,
  strata?: Texture,
) {
  function coverage(p: V, local: F, wide: F) {
    // A019 south-first map. Explicit level on divergent rays. Longitude
    // wraps through the texture sampler and the pole tends to a single value.
    const n = advect(normalize(p))
    const r = n.xy.length()
    const uv = vec2(
      atan(n.y, r.equal(0).select(1, n.x)).div(2 * Math.PI),
      atan(n.z, r).div(Math.PI),
    ).add(0.5)
    const pixel = texture(map, uv).level(float(0)).r
    const pole = texture(map, vec2(0.5, n.z.greaterThan(0).select(1, 0))).level(float(0)).r
    const value = mix(pole, pixel, smoothstep(0, Math.sin(Math.PI / map.width), r))
    const macro = smoothstep(0.095, 1.12, mix(value, 0.43, smoothstep(0.997, 0.99998, n.z)))
    const water = mix(local.pow2(), macro.pow2(), wide).mul(extinction).mul(clouds)
    return strata ? water.mul(cloudLayer(strata, n, p.length().sub(R))) : water
  }
  function profile(p: V) {
    const h = p.length().sub(R)
    return smoothstep(base, peak, h).mul(smoothstep(peak, top, h).oneMinus())
  }
  // Integrate mapped coverage toward the star for surface shadowing.
  // At partial sunrise sample the visible grazing direction. The air
  // table already weights the beam by visible solar area.
  function surface(n: V, hit: Node<'bool'>) {
    const p = n.mul(R)
    const d = normalize(sun.add(n.mul(sun.dot(n).clamp(-0.01, 0).negate())))
    const b = p.dot(d).max(0)
    const span = b
      .pow2()
      .add(top * (2 * R + top))
      .sqrt()
      .sub(b)
    const local = weather(advect(normalize(p.add(d.mul(span.mul(0.5)))))).toVar()
    const sum = float(0).toVar()
    If(hit.and(sun.dot(n).greaterThan(-0.01)).and(clouds.greaterThan(0)), () => {
      const ds = span.div(16)
      const wide = smoothstep(18000, 65000, span)
      Loop(16, ({ i }) => {
        const q = p.add(d.mul(float(i).add(0.5).mul(ds)))
        sum.addAssign(profile(q).mul(coverage(q, local, wide)))
      })
      sum.mulAssign(ds)
    })
    return sum.negate().exp()
  }

  // For the secondary illumination of a cloud cell, keep its average
  // horizontal coverage and integrate four heights along the curved
  // altitude profile. This local approximation omits remote cloud shadows.
  function illuminate(h: F, mu: F, mean: F) {
    const c = h.mul(h.add(2 * R))
    const b = h.add(R).mul(mu).max(c.sqrt().negate())
    const span = b
      .pow2()
      .add(top * (2 * R + top))
      .sub(c)
      .max(0)
      .sqrt()
      .sub(b)
      .max(0)
    const q = vec4(0.125, 0.375, 0.625, 0.875).mul(span)
    // (r^2 - R^2)/(r + R) avoids subtracting two planet-sized radii.
    const delta = q.mul(q.add(b.mul(2))).add(c)
    const z = delta.div(
      delta
        .add(R * R)
        .sqrt()
        .add(R),
    )
    const weight = smoothstep(base, peak, z).mul(smoothstep(peak, top, z).oneMinus())
    return weight.dot(vec4(0.25)).mul(span).mul(mean).negate().exp()
  }
  // Differentiate synthetic detail once on the centre ray, before
  // divergent edge sampling. Long chords use distinct mapped columns.
  function limits(b: F, height: F, end: F) {
    const half = b
      .pow2()
      .sub(height.sub(top).mul(height.add(2 * R + top)))
      .max(0)
      .sqrt()
    const x = b.negate().sub(half).clamp(0, end)
    const y = half.sub(b).clamp(0, end)
    return { x, y }
  }
  function detail(eye: V, dir: V, b: F, h: F, end: F) {
    const { x, y } = limits(b, h, end)
    return weather(advect(normalize(eye.add(dir.mul(x.add(y).mul(0.5)))))).toVar()
  }
  function column(eye: V, dir: V, b: F, h: F, end: F, local: F) {
    const { x, y } = limits(b, h, end)
    const wide = smoothstep(18000, 65000, y.sub(x)).toVar()
    const cos = dir.dot(sun).saturate()
    // The caller already clips the actual subpixel ray to first ground.
    // Deposit into its ordered air cells, never behind the opaque surface.
    return (a: F, z: F, light: (h: F, mu: F) => { beam: V; sky: V }) => {
      const lo = a.max(x),
        hi = z.min(y)
      const tau = float(0).toVar()
      const colour = vec3(0).toVar()
      If(hi.greaterThan(lo).and(clouds.greaterThan(0)), () => {
        const ds = hi.sub(lo).div(4)
        const sum = float(0).toVar()
        Loop(4, ({ i }) => {
          const q = eye.add(dir.mul(lo.add(float(i).add(0.5).mul(ds))))
          const k = coverage(q, local, wide).toVar()
          sum.addAssign(k)
          tau.addAssign(profile(q).mul(k))
        })
        tau.mulAssign(ds)
        const p = eye.add(dir.mul(lo.add(hi).mul(0.5)))
        const n = normalize(p)
        const altitude = p.length().sub(R).clamp(0, top)
        const mu = n.dot(sun)
        const { beam, sky } = light(altitude, mu)
        const direct = illuminate(altitude, mu, sum.mul(0.25))
        const silver = cos.pow(38).mul(0.22)
        const diffuse = mu.max(0).mul(0.145).add(dir.dot(n).negate().mul(0.032)).add(0.054)
        colour.assign(beam.mul(diffuse.add(silver)).mul(direct).add(sky.mul(1.24)))
      })
      return { tau, emission: colour.mul(tau) }
    }
  }
  return { surface, detail, column }
}
