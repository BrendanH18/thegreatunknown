import { Color, type Node, Vector3 } from 'three/webgpu'
import { dot, float, length, mix, normalize, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import type { Body } from '../../src/core/contracts'
import type { Field } from './detail'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

// The same profile for catalogued and scattered impacts. The illuminated
// wall of an excavation faces inward, opposite to the outside of the rim.
function impact(n: Direction, delta: Direction, radius: Scalar, age: Scalar, footprint: Scalar) {
  const v = delta.div(radius)
  const r = length(v)
  // Attenuate the inner wall and raised rim by the projected footprint.
  // Fall back to mean soil at subpixel radii. Compact support keeps the
  // outer slope within its cell even during the filter transition.
  const blur = footprint.div(radius)
  const wall = smoothstep(0.31, 0.85, r).mul(smoothstep(0.85, 1.06, r).oneMinus())
  const apron = smoothstep(0.953, 1.1, r).mul(smoothstep(1.1, 1.32, r).oneMinus())
  const floor = smoothstep(0.35, 0.87, r).oneMinus()
  const summit = smoothstep(0, 0.31, r).oneMinus()
  const slope = apron.mul(0.192).sub(wall.mul(0.547)).add(summit.mul(1.074))
  const gain = blur.mul(2.55).add(1).reciprocal()
  const tilt = v
    .sub(n.mul(dot(n, v)))
    .mul(slope)
    .mul(gain)
  const dust = apron.mul(0.118).sub(floor.mul(0.213)).add(wall.mul(0.047))
  return vec4(tilt, dust).mul(age)
}

// Intersect 3D cells on the unit sphere. Each bowl fits within its own
// cell, including the apron. Cull entire octaves as the footprint grows.
function strikes(field: Field, p: Direction, n: Direction, k: number, pixel: Scalar) {
  const q = p.mul(k)
  const key = field.cell(q)
  const delta = q.fract().sub(key.xyz.mul(0.28).add(0.36))
  const size = key.w.mul(0.142).add(0.128)
  const opacity = smoothstep(0.31, 1.16, pixel.mul(k).div(size)).oneMinus()
  const age = key.y.mul(0.69).add(0.255).mul(opacity)
  return opacity.greaterThan(0).select(impact(n, delta, size, age, pixel.mul(k)), vec4(0))
}

export function rock(
  body: Body,
  n: Direction,
  sun: Direction,
  mu: Scalar,
  view: Direction,
  field: Field,
) {
  const facing = dot(n, view).saturate()
  const moon = body.id === 'moon'
  const mars = body.id === 'mars'
  const ice = body.kind === 'ice'
  const p = n.add(uniform(new Vector3((body.radius % 271) / 17, (body.radius % 229) / 31, 0.16)))
  const pixel = length(n.fwidth())
  const fade = (k: number) => smoothstep(0.36, 1.51, pixel.mul(k)).oneMinus()
  const warp = field.noise(p.mul(4.7)).xyz
  const q = p.add(warp.mul(0.029)).add(field.noise(p.mul(17.3)).xyz.mul(0.009))
  const fine = q.add(field.noise(q.mul(71)).xyz.mul(0.0037))
  // Three channels carry unresolved rock normals, the fourth its colour.
  // Sample them in the body frame rather than differentiating height over
  // a changing pixel quad. This remains stationary under one-pixel pans.
  // The rows (6, 3, −2) / 7 and their cyclic permutations are orthonormal.
  // Rotate alternate lunar bands without stretching fine grain into streaks.
  const lunarFrame = p
    .mul(6 / 7)
    .add(p.yzx.mul(3 / 7))
    .sub(p.zxy.mul(2 / 7))
  const band = (k: number) => {
    const opacity = fade(k)
    const cell = k > 64 ? fine : q
    let plane = cell
    if (moon && k >= 19) plane = k === 46 || k === 323 ? lunarFrame : p
    else if (k > 100) plane = cell.add(cell.yzx.mul(0.34)).sub(cell.zxy.mul(0.32))
    return opacity.greaterThan(0).select(field.noise(plane.mul(k)).mul(opacity), vec4(0))
  }
  const mediumBand = band(19),
    ridgeBand = band(46),
    grainBand = band(121),
    gritBand = band(323)
  const medium = mediumBand.w,
    ridges = ridgeBand.w,
    grains = grainBand.w,
    grit = gritBand.w
  const rough = moon
    ? ridges.mul(0.49).add(grains.mul(0.48)).add(grit.mul(0.51)).add(band(683).w.mul(0.31))
    : ridges.mul(0.64).add(grains.mul(0.66)).add(grit.mul(0.63))
  const soil = band(3.6).w.add(band(9).w.mul(0.62)).add(medium.mul(0.39)).add(rough.mul(0.25))
  const gritTilt = mediumBand.xyz
    .mul(0.029)
    .add(ridgeBand.xyz.mul(0.044))
    .add(grainBand.xyz.mul(0.081))
    .add(gritBand.xyz.mul(0.094))
  const base = uniform(new Color(body.color)).rgb
  let albedo = base.mul(soil.mul(0.42).add(rough.mul(0.19)).add(0.94))
  let strength: Scalar = float(1)
  let relief: Direction = vec3(0)
  let emission: Direction = vec3(0)
  let bowls: Node<'vec4'> = vec4(0)
  let cratered = true
  if (moon) {
    // Approximate basalt basins on the near side. Impacts and highlands
    // are deliberately suppressed over the smoother, flooded plains.
    const basin = (x: number, y: number, z: number, r: number) =>
      length(n.sub(vec3(x, y, z))).sub(r)
    const d = basin(0.55, -0.79, 0.28, 0.36)
      .min(basin(0.75, -0.595, 0.278, 0.269))
      .min(basin(0.76, -0.644, 0.004, 0.236))
      .min(basin(0.81, -0.57, -0.091, 0.161))
      .min(basin(0.855, -0.45, -0.247, 0.131))
      .min(basin(0.976, -0.205, 0.005, 0.12))
      .min(basin(0.98, 0.056, 0.126, 0.109))
      .min(basin(0.557, -0.245, 0.791, 0.143))
      .min(basin(0.49, 0.018, 0.873, 0.08))
      .min(basin(0.82, -0.22, 0.53, 0.315))
      .min(basin(0.84, 0.28, 0.47, 0.19))
      .min(basin(0.85, 0.51, 0.14, 0.235))
      .min(basin(0.62, 0.77, -0.14, 0.173))
      .min(basin(0.49, 0.82, 0.296, 0.145))
      .min(basin(0.79, 0.56, -0.258, 0.14))
      .min(basin(0.897, -0.256, -0.37, 0.185))
      .min(basin(0.708, -0.58, -0.41, 0.13))
    const high = smoothstep(-0.085, 0.066, d.add(soil.mul(0.101)).add(rough.mul(0.026)))
    strength = high.mul(0.78).add(0.22)
    albedo = mix(vec3(0.146, 0.148, 0.151), base.mul(vec3(0.945, 0.942, 0.937)), high).mul(
      soil.mul(0.268).add(rough.mul(0.24)).add(0.863),
    )
    function rays(origin: Direction, radius: number, size: number) {
      const offset = n.sub(normalize(origin))
      const d = length(offset)
      const direction = offset.div(d.max(0.0001))
      const plume = field.noise(direction.mul(12)).w
      const thread = field.noise(direction.mul(39)).w
      const streak = plume.add(thread.mul(0.47)).max(0).pow2().mul(0.318).add(0.018)
      const ray = streak.mul(d.mul(-size).exp()).add(d.mul(-23).exp().mul(0.61))
      albedo = albedo.add(ray.mul(rough.mul(0.56).add(1)).mul(fade(37)))
      bowls = bowls.add(impact(n, offset, float(radius), fade(38), pixel))
    }
    rays(vec3(0.718, -0.14, -0.68), 0.0245, 3.4)
    rays(vec3(0.922, -0.337, 0.16), 0.0267, 7.6)
  } else if (mars) {
    const cap = smoothstep(0.954, 0.972, n.z.abs().add(rough.mul(0.013)).add(soil.mul(0.029)))
    const basalt = smoothstep(-0.6, 0.5, soil.add(n.z.mul(0.36)))
    const channel = n.z.add(0.189).add(n.x.mul(0.052)).add(medium.mul(0.037)).add(rough.mul(0.017))
    const fork = channel.sub(0.061).add(n.x.mul(0.117))
    const cutoff = smoothstep(0.18, 0.62, n.x.sub(0.31).abs())
      .oneMinus()
      .mul(n.y.negate().saturate())
    const valley = channel.abs().min(fork.abs().mul(1.51))
    const cleft = smoothstep(0.003, 0.033, valley).oneMinus().mul(cutoff)
    relief = vec3(0, 0, channel.mul(67).clamp(-1, 1).mul(cleft).negate())
    // Broad volcanic plateau, shield and inset summit caldera.
    const centre = normalize(vec3(-0.601, -0.736, 0.318))
    const r = length(n.sub(centre)).add(rough.mul(0.007))
    const flank = smoothstep(0.006, 0.081, r).oneMinus()
    const mountain = flank.sub(smoothstep(0.005, 0.017, r).oneMinus().mul(0.42))
    relief = relief.add(
      n.sub(centre).mul(flank.mul(8.26).sub(smoothstep(0.004, 0.018, r).oneMinus().mul(39))),
    )
    const dust = warp.x.add(soil.mul(0.46)).add(mountain)
    albedo = mix(vec3(0.151, 0.066, 0.047), vec3(0.893, 0.31, 0.135), basalt)
      .mul(rough.mul(0.216).add(0.915))
      .mul(cleft.mul(0.59).oneMinus())
    albedo = mix(albedo, vec3(0.966, 0.568, 0.312), smoothstep(0.14, 1.17, dust).mul(0.48))
    albedo = mix(albedo, vec3(1.18, 1.13, 1.04), cap)
    strength = float(0.43)
  } else if (body.kind === 'volcanic') {
    // Sulphur frost, recent red deposits and dark vents on Io.
    const deposit = field.noise(q.mul(10)).y.add(rough.mul(0.183))
    const ash = field.noise(q.mul(29)).z.add(soil.mul(0.25))
    const vents = smoothstep(0.73, 1.036, ash.add(rough.mul(0.23)).abs())
    const sulphur = mix(
      vec3(0.74, 0.43, 0.084),
      vec3(1.15, 0.956, 0.728),
      smoothstep(-0.38, 0.69, soil),
    )
    const hue = smoothstep(0.28, 0.93, deposit.add(n.z.abs().mul(0.43)))
    albedo = mix(sulphur, vec3(0.662, 0.142, 0.042), hue).mul(rough.mul(0.22).add(0.94))
    albedo = mix(albedo, vec3(0.04, 0.026, 0.012), vents)
    cratered = false
  } else if (body.kind === 'ocean') {
    const coast = smoothstep(0.39, 0.51, soil)
    const shoal = smoothstep(0.15, 0.44, soil)
    const sea = mix(vec3(0.008, 0.048, 0.126), vec3(0.026, 0.32, 0.37), shoal)
    albedo = mix(sea, albedo, coast)
    strength = coast.mul(0.48)
    cratered = false
  } else if (body.kind === 'lava') {
    const hot = smoothstep(0.06, 0.42, soil).mul(
      smoothstep(0.01, 0.089, medium.add(rough.mul(0.17)).abs()).oneMinus(),
    )
    emission = vec3(hot.mul(2.6), hot.pow(3).mul(0.46), hot.pow(6).mul(0.056))
    albedo = vec3(0.13, 0.075, 0.058).mul(rough.mul(0.4).add(0.71))
    strength = float(0.7)
    cratered = false
  } else if (ice) {
    if (body.id === 'europa' || body.id === 'enceladus') {
      const europa = body.id === 'europa'
      const fissures = (axis: Direction, scale: number, width: number) => {
        const offset = field.noise(n.mul(2.84).add(axis)).x
        const arc = dot(n, axis)
          .add(offset.mul(0.26))
          .add(warp.x.mul(0.044))
          .add(medium.mul(0.0027))
          .add(rough.mul(0.0014))
        const path = arc.mul(scale).sin().abs()
        const cracks = smoothstep(width * 0.34, width, path).oneMinus()
        const margin = smoothstep(width * 0.72, width * 1.8, path).oneMinus()
        const fault = margin.sub(cracks.mul(0.22)).mul(0.8)
        const broken = smoothstep(-0.52, 0.34, field.noise(q.mul(scale * 0.14)).y)
        return fault.mul(broken).mul(fade(scale * 2.6))
      }
      const fault = fissures(vec3(0.37, 0.16, 0.67), 55, 0.116)
        .add(fissures(vec3(-0.54, 0.84, 0.29), 46, 0.129))
        .add(fissures(vec3(0.31, -0.34, -0.62), 34, 0.112))
        .saturate()
      const frost = europa ? vec3(0.848, 0.771, 0.645) : vec3(0.951, 1, 1.14)
      const chaos = europa ? vec3(0.35, 0.177, 0.093) : vec3(0.53, 0.677, 0.75)
      const bed = mix(chaos, frost, smoothstep(-0.924, 0.42, soil))
      albedo = mix(bed, europa ? vec3(0.282, 0.111, 0.064) : vec3(0.222, 0.48, 0.61), fault).mul(
        rough.mul(0.116).add(1),
      )
      cratered = !europa
      strength = float(europa ? 0.25 : 0.48)
    }
    if (body.id === 'pluto') {
      const lobe = length(vec3(n.y.abs().sub(0.158), n.z.sub(0.15), n.x.sub(0.96)))
      const plain = smoothstep(
        0.17,
        0.354,
        lobe.add(n.y.abs().mul(n.z.negate().max(0)).mul(4)).add(soil.mul(0.139)),
      ).oneMinus()
      albedo = mix(
        albedo.mul(vec3(0.85, 0.62, 0.53)),
        vec3(0.85, 0.732, 0.67).mul(rough.mul(0.094).add(1)),
        plain,
      )
    }
    if (body.id === 'iapetus')
      albedo = albedo.mul(smoothstep(-0.19, 0.12, n.y.add(soil.mul(0.33))).add(0.14))
  }

  if (body.id === 'mimas') {
    const r = length(n.sub(vec3(0.915, -0.4, -0.06)))
    const wall = smoothstep(0.04, 0.15, r).mul(smoothstep(0.15, 0.24, r).oneMinus())
    const east = vec3(0.4, 0.915, 0)
    relief = east
      .mul(dot(n, east))
      .add(vec3(0, 0, n.z.add(0.06)))
      .mul(wall.mul(-6.2))
    albedo = albedo.mul(smoothstep(0.13, 0.21, r).mul(0.35).add(0.65))
  }

  if (cratered) {
    const centre = p
      .add(warp.mul(moon ? 0.006 : 0.028))
      .add(n.yzx.mul(0.072))
      .sub(n.zxy.mul(0.067))
    for (const scale of [4.5, 6.3, 8.4, 11.8, 15.6, 22.3, 31, 47, 84, 151])
      bowls = bowls.add(strikes(field, centre, n, scale, pixel))
  }
  // Let lit lunar crater walls affect both incidence and projected area.
  // Fade the extra slope at the terminator and keep the limb denominator
  // stable where an individual wall can turn away from the camera.
  const highSun = smoothstep(0.08, 0.71, mu)
  const reliefTilt = moon
    ? bowls.xyz.mul(highSun.mul(0.54).add(1)).add(gritTilt.mul(0.71))
    : bowls.xyz.add(gritTilt)
  const tilt = reliefTilt.mul(strength).add(relief)
  const surface = normalize(n.add(tilt))
  const normalLight = dot(surface, sun)
  const incidence = normalLight.add(normalLight.pow2().add(0.00049).sqrt()).mul(0.5)
  // A Lommel–Seeliger term keeps a full airless disc luminous to its
  // edge, while opposing walls still emerge in raking light.
  const projected = moon
    ? mix(
        facing,
        dot(surface, view).saturate(),
        highSun.mul(smoothstep(0.12, 0.53, facing)).mul(0.64),
      )
    : facing
  const lunar = incidence.mul(2).div(projected.add(incidence).max(0.18)).min(1.19)
  const reflectance = mix(incidence, lunar, float(moon ? 0.83 : mars ? 0.22 : 0.45))
  const daylight = reflectance.mul(smoothstep(-0.033, 0.08, mu))
  if (ice || body.kind === 'ocean') {
    const bounce = dot(surface, sun).mul(2).mul(dot(surface, view)).sub(dot(view, sun)).saturate()
    const sheen = bounce.pow(ice ? 14 : 90).mul(facing.oneMinus().pow(3).add(0.05))
    emission = emission.add(
      vec3(0.68, 0.84, 0.97)
        .mul(sheen)
        .mul(ice ? 0.74 : 2.8)
        .mul(smoothstep(0, 0.18, mu)),
    )
  }
  const ejecta = moon
    ? bowls.w
        .mul(1.46)
        .add(bowls.w.max(0).mul(rough.mul(0.58).add(0.76)))
        .max(-0.64)
    : bowls.w
  return albedo.mul(ejecta.mul(strength).add(1)).mul(daylight.add(0.004)).add(emission)
}
