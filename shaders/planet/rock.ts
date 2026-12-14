import { Color, type Node, Vector3 } from 'three/webgpu'
import {
  dot,
  float,
  length,
  mix,
  mx_cell_noise_vec3,
  mx_noise_float,
  mx_noise_vec3,
  normalize,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl'
import type { Body } from '../../src/core/contracts'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

// A field of excavated bowls, raised rims and ejecta, in Cartesian cells.
// Each impact fits inside its cell. Slicing the field with the unit sphere
// varies apparent radii and leaves neither a UV seam nor polar stretching.
function strikes(p: Direction, n: Direction, scale: number, pixel: Scalar) {
  const q = p.mul(scale)
  const key = mx_cell_noise_vec3(q)
  const delta = q.fract().sub(key.mul(0.46).add(0.27))
  const r = length(delta).mul(4)
  const edge = r.sub(0.71)
  const apron = smoothstep(0, 0.28, edge.abs()).oneMinus()
  const floor = smoothstep(0.32, 0.76, r).oneMinus()
  const weight = smoothstep(0.045, 0.24, pixel.mul(scale)).oneMinus().mul(key.x.mul(0.7).add(0.3))
  const slope = apron.mul(edge.mul(10).clamp(-1, 1).mul(0.47)).sub(floor.mul(r).mul(0.72))
  const tangent = delta.sub(n.mul(dot(n, delta)))
  return {
    tilt: tangent.mul(slope.mul(weight).mul(5)),
    dust: apron.mul(0.37).sub(floor.mul(0.24)).mul(weight),
  }
}

export function rock(body: Body, n: Direction, sun: Direction, mu: Scalar) {
  const moon = body.id === 'moon'
  const mars = body.id === 'mars'
  const ice = body.kind === 'ice'
  const p = n.add(uniform(new Vector3((body.radius % 271) / 17, (body.radius % 229) / 31, 0.16)))
  const pixel = length(n.fwidth())
  const grain = (scale: number) =>
    mx_noise_float(p.mul(scale)).mul(smoothstep(0.32, 1.5, pixel.mul(scale)).oneMinus())
  const rough = grain(41).add(grain(103).mul(0.66)).add(grain(321).mul(0.55))
  const soil = grain(3.6).add(grain(11).mul(0.57)).add(rough.mul(0.33))
  const base = uniform(new Color(body.color)).rgb
  let albedo = base.mul(soil.mul(0.53).add(rough.mul(0.18)).add(0.89))
  let strength: Scalar = float(1)
  let relief: Direction = vec3(0)
  if (moon) {
    // Stylized near-side maria clustered north of the equator.
    const basin = (x: number, y: number, z: number, radius: number) =>
      length(n.sub(vec3(x, y, z))).sub(radius)
    const d = basin(0.75, -0.47, 0.46, 0.38)
      .min(basin(0.62, -0.77, 0.09, 0.29))
      .min(basin(0.83, 0.37, 0.43, 0.21))
      .min(basin(0.83, 0.54, 0.11, 0.24))
      .min(basin(0.52, 0.82, 0.29, 0.13))
      .min(basin(0.93, -0.24, -0.33, 0.19))
    const high = smoothstep(-0.055, 0.044, d.add(soil.mul(0.17)))
    strength = high.mul(0.8).add(0.2)
    albedo = albedo.mul(mix(vec3(0.32, 0.33, 0.36), vec3(1.04, 1, 0.94), high))
    // A bright rayed impact in the southern highlands.
    const v = n.sub(vec3(0.709, -0.14, -0.691))
    const rays = mx_noise_float(normalize(v).mul(27)).max(0).pow(3)
    albedo = albedo.add(rays.mul(length(v).mul(-4).exp()).mul(1.6))
  } else if (mars) {
    const cap = smoothstep(0.952, 0.976, n.z.abs().add(rough.mul(0.014)).add(soil.mul(0.027)))
    const basalt = smoothstep(-0.71, 0.45, soil.add(n.z.mul(0.24)))
    const channel = n.z
      .add(0.17)
      .add(n.x.mul(0.059))
      .add(rough.mul(0.023))
      .add(grain(10).mul(0.045))
    const fork = channel.add(0.039).add(n.x.mul(0.078))
    const valley = channel.abs().min(fork.abs().mul(1.6)).add(n.x.abs().pow(4).mul(0.22))
    const cleft = smoothstep(0.002, 0.032, valley).oneMinus().mul(n.y.negate().saturate())
    relief = vec3(0, 0, channel.mul(72).clamp(-1, 1).mul(cleft).negate())
    albedo = mix(vec3(0.23, 0.086, 0.048), vec3(0.88, 0.26, 0.105), basalt)
      .mul(rough.mul(0.23).add(0.94))
      .mul(cleft.mul(0.62).oneMinus())
    albedo = mix(albedo, vec3(1.18, 1.13, 1.04), cap)
    strength = float(0.38)
  } else if (body.kind === 'volcanic') {
    const vent = smoothstep(-0.85, -0.56, soil)
    albedo = mix(vec3(0.032, 0.012, 0.004), albedo, vent)
  } else if (ice) {
    if (body.id === 'europa' || body.id === 'enceladus') {
      // Intersecting arcuate fractures and disrupted patches of young ice.
      const crack = (axis: Direction, spacing: number) => {
        const trace = dot(p, axis).add(grain(3).mul(0.089)).add(rough.mul(0.008)).mul(spacing).sin()
        return smoothstep(0.01, 0.145, trace.abs())
          .oneMinus()
          .mul(smoothstep(-0.49, 0.33, grain(spacing * 0.22)))
      }
      const fault = crack(vec3(0.49, 0.31, 0.77), 21)
        .add(crack(vec3(-0.4, 0.8, 0.27), 39))
        .add(crack(vec3(0.09, 0.14, -0.98), 30))
        .mul(smoothstep(0.001, 0.013, pixel).oneMinus())
        .saturate()
      const europa = body.id === 'europa'
      albedo = albedo.mul(
        mix(vec3(1), europa ? vec3(0.61, 0.29, 0.18) : vec3(0.58, 0.76, 0.83), fault),
      )
      strength = float(europa ? 0.14 : 0.48)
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
  let tilt: Direction = mx_noise_vec3(p.mul(145))
    .mul(smoothstep(0.002, 0.009, pixel).oneMinus())
    .mul(0.22)
  let dust: Scalar = float(0)
  for (const f of [3.8, 8.3, 14, 23, 39, 89]) {
    const impact = strikes(p, n, f, pixel)
    tilt = tilt.add(impact.tilt)
    dust = dust.add(impact.dust)
  }
  const incidence = dot(normalize(n.add(tilt.mul(strength)).add(relief)), sun).max(0)
  const daylight = incidence.mul(smoothstep(-0.038, 0.071, mu))
  return albedo.mul(dust.mul(strength).add(1)).mul(daylight.add(0.006))
}
