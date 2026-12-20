import { mix, positionLocal, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import { granulation, type Field } from './detail'

// Orthographic photosphere in solar radii. The amber continuum filter
// and the prominence exposure are illustrative, not a radiance estimate.
export function photosphere(field: Field) {
  const phase = uniform(0)
  const mask = uniform(0)
  const p = positionLocal.xy
  const r = p.length()
  const edge = r.sub(1)
  const h = edge.max(0)
  const mu = r.pow2().oneMinus().max(0).sqrt()
  const c = phase.cos(),
    s = phase.sin()
  const n = vec3(p.x.mul(c).sub(mu.mul(s)), p.y, p.x.mul(s).add(mu.mul(c)))
  const pixel = n.fwidth().length()
  const q = n.add(field.noise(n.mul(13)).xyz.mul(0.019))
  const grain = (k: number) =>
    field.noise(q.mul(k)).w.mul(smoothstep(0.5, 1.9, pixel.mul(k)).oneMinus())
  const cells = granulation(field, q, pixel)
  const turbulence = grain(9).add(grain(28).mul(0.55))
  const active = q
    .sub(vec3(-0.43, 0.28, 0.86))
    .length()
    .min(
      q
        .sub(vec3(-0.35, 0.25, 0.9))
        .length()
        .mul(1.8),
    )
    .min(
      q
        .sub(vec3(0.57, -0.33, 0.75))
        .length()
        .mul(1.42),
    )
    .add(grain(85).mul(0.014))
  const spot = smoothstep(0.012, 0.033, active)
    .mul(0.53)
    .add(smoothstep(0.034, 0.065, active).mul(0.43))
    .add(0.04)
  const glow = active.mul(-9).exp().mul(0.8)
  const heat = mu
    .mul(0.62)
    .add(0.38)
    .mul(spot)
    .mul(cells.add(turbulence.mul(0.24)).add(glow).add(1.03))
  const disk = vec3(1.26, 0.49, 0.105)
    .mul(heat)
    .mul(vec3(1, heat, heat.pow2()))

  // Stretch turbulence along rays, with broad equatorial streamers
  // and narrow polar brushes. Work in Cartesian coordinates at the seam.
  const ray = p.div(r.max(0.01))
  const w = vec3(ray, h.mul(0.64).sub(phase.sin().mul(0.24)))
  const knot = field.noise(w.mul(7)).w
  const v = w.add(knot.mul(h).mul(0.11))
  const brush = field.noise(v.mul(36)).w.add(field.noise(v.mul(127)).w.mul(0.6))
  const streamer = knot.add(brush.mul(0.63)).add(ray.x.abs()).mul(0.92).exp()
  const corona = h
    .mul(-6.2)
    .exp()
    .mul(streamer)
    .mul(mask.mul(0.096).add(0.011))
    .add(h.mul(-38).exp().mul(0.085))
  const flame = field
    .noise(vec3(p.mul(44), phase.mul(12).sin()))
    .w.add(field.noise(vec3(p.mul(161), phase.mul(27).sin())).w.mul(0.52))
  const arch = (angle: number, width: number, height: number) => {
    const dir = vec2(Math.cos(angle), Math.sin(angle))
    const x = p.dot(vec2(dir.y.negate(), dir.x)).add(h.mul(0.3))
    const y = p.dot(dir).sub(1)
    const d = vec2(x.div(width), y.div(height)).length().add(flame.mul(0.08))
    return d.sub(1).abs().mul(-16).exp().add(d.sub(0.81).abs().mul(-8).exp().mul(0.45))
  }
  const loops = arch(0.47, 0.096, 0.144)
    .add(arch(2.73, 0.046, 0.07))
    .add(arch(-2.32, 0.09, 0.055))
  const rim = h
    .mul(-136)
    .add(flame.mul(1.5))
    .exp()
    .add(loops.mul(flame.add(1.2).max(0.12)))
  const sky = mix(vec3(1, 0.51, 0.21), vec3(0.65, 0.78, 1), mask)
    .mul(corona)
    .add(vec3(1, 0.128, 0.026).mul(rim))
  const outside = smoothstep(-0.5, 0.5, edge.div(r.fwidth().max(0.00001)).sub(mask.mul(1.2)))
  // Most of the instrument is empty sky. Sample the body only where the
  // photosphere is exposed and the corona only beyond its inner edge.
  const discWeight = outside.oneMinus().mul(mask.oneMinus())
  const continuum = discWeight.greaterThan(0).select(disk.mul(discWeight), vec3(0))
  const atmosphere = outside.greaterThan(0).select(sky.mul(outside), vec3(0))
  return { phase, mask, color: continuum.add(atmosphere) }
}
