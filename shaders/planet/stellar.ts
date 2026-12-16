import {
  mix,
  mx_noise_float,
  mx_noise_vec3,
  positionLocal,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'

// Orthographic photosphere in solar radii. The amber continuum filter
// and the prominence exposure are illustrative, not a radiance estimate.
export function photosphere() {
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
  const q = n.add(mx_noise_vec3(n.mul(13)).mul(0.034))
  const grain = (k: number) =>
    mx_noise_float(q.mul(k)).mul(smoothstep(0.5, 1.9, pixel.mul(k)).oneMinus())
  // Resolve cooler lanes between convective cells. Fade fine bands to
  // their mean as the projected footprint grows towards the limb.
  const cell = (k: number) =>
    smoothstep(0.012, 0.35, mx_noise_float(q.mul(k)).abs())
      .sub(0.55)
      .mul(smoothstep(0.58, 2.2, pixel.mul(k)).oneMinus())
  const cells = cell(65).mul(0.29).add(cell(186).mul(0.43)).add(cell(410).mul(0.32))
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
  const knot = mx_noise_float(w.mul(7))
  const v = w.add(knot.mul(h).mul(0.11))
  const brush = mx_noise_float(v.mul(36)).add(mx_noise_float(v.mul(127)).mul(0.6))
  const streamer = knot.add(brush.mul(0.63)).add(ray.x.abs()).mul(0.92).exp()
  const corona = h
    .mul(-6.2)
    .exp()
    .mul(streamer)
    .mul(mask.mul(0.096).add(0.011))
    .add(h.mul(-38).exp().mul(0.085))
  const flame = mx_noise_float(vec3(p.mul(44), phase.mul(12).sin())).add(
    mx_noise_float(vec3(p.mul(161), phase.mul(27).sin())).mul(0.52),
  )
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
    .add(loops.mul(flame.add(1.2)))
  const sky = mix(vec3(1, 0.51, 0.21), vec3(0.65, 0.78, 1), mask)
    .mul(corona)
    .add(vec3(1, 0.128, 0.026).mul(rim))
  const outside = smoothstep(-0.5, 0.5, edge.div(r.fwidth().max(0.00001)).sub(mask.mul(1.2)))
  return { phase, mask, color: mix(disk.mul(mask.oneMinus()), sky, outside) }
}
