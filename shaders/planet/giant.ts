import type { Node } from 'three/webgpu'
import { color, float, mix, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import type { circulation } from '../../src/planet/giant'
import type { Field } from './detail'

type F = Node<'float'>
type V = Node<'vec3'>
function rotate(p: Node<'vec2'>, a: F) {
  const c = a.cos(),
    s = a.sin()
  return vec2(c.mul(p.x).sub(s.mul(p.y)), s.mul(p.x).add(c.mul(p.y)))
}

// Inverse advection on the unit sphere. Cross-fade two independently
// moving fields across jets to avoid ever-growing shear at large epochs.
export function weather(p: ReturnType<typeof circulation>, n: V, tint: number, volume: Field) {
  const noise = (p: V) => volume.noise(p).w
  const bendField = (p: V) => volume.noise(p).xyz
  const phase = uniform(0)
  const equator = uniform(0),
    flank = uniform(0),
    storm = uniform(0),
    curl = uniform(0),
    detail = uniform(0)
  const { j, s, ice, neptune, seed } = p
  const z = n.z,
    lat = z.abs()
  const pixel = n.fwidth().length()
  const fade = (k: number) => smoothstep(0.47, 1.7, pixel.mul(k)).oneMinus()
  const stripe = (h: F, k: number) =>
    h
      .mul(k)
      .sin()
      .mul(fade(k * 0.26))
  const base = color(tint).rgb
  const slate = Math.sin(seed * 2) > 0
  const light = j
    ? vec3(0.89, 0.735, 0.556)
    : s
      ? vec3(1, 0.816, 0.506)
      : ice
        ? neptune
          ? vec3(0.31, 0.568, 0.95)
          : vec3(0.5, 0.855, 0.882)
        : mix(base, vec3(0.65, 0.77, 0.94), float(slate ? 0.88 : 0.15))
  const dark = j
    ? vec3(0.224, 0.073, 0.033)
    : s
      ? vec3(0.435, 0.277, 0.145)
      : ice
        ? neptune
          ? vec3(0.038, 0.126, 0.365)
          : vec3(0.155, 0.426, 0.523)
        : slate
          ? vec3(0.054, 0.092, 0.186)
          : base.mul(vec3(0.54, 0.331, 0.284))
  const band = (h: F) => {
    const d = h.abs()
    const phase = h
      .mul(p.spacing)
      .add(h.mul(9).sin().mul(0.71))
      .add(seed * 0.07)
    const wide = phase.cos().mul(fade(p.spacing * 0.24))
    const zone = smoothstep(0.086, 0.17, d).mul(smoothstep(0.267, 0.334, d).oneMinus())
    const belt = j
      ? zone.mul(0.68).add(d.mul(0.69)).sub(wide.mul(0.137)).add(0.053)
      : s
        ? d.mul(0.56).add(0.15).sub(wide.mul(0.124))
        : ice
          ? smoothstep(0.54, 0.86, d).mul(-0.42).add(0.64).sub(wide.mul(0.043))
          : wide.mul(-0.31).add(0.34).add(d.mul(0.36))
    return mix(light, dark, belt.saturate())
  }
  const far = band(z)
  // Local east and north at a drifting storm centre. Gate the tangent
  // projection on the near hemisphere so there's no antipodal twin.
  const local = rotate(n.xy, storm.negate())
  const sl = Math.sin(p.latitude),
    cl = Math.cos(p.latitude)
  const xy = vec2(local.y, z.mul(cl).sub(local.x.mul(sl)).mul(p.aspect)).div(p.width)
  const radial = xy.length()
  const weight = radial
    .pow2()
    .mul(-0.35)
    .exp()
    .mul(smoothstep(0.3, 0.8, local.x.mul(cl).add(z.mul(sl))))
  const bend = xy.y.mul(weight).mul((-0.93 * p.width) / p.aspect)
  const h = z.add(bend).add(xy.x.mul(weight).mul(0.12 * p.width))
  const alternating = h.mul(p.spacing).add(h.mul(9).sin().mul(0.71)).cos()
  const belt = ice
    ? smoothstep(0.18, 0.52, lat)
    : s
      ? smoothstep(0.22, 0.45, lat)
      : smoothstep(-0.55, 0.55, alternating.negate())
  const field = (jet: F, offset: number) => {
    const q = vec3(rotate(n.xy, jet.negate()), h.mul(1.8).add(phase.sin().mul(0.04))).add(
      seed + offset,
    )
    const c = bendField(q.mul(7.3)).mul(0.043)
    const w = q.add(c)
    const f = w.add(bendField(w.mul(21)).mul(0.014))
    const cloud = f.mul(vec3(1, 1, 2.1))
    const octave = (k: number, strength: number) => {
      const visibility = fade(k * 2.4)
      return visibility
        .greaterThan(0)
        .select(noise(cloud.mul(k)).mul(strength).mul(visibility), float(0))
    }
    return octave(13, 1).add(octave(37, 0.59)).add(octave(94, 0.38)).add(octave(246, 0.22))
  }
  const eddy = mix(field(equator, 0), field(flank, 4), belt)
  // Turbulence wraps around the storm, with narrow wind-swept
  // filaments approaching the poles. Longitudinal detail advects at
  // equatorial and high-latitude speeds without stretching the texture.
  const roil = smoothstep(0.31, 0.81, lat).oneMinus()
  const y = h.add(eddy.mul(roil.mul(j ? 0.014 : 0.0045).add(j ? 0.009 : s ? 0.003 : 0.002)))
  const narrow = h.add(eddy.mul(roil.mul(0.0022).add(0.0027)))
  const jet = vec3(rotate(n.xy, flank.negate()), narrow.mul(7))
  const mist = noise(jet.mul(17))
    .mul(fade(103))
    .add(noise(jet.mul(34)).mul(0.66).mul(fade(201)))
    .add(noise(jet.mul(82)).mul(0.44).mul(fade(489)))
  const thread = stripe(narrow, 95)
    .add(stripe(narrow, 193).mul(0.51))
    .add(stripe(narrow, 386).mul(0.33))
    .add(stripe(narrow, 791).mul(0.16))
  const streak = thread
    .mul(ice ? 0.022 : s ? 0.044 : 0.071)
    .add(mist.mul(ice ? 0.052 : s ? 0.098 : 0.155))
    .add(eddy.mul(ice ? 0.088 : s ? 0.12 : 0.303).mul(roil.mul(0.45).add(0.55)))
  let deck = band(y).mul(streak.add(1))
  if (s) {
    // Sixth harmonic of azimuth without a branch cut or polar singularity.
    const r = n.xy.length()
    const v = n.xy.div(r.max(0.12))
    const triple = v.x.mul(v.x.pow2().mul(4).sub(3))
    const edge = r.add(triple.pow2().mul(0.022)).add(eddy.mul(0.006))
    const pole = smoothstep(0.211, 0.294, edge)
      .oneMinus()
      .mul(smoothstep(0.85, 0.93, z))
    const eye = smoothstep(0.01, 0.072, r.add(eddy.mul(0.013)))
    deck = mix(
      deck,
      vec3(0.145, 0.261, 0.243).mul(streak.add(1)).mul(eye.mul(0.9).add(0.1)),
      pole.mul(0.663),
    )
  }
  if (j) {
    const train = rotate(n.xy, equator.negate())
    for (const [x, y, size] of [
      [0.11, -0.547, 0.031],
      [0.26, -0.52, 0.019],
      [-0.07, -0.533, 0.026],
      [-0.58, 0.478, 0.044],
    ] as const) {
      const dist = vec2(train.y.sub(x), z.sub(y).mul(1.28)).length().div(size).add(eddy.mul(0.27))
      const edge = smoothstep(0.74, 1.57, dist)
        .oneMinus()
        .mul(smoothstep(0.32, 0.56, train.x))
        .mul(fade(1 / size))
      const texture = eddy.mul(0.26).add(thread.mul(0.078)).add(1)
      const cloud = mix(
        vec3(1.12, 1.014, 0.82).mul(texture),
        deck.mul(0.64),
        smoothstep(0.32, 1.23, dist),
      )
      deck = mix(deck, cloud, edge.mul(0.84))
    }
  }
  // The long-lived vortex winds fine ripples into curved filaments.
  const orbit = rotate(xy, radial.mul(j ? 1.77 : ice ? 0.94 : 1.64).sub(curl))
  const swirl = orbit.add(bendField(vec3(orbit.mul(3), seed)).xy.mul(0.106))
  const plume = noise(vec3(swirl.mul(3.5), seed))
    .add(
      noise(vec3(swirl.mul(13), seed))
        .mul(fade(15 / p.width))
        .mul(0.56),
    )
    .add(
      noise(vec3(swirl.mul(43), seed))
        .mul(fade(56 / p.width))
        .mul(0.32),
    )
  const rim = radial.add(plume.mul(j ? 0.084 : 0.138)).add(eddy.mul(0.117))
  const core = j ? vec3(0.723, 0.217, 0.117) : ice ? dark.mul(0.79) : dark
  const outbreak = s || (!j && !ice && !slate)
  const spiral = (
    outbreak
      ? mix(deck, light.mul(1.41), smoothstep(0.09, 1.5, rim.add(eddy.mul(0.36))).oneMinus())
      : mix(core, light.mul(1.26), smoothstep(0.68, 1.12, rim))
  ).mul(
    plume
      .mul(j ? 0.351 : 0.437)
      .add(eddy.mul(0.157))
      .add(1)
      .max(0.34),
  )
  if (outbreak || ice) {
    const tail = vec2(xy.x.add(1.8).mul(0.34), xy.y.add(0.64).add(eddy.mul(0.72))).length()
    const mist = smoothstep(0.06, 1.14, tail)
      .oneMinus()
      .mul(smoothstep(0.35, 0.64, local.x))
      .mul(fade(1 / p.width))
    deck = mix(deck, light.mul(1.21), mist.mul(0.64))
  }
  const vortex = smoothstep(1.07, 1.52, rim)
    .oneMinus()
    .mul(smoothstep(0.09, 0.23, weight))
    .mul(fade(1 / p.width))
  const anvil = smoothstep(0.58, 0.976, eddy.add(mist.mul(0.33)))
    .mul(ice ? 0.35 : s ? 0.19 : 0.32)
    .mul(roil.mul(0.52).add(0.48))
  const visible = smoothstep(0.018, 0.108, pixel).oneMinus().mul(detail)
  const active = mix(mix(deck, light.mul(1.25), anvil), spiral, vortex)
  const near = visible.greaterThan(0).select(mix(far, active, visible), far)
  return {
    near,
    far,
    detail,
    storm,
    phase,
    update(time: number, pixels?: number) {
      const turn = Math.PI * 2
      // Reduce in double precision before uploading. No accumulated clock.
      phase.value = (time * p.reference) % turn
      equator.value = (time * p.equator) % turn
      flank.value = (time * p.flank) % turn
      storm.value = (p.longitude + ((time * p.drift) % turn)) % turn
      curl.value = (time * p.curl) % turn
      const a = pixels === undefined ? 1 : Math.min(1, Math.max(0, (pixels - 56) / 110))
      detail.value = a * a * (3 - 2 * a)
    },
  }
}
