import {
  AdditiveBlending,
  BackSide,
  MeshBasicNodeMaterial,
  type Node,
  type Texture,
  type TextureNode,
} from 'three/webgpu'
import {
  Fn,
  atan,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  mx_noise_float,
  normalize,
  positionLocal,
  pow,
  reflect,
  smoothstep,
  sqrt,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { cloudMotion } from './cloudMotion'
import { columnLight, columnSource, orbitWeather, type OrbitTables } from './earthBake'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

// Longitude increases east from +X. Supply periodic U derivatives explicitly:
// implicit mip selection would smear a whole hemisphere across the date line.
function project(n: Direction) {
  const horizontal = length(n.xy)
  // Only atan(0, 0) needs a fallback. Shifting X inside a disk jumps U at
  // its boundary and sends the straddling pixel quads to unrelated mips.
  const longitude = atan(n.y, horizontal.equal(0).select(1, n.x))
  const latitude = atan(n.z, horizontal)
  const uv = vec2(longitude.div(2 * Math.PI), latitude.div(Math.PI)).add(0.5)
  const wrap = (delta: Node<'vec2'>) => vec2(delta.x.sub(delta.x.round()), delta.y)
  const dx = wrap(dFdx(uv))
  const dy = wrap(dFdy(uv))

  // All meridians meet at one point. Interpolate from one sample of the
  // pole row to the regular filtered map by the first texel centre. This
  // also suppresses the undefined longitude gradient at the centre itself.
  const axis = vec2(0.5, n.z.greaterThan(0).select(1, 0))
  return (map: Texture, visible?: Node<'bool'>) => {
    const mapped = texture(map, uv)
    // Promotion changes the pole width, but can use the same program.
    const width = uniform(Math.sin(Math.PI / map.width))
    const pole = horizontal.lessThan(width).select(texture(map, axis).level(float(0)), vec4(0))
    const factor = smoothstep(0, width, horizontal)
    if (!visible) return mix(pole, mapped.grad(dx, dy), factor)
    // Assign explicitly. In r187 a gradient used only by textureGrad
    // otherwise moves inside the nonuniform branch, breaking edge quads.
    // Pass the texture as an input so admission can inspect it before use.
    return Fn(([image]: [TextureNode]) => {
      const gradients = vec4(0).toVar()
      gradients.assign(vec4(dx, dy))
      const filtered = image.grad(gradients.xy, gradients.zw)
      return visible.select(mix(pole, filtered, factor), vec4(0))
    })(mapped)
  }
}

// Intersect a ray leaving the surface with a concentric deck. Rationalized
// positive root remains well conditioned at noon. All distances in radii.
function deck(n: Direction, ray: Direction, height: number) {
  const mu = dot(n, ray).max(0)
  const rise = height * (height + 2)
  return normalize(n.add(ray.mul(float(rise).div(sqrt(mu.mul(mu).add(rise)).add(mu)))))
}

// At the north pole the MODIS mosaic converges to different values by
// longitude. Fade to local mean cover over the last few degrees.
function cloudCover(map: Texture, n: Direction, visible?: Node<'bool'>) {
  return mix(project(n)(map, visible).r, 0.43, smoothstep(0.997, 0.99998, n.z))
}

// Keep derivatives outside the branch. The band limit reaches exactly
// zero on distant pixels, where the high-frequency noise cannot contribute.
function detailNoise(p: Direction, amount: Scalar) {
  return amount.greaterThan(0).select(mx_noise_float(p).mul(amount), float(0))
}

// Saturated tangent path, with a longer blue tail and warm low-altitude
// twilight. A fitted single-scattering approximation until M4.
function scatter(mu: Scalar, forward: Scalar, density: Scalar) {
  const lit = smoothstep(-0.18, 0.24, mu)
  const sunset = smoothstep(-0.102, 0.012, mu).mul(smoothstep(0.01, 0.15, mu).oneMinus())
  const blue = vec3(0.085, 0.36, 0.92)
    .mul(lit)
    .add(vec3(0.002, 0.008, 0.026))
  const glow = vec3(1, 0.37, 0.075).mul(sunset).mul(density).mul(forward.mul(2.8).add(0.46))
  const sunward = pow(forward, 5).mul(smoothstep(-0.11, 0.045, mu))
  const aureole = vec3(1, 0.45, 0.14).mul(sunward).mul(2.8)
  return blue.mul(forward.mul(0.7).add(1)).add(glow).add(aureole)
}

// The transport tables contain solar radiance only. Keep the orbital
// display's low-light adaptation floor in shadow, scaled by the path's
// actual extinction so the shell still fades into black space.
function airLight(
  tables: OrbitTables,
  h: Scalar,
  mu: Scalar,
  cos: Scalar,
  light?: ReturnType<typeof columnLight>,
) {
  const night = smoothstep(-0.08, 0.02, mu).oneMinus()
  const fill = vec3(0.003, 0.01, 0.032).mul(night)
  return columnSource(tables, h, mu, cos, light).mul(5.6).add(fill)
}

export function limb(
  eye: Direction,
  sun: Direction,
  radius: number,
  top: number,
  tables?: OrbitTables,
) {
  // Render the far shell, occluded by opaque terrain. Measure closest
  // approach to the actual ray, including at oblique viewing angles.
  const p = positionLocal.mul(1 + top / radius)
  const v = normalize(eye.sub(p))
  const tangent = p.sub(v.mul(dot(p, v)))
  const h = max(length(tangent).sub(1).mul(radius), 0)
  const density = exp(h.div(-8400))
  const mu = dot(normalize(tangent), sun)
  const forward = pow(dot(v.negate(), sun).max(0), 12)
  const opacity = exp(density.mul(-4))
    .oneMinus()
    .mul(smoothstep(top * 0.75, top, h).oneMinus())
  const mat = new MeshBasicNodeMaterial()
  mat.colorNode = scatter(mu, forward, density)
    .mul(opacity)
    .mul(mix(vec3(0.19, 0.52, 1), vec3(1), density))
  if (tables) {
    // Two symmetric tangent columns through the spherical atmosphere.
    const z = h.min(top)
    const loss = columnLight(tables, z, float(0)).through.pow2().oneMinus()
    const source = airLight(tables, z, mu, dot(v.negate(), sun).clamp(-1, 1))
    const fit = tables.amount.lessThan(1).select(mat.colorNode, vec3(0))
    const detail = tables.amount.greaterThan(0).select(loss.mul(source), vec3(0))
    mat.colorNode = mix(fit, detail, tables.amount)
  }
  mat.side = BackSide
  mat.transparent = true
  mat.depthWrite = false
  mat.blending = AdditiveBlending
  return mat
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
  const mu = dot(n, sun)
  const facing = dot(n, v).saturate()
  const forward = pow(dot(v.negate(), sun).max(0), 12)
  const noon = smoothstep(-0.035, 0.13, mu)
  const irradiance = sqrt(mu.max(0).add(0.015)).mul(noon)
  const tint = mix(vec3(1.4, 0.58, 0.29), vec3(1), smoothstep(0, 0.27, mu))

  // The BMNG base ocean is almost uniformly dark blue. Reject bright ice
  // and terrain before applying a two-lobe glint to this approximate mask.
  const sample = project(n)
  const albedo = sample(day).rgb
  const sea = smoothstep(0.001, 0.004, albedo.b.sub(max(albedo.r, albedo.g))).mul(
    smoothstep(0.008, 0.055, albedo.r).oneMinus(),
  )
  const water = vec3(0.002, 0.015, 0.042).add(albedo.mul(0.46))
  const reflection = dot(reflect(sun.negate(), n), v).saturate()
  const fresnel = pow(facing.oneMinus(), 4).mul(0.82).add(0.18)
  const swell = sea
    .greaterThan(0)
    .and(reflection.greaterThan(0))
    .select(mx_noise_float(n.mul(vec3(190, 240, 620))), float(0))
  const glitter = pow(reflection, 300)
    .mul(2.2)
    .add(pow(reflection, 45).mul(0.16))
    .mul(swell.mul(0.36).add(1))
  const ocean = water.add(vec3(1, 0.88, 0.71).mul(glitter).mul(fresnel))
  const fine = detailNoise(n.mul(2800), smoothstep(0.00019, 0.00064, length(n.fwidth())).oneMinus())
  const ground = mix(albedo.mul(1.23), ocean, sea).mul(fine.mul(0.31).add(1))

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
  const dark = mix(albedo.mul(0.022).add(vec3(0.003, 0.005, 0.009)), vec3(0.001, 0.003, 0.008), sea)
  const night = smoothstep(-0.1, 0.012, mu).oneMinus()
  const power = sample(lights, night.greaterThan(0)).r
  const filaments = pow(fine.mul(1.4).add(0.72).max(0.2), 2)
  const emission = mix(vec3(1, 0.26, 0.05), vec3(1, 0.56, 0.18), power)
    .mul(power.mul(power.add(0.33)))
    .mul(filaments)
    .mul(night)
  const terrain = diffuse.add(dark).add(emission)

  // MODIS establishes the weather. Break up the cloud edges at kilometre
  // scales with band-limited detail moving with the same weather.
  const base = cloudCover(cloud, cover)
  const footprint = length(cover.fwidth())
  const weather = float(base.greaterThan(0))
  const octave = (scale: number) =>
    detailNoise(
      cover.mul(scale),
      smoothstep(0.7, 2.4, footprint.mul(scale)).oneMinus().mul(weather),
    )
  const detail = octave(190).add(octave(530).mul(0.66)).add(octave(1700).mul(0.39))
  const thickness = base.mul(detail.mul(0.7).add(1))
  const opacity = smoothstep(0.02, 0.85, thickness)
  const light = smoothstep(-0.065, 0.09, dot(column, sun)).mul(sqrt(mu.max(0).add(0.08)))
  const clouds = tint
    .mul(light)
    .mul(thickness.mul(0.74).add(0.52))
    .add(vec3(0.013, 0.025, 0.051))
  const surface = mix(terrain, clouds, opacity)

  const path = float(0.054).div(facing.add(0.014))
  const haze = scatter(mu, forward, exp(facing.mul(-15)))
  const fit = tables ? tables.amount.lessThan(1).select(haze, vec3(0)) : haze
  const fallback = mix(surface, fit, exp(path.negate()).oneMinus())
  const mat = new MeshBasicNodeMaterial()
  mat.colorNode = fallback
  if (tables && bottom) {
    const columnSun = dot(column, sun)
    const light = columnLight(tables, float(5200), columnSun)
    const depth = orbitWeather(tables.strata, cover, thickness.greaterThan(0))
    const blocker = orbitWeather(
      tables.strata,
      shadowPoint,
      bottom.sunlit.and(shadow.greaterThan(0)),
    )
    const slant = (angle: Scalar) => angle.max(0).pow2().add(0.006).sqrt()
    const sunlight = shadow.pow2().mul(blocker.density).mul(-2.45).div(slant(mu)).exp()
    const lit = bottom.beam.mul(sunlight).mul(irradiance).add(bottom.sky.mul(Math.PI))
    const floor = ground.mul(lit).add(dark).add(emission)
    const tau = thickness.max(0).pow2().mul(depth.density).mul(2.45)
    const transmittance = tau.div(slant(facing)).negate().exp()
    const edge = forward.mul(tau.negate().exp()).mul(0.36)
    const direct = depth.top.mul(0.62).add(0.61).mul(mu.max(0).sqrt()).add(edge)
    // Retain the same dark-adapted cloud colours as the fallback. Let
    // the upper layers catch more light while denser columns hide cities.
    const deckFill = vec3(0.013, 0.025, 0.051).mul(depth.top.mul(0.7).add(0.52))
    const deckLight = light.beam.mul(direct).add(light.sky.mul(3.6)).add(deckFill)
    const cloud = mix(deckLight, floor, transmittance)
    const air = columnLight(tables, float(0), facing).through
    const above = columnLight(tables, float(5200), dot(column, v)).through
    const through = mix(above, air, transmittance)
    const source = airLight(
      tables,
      float(5200),
      columnSun,
      dot(v.negate(), sun).clamp(-1, 1),
      light,
    )
    const observed = cloud.mul(through).add(source.mul(through.oneMinus()))
    // The packet downloads after activation. Skip its lookups while
    // unavailable and retain one program across the complete fade.
    const detail = tables.amount.greaterThan(0).select(observed, vec3(0))
    mat.colorNode = mix(fallback, detail, tables.amount)
  }
  return mat
}
