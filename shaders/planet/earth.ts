import { MeshBasicNodeMaterial, type Node, type Texture } from 'three/webgpu'
import {
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  reflect,
  smoothstep,
  sqrt,
  uniform,
  vec3,
} from 'three/tsl'
import { cloudMotion } from './cloudMotion'
import { airLight, dawnLight, limbFootprint, nightGlow, scatter } from './earthAir'
import { columnLight, orbitWeather, type OrbitTables } from './earthBake'
import { cloudCover, grain, project } from './earthSampling'
export { limb } from './earthAir'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

// Intersect a ray leaving the surface with a concentric deck. Rationalized
// positive root remains well conditioned at noon. All distances in radii.
function deck(n: Direction, ray: Direction, height: number) {
  const mu = dot(n, ray).max(0)
  const rise = height * (height + 2)
  return normalize(n.add(ray.mul(float(rise).div(sqrt(mu.mul(mu).add(rise)).add(mu)))))
}

function surfaceLight(
  n: Direction,
  v: Direction,
  sun: Direction,
  radius: number,
  day: Texture,
  lights: Texture,
) {
  const mu = dot(n, sun)
  const facing = dot(n, v).saturate()
  const noon = smoothstep(-0.035, 0.13, mu)
  // The BMNG base ocean is almost uniformly dark blue. Reject bright ice
  // and terrain before applying a two-lobe glint to this approximate mask.
  const sample = project(n)
  const albedo = sample.surface(day, smoothstep(-0.08, 0.17, mu)).rgb
  const sea = smoothstep(0.001, 0.004, albedo.b.sub(max(albedo.r, albedo.g))).mul(
    smoothstep(0.008, 0.055, albedo.r).oneMinus(),
  )
  const water = vec3(0.001, 0.011, 0.036).add(albedo.mul(0.55))
  const reflection = dot(reflect(sun.negate(), n), v).saturate()
  const fresnel = pow(facing.oneMinus(), 4).mul(0.82).add(0.18)
  const footprint = length(n.fwidth())
  const bright = sea.mul(smoothstep(0.78, 0.9, reflection))
  const swell = grain(
    n.mul(vec3(330, 470, 640)),
    bright.mul(smoothstep(0.001, 0.003, footprint).oneMinus()),
  )
  const ripples = grain(
    n.mul(vec3(1540, 1850, 4130)),
    bright.mul(smoothstep(0.00013, 0.0007, footprint).oneMinus()),
  )
  const roughness = swell.mul(0.42).add(ripples.mul(0.49)).add(1)
  const glitter = exp(reflection.sub(1).mul(440).div(roughness))
    .mul(7.8)
    .div(roughness.pow2())
    .add(pow(reflection, 45).mul(0.24))
  const ocean = water.add(vec3(1, 0.94, 0.82).mul(glitter).mul(fresnel))
  const fine = grain(n.mul(3420), smoothstep(0.00012, 0.00068, footprint).oneMinus())
  // The day atlas resolves about 5 km per texel at the equator. Carry
  // subtle variation into the magnified land and fade before minification.
  const groundDetail = smoothstep(0.00014, 0.00067, footprint)
    .oneMinus()
    .mul(noon)
    .mul(sea.oneMinus())
  const relief = grain(n.mul(vec3(1740, 1170, 2510)), groundDetail)
  const land = albedo.mul(1.23).mul(relief.mul(0.58).add(fine.mul(0.38)).add(1))
  const ground = mix(land, ocean, sea)

  const dark = mix(albedo.mul(0.04).add(vec3(0.004, 0.007, 0.013)), vec3(0.001, 0.004, 0.011), sea)
  const night = smoothstep(-0.1, 0.012, mu).oneMinus()
  const litCity = night.greaterThan(0)
  const power = litCity.select(sample.surface(lights, float(1)).r, float(0))
  // Allow light from several kilometres around the vertical column to
  // scatter in low air and clouds. Higher mips integrate the footprint on
  // distant discs. A city never drifts with the weather above it.
  const blur = footprint
    .mul(radius / 15000)
    .max(1)
    .log2()
    .add(uniform(Math.log2(lights.width / 2048)))
  const scatterPower = litCity.select(sample.blur(lights, blur).r, float(0))
  const glow = vec3(0.44, 0.155, 0.05).mul(scatterPower).mul(night)
  // Use the surrounding collection area to distinguish bright districts
  // from a diffuse halo. Kilometre-scale clusters and connecting ridges
  // are illustrative and fade before a pixel exceeds their spacing.
  const core = power.add(power.sub(scatterPower).mul(0.41)).saturate()
  const visible = night
    .mul(smoothstep(0.027, 0.18, power))
    .mul(smoothstep(0.00024, 0.00123, footprint).oneMinus())
  const district = grain(n.mul(1260), float(visible.greaterThan(0)))
  const zone = grain(n.mul(280), float(visible.greaterThan(0)))
  const grid = vec3(
    n.dot(vec3(1250, 738, 182)),
    n.dot(vec3(-317, 781, 1070)),
    n.dot(vec3(260, -762, 1305)),
  )
    .add(vec3(1.6, -1.9, 0.88).mul(zone))
    .add(district.mul(0.6))
    .add(fine.mul(0.24))
    .fract()
    .sub(0.5)
    .abs()
  const distance = mix(grid.x, grid.z, smoothstep(-0.06, 0.06, zone)).min(grid.y)
  const lanes = smoothstep(0.01, 0.18, distance).oneMinus().sub(0.35)
  const avenues = smoothstep(0.00014, 0.00055, footprint).oneMinus().mul(lanes)
  const lamps = mix(
    float(1),
    avenues.mul(0.93).add(district.mul(2.16)).add(zone.mul(0.34)).add(0.94).max(0.028),
    visible,
  )
  const intensity = core.mul(core.add(0.15)).mul(lamps).mul(0.57)
  const emission = mix(
    vec3(1, 0.29, 0.057),
    vec3(1, 0.75, 0.48),
    power.pow2().mul(zone.add(0.94)).saturate(),
  )
    .mul(intensity)
    .mul(fine.mul(2.95).add(1).max(0.015))
    .mul(night)
    .add(glow.mul(0.075))
  return { mu, facing, noon, ground, glow, background: dark.add(emission) }
}

export function earth(
  eye: Direction,
  sun: Direction,
  radius: number,
  day: Texture,
  lights: Texture,
  cloud: Texture,
  motion = cloudMotion(radius),
  tables?: OrbitTables,
) {
  const n = normalize(positionLocal)
  const v = normalize(eye.sub(n))
  const { mu, facing, noon, ground, glow, background } = surfaceLight(
    n,
    v,
    sun,
    radius,
    day,
    lights,
  )
  const forward = pow(dot(v.negate(), sun).max(0), 12)
  const irradiance = sqrt(mu.max(0).add(0.015)).mul(noon)
  const tint = mix(vec3(1.4, 0.58, 0.29), vec3(1), smoothstep(0, 0.27, mu))

  const height = 5200 / radius
  const column = deck(n, v, height)
  const cover = motion.sample(column)
  const shadowPoint = motion.sample(deck(n, sun, height))
  // The fitted light extends further into twilight than the finite
  // solar disc. Preserve both through the optional optics transition.
  const bottom = tables && columnLight(tables, float(0), mu)
  const fitLit = noon.greaterThan(0)
  const litGround =
    tables && bottom ? bottom.sunlit.or(fitLit.and(tables.amount.lessThan(1))) : fitLit
  const shadow = cloudCover(cloud, shadowPoint, litGround)
  const diffuse = ground.mul(irradiance).mul(tint).mul(shadow.mul(0.84).oneMinus())
  const terrain = diffuse.add(background)

  // MODIS establishes the weather. Break up the cloud edges at kilometre
  // scales with band-limited detail moving with the same weather.
  const base = cloudCover(cloud, cover)
  const columnFootprint = length(cover.fwidth())
  const weather = float(base.greaterThan(0))
  const octave = (scale: number) =>
    grain(
      cover.mul(scale),
      smoothstep(0.45, 1.65, columnFootprint.mul(scale)).oneMinus().mul(weather),
    )
  const detail = octave(225)
    .add(octave(730).mul(0.8))
    .add(octave(1670).mul(0.64))
    .add(octave(3770).mul(0.43))
  const thickness = base.mul(detail.mul(1.3).add(1)).max(0)
  const crest = smoothstep(0.08, 1.06, thickness)
  const directLight = dot(column, sun).add(0.043).max(0).sqrt().mul(crest.mul(0.51).add(0.57))
  const fill = vec3(0.018, 0.035, 0.065).mul(crest.mul(0.83).add(0.45)).add(glow.mul(0.25))
  const slant = (angle: Scalar) => angle.max(0).pow2().add(0.006).sqrt()
  const opacity = thickness.pow2().mul(-2.58).div(slant(facing)).exp().oneMinus()
  const light = smoothstep(-0.065, 0.09, dot(column, sun)).mul(directLight.add(0.065))
  const clouds = tint.mul(light).mul(thickness.mul(0.74).add(0.52)).add(fill)
  const surface = mix(terrain, clouds, opacity)

  const path = float(0.095).div(facing.add(0.018))
  const fade = smoothstep(0.017, 0.145, facing).mul(smoothstep(0.03, 0.22, mu.abs()).oneMinus())
  const haze = scatter(mu, forward, exp(facing.mul(-15))).mul(fade.mul(0.66).oneMinus())
  const fit = tables ? tables.amount.lessThan(1).select(haze, vec3(0)) : haze
  const fallback = mix(surface, fit, exp(path.negate()).oneMinus())
  const mat = new MeshBasicNodeMaterial()
  const cos = dot(v.negate(), sun).clamp(-1, 1)
  const impact = facing.pow2().oneMinus().max(0).sqrt()
  const tangentSun = mu.add(facing.mul(cos)).div(impact.max(0.5))
  const pixel = limbFootprint(eye, radius)
  const emissionLayer = nightGlow(n, v, sun, radius, eye, pixel, facing).add(
    dawnLight(tangentSun, cos, impact.sub(1).mul(radius), pixel),
  )
  mat.colorNode = fallback.add(emissionLayer)
  if (tables && bottom) {
    const columnSun = dot(column, sun)
    const light = columnLight(tables, float(5200), columnSun)
    // Each pair of baked strata travels on its own curved shell. The
    // upper anvils displace against the lower cloud sheet with the eye,
    // and cast shadows onto it in the direction of the solar beam.
    const lower = deck(n, v, 2700 / radius)
    const higher = deck(n, v, 7600 / radius)
    const depth = orbitWeather(tables.strata, motion.sample(lower), thickness.greaterThan(0))
    const anvil = orbitWeather(tables.strata, motion.sample(higher), thickness.greaterThan(0))
    const blocker = orbitWeather(
      tables.strata,
      shadowPoint,
      bottom.sunlit.and(shadow.greaterThan(0)),
    )
    const broad = grain(
      shadowPoint.mul(225),
      float(litGround.and(shadow.greaterThan(0))).mul(
        smoothstep(0.002, 0.006, shadowPoint.fwidth().length()).oneMinus(),
      ),
    )
    const occluder = shadow.mul(broad.mul(1.3).add(1))
    const sunlight = occluder.pow2().mul(blocker.density).mul(-2.45).div(slant(mu)).exp()
    const lit = bottom.beam.mul(sunlight).mul(irradiance).add(bottom.sky.mul(Math.PI))
    const floor = ground.mul(lit).add(background)
    const ahead = orbitWeather(
      tables.strata,
      motion.sample(deck(lower, sun, 4900 / radius)),
      light.sunlit.and(thickness.greaterThan(0)),
    )
    const columnDepth = thickness.pow2()
    const lowTau = columnDepth.mul(depth.low).mul(1.93)
    const highTau = columnDepth.mul(anvil.high).mul(0.65)
    const transmittance = lowTau.add(highTau).div(slant(facing)).negate().exp()
    const upperTransmission = highTau.div(slant(facing)).negate().exp()
    const shade = ahead.high
      .mul(columnDepth)
      .mul(-0.85)
      .div(slant(dot(lower, sun)))
      .exp()
    const edge = forward.mul(lowTau.add(highTau).negate().exp()).mul(0.36)
    const lowerLight = depth.low.mul(0.57).add(0.44).mul(shade.mul(0.66).add(0.34))
    const slope = anvil.high.sub(ahead.high).mul(0.31).clamp(-0.26, 0.29)
    const upperLight = anvil.high.mul(0.73).add(0.48).add(slope)
    const bottomWeight = upperTransmission.sub(transmittance)
    const topWeight = upperTransmission.oneMinus()
    const direct = lowerLight.mul(bottomWeight).add(upperLight.mul(topWeight)).mul(directLight)
    const deckFill = fill.mul(depth.low.mul(0.19).add(anvil.high.mul(0.26)).add(0.55))
    const diffuse = deckFill
      .add(light.sky.mul(2.8))
      .add(light.beam.mul(edge))
      .mul(transmittance.oneMinus())
    const cloud = floor.mul(transmittance).add(light.beam.mul(direct)).add(diffuse)
    const air = columnLight(tables, float(0), facing).through
    const above = columnLight(tables, float(5200), dot(column, v)).through
    const clear = smoothstep(0, 0.048, facing)
    const through = mix(air.pow2(), mix(above, air, transmittance), clear)
    const lowerSource = airLight(tables, float(5200), columnSun, cos, light)
    // Split the curved path at 9 km. The high air remains sunlit beyond
    // the lower twilight. Each source only receives the extinction of
    // its segment, including attenuation toward the observer.
    const cut = deck(n, v, 9000 / radius)
    const high = deck(n, v, 16000 / radius)
    const upperSource = airLight(tables, float(16000), dot(high, sun), cos)
    const transparent = columnLight(tables, float(9000), dot(cut, v)).through.max(through)
    const shadowing = mix(
      float(1),
      sunlight.mul(0.52).add(0.48),
      smoothstep(0.01, 0.19, mu).mul(transmittance).mul(clear),
    )
    const scattered = lowerSource
      .mul(transparent.sub(through))
      .mul(shadowing)
      .add(upperSource.mul(transparent.oneMinus()))
    const observed = cloud.mul(through).add(scattered.mul(fade.mul(0.66).oneMinus()))
    // The packet downloads after activation. Skip its lookups while
    // unavailable and retain one program across the complete fade.
    const detail = tables.amount.greaterThan(0).select(observed, vec3(0))
    mat.colorNode = mix(fallback, detail, tables.amount).add(emissionLayer)
  }
  return mat
}
