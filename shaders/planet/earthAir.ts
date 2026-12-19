import {
  BackSide,
  CustomBlending,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Node,
} from 'three/webgpu'
import {
  Fn,
  exp,
  length,
  max,
  normalize,
  positionLocal,
  pow,
  cameraProjectionMatrix,
  dot,
  float,
  mix,
  screenSize,
  smoothstep,
  sqrt,
  vec3,
  vec4,
} from 'three/tsl'
import { columnLight, columnSource, type OrbitTables } from './earthBake'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

// Metres spanned by a pixel at the horizon. This is independent of
// surface depth and remains finite on both sides of the silhouette.
export function limbFootprint(eye: Direction, radius: number) {
  const distance = eye.dot(eye).sub(1).max(0).sqrt().mul(radius)
  const pixels = screenSize.y.mul(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).mul(0.5)
  return distance.div(pixels.max(1))
}

// The transport tables contain solar radiance only. Keep the orbital
// display's low-light adaptation floor in shadow, scaled by the path's
// actual extinction so the shell still fades into black space.
export function airLight(
  tables: OrbitTables,
  h: Scalar,
  mu: Scalar,
  cos: Scalar,
  light?: ReturnType<typeof columnLight>,
) {
  const fill = vec3(0.003, 0.01, 0.032).mul(smoothstep(-0.08, 0.02, mu).oneMinus())
  const blue = smoothstep(9000, 27500, h)
  const tint = mix(vec3(1), vec3(0.84, 1.12, 1.65), blue)
  return columnSource(tables, h, mu, cos, light).mul(4.2).mul(tint).add(fill)
}

// The fast two-layer integral misses the lowest aerosol scale heights.
// Fit a narrow forward lobe there. Measure angle in the tangent plane
// so the brightest part follows the Sun around the limb. Signed altitude
// is negative for rays whose continuation would strike the ground.
export function dawnLight(mu: Scalar, cos: Scalar, altitude: Scalar, pixel: Scalar) {
  const separation = mu.pow2().oneMinus().max(0).sqrt().sub(cos).max(0)
  const sunset = smoothstep(-0.089, 0.057, mu).mul(smoothstep(0.155, 0.35, mu).oneMinus())
  // Broaden subpixel lobes while preserving their integrated energy.
  const profile = (center: number, scale: number) => {
    const width = pixel
      .pow2()
      .div(6)
      .add(scale * scale)
      .sqrt()
    return altitude.sub(center).div(width).pow2().negate().exp().mul(scale).div(width)
  }
  const band = profile(1200, 8200)
  const point = profile(2000, 3600)
  const forward = separation
    .mul(-135)
    .exp()
    .mul(smoothstep(-0.015, 0.085, mu))
  const glow = separation.mul(-18).exp().mul(1.05).add(0.34)
  const gold = vec3(3.3, 1.78, 0.62).mul(forward).mul(point)
  const amber = vec3(1, 0.253, 0.032).mul(glow).mul(band)
  return altitude
    .abs()
    .lessThan(pixel.mul(1.5).add(30000))
    .and(sunset.greaterThan(0))
    .select(gold.add(amber).mul(sunset), vec3(0))
}

// Use the same two scattering altitudes on both sides of the silhouette.
// A grazing ray has two high segments and, if it dips below 9 km, a
// denser middle one. Their weights add up to the total extinction.
function limbLight(tables: OrbitTables, radius: number, h: Scalar, mu: Scalar, cos: Scalar) {
  const scale = h.div(radius).add(1)
  const rise = scale.pow2().sub(1)
  const chord = (z: Scalar) => z.div(radius).add(1).pow2().sub(1).sub(rise).max(0).sqrt()
  const split = h.max(9000)
  const low = h.add(1300).max(5200)
  const high = h.add(7000).max(16000)
  const mu0 = mu.mul(scale)
  const sunAt = (z: Scalar, sign: number) =>
    mu0.add(chord(z).mul(cos).mul(sign)).div(z.div(radius).add(1))
  // Keep cross sections tied to the tangent layer as the ray grazes
  // the top of the ozone band. Otherwise the gas above it can appear
  // to scatter the green light that was absorbed by ozone below.
  const gas = h.max(16000)
  const upper = (mu: Scalar) => airLight(tables, gas, mu, cos, columnLight(tables, high, mu))
  const toward = upper(sunAt(high, -1))
  const middle = airLight(tables, low, sunAt(low, -1), cos)
  const away = upper(sunAt(high, 1))
  const through = columnLight(tables, h, float(0)).through.pow2()
  const cut = columnLight(tables, split, chord(split).div(split.div(radius).add(1))).through
  const far = through.div(cut.max(1e-5)).min(cut)
  const rgb = toward
    .mul(cut.oneMinus())
    .add(middle.mul(cut.sub(far)))
    .add(away.mul(far.sub(through)))
  return vec4(rgb, through.g.oneMinus())
}

// A quiet, synthetic auroral oval around the tilted geomagnetic pole.
// Fold it in body space, so it remains continuous across the date line
// and does not turn with the camera. The magnetic field is illustrative.
const nightEmission = Fn(
  ([n, sun, span, v]: [Direction, Direction, Scalar, Direction]) => {
    const mu = dot(n, sun)
    const axis = vec3(0.055, -0.17, 0.984)
    const magnetic = n.dot(axis).abs()
    const phase = n.dot(vec3(56, 31, 17))
    const bend = phase.mul(2.2).add(phase.sin().mul(2.4)).sin()
    const fold = n
      .dot(vec3(-72, 213, 39))
      .sin()
      .mul(0.003)
    const offset = magnetic
      .sub(0.92)
      .sub(mu.mul(0.021))
      .add(phase.sin().mul(0.013))
      .add(bend.mul(0.005))
      .add(fold)
    const gradient = v
      .dot(axis)
      .mul(n.dot(axis).sign())
      .sub(magnetic.mul(n.dot(v)))
      .mul(span)
    const width = gradient.abs().mul(0.55).add(0.004)
    const d = offset.div(width)
    const base = d.mul(gradient).div(width).mul(0.39).add(0.5)
    const band = smoothstep(0.15, 1.5, d.abs()).oneMinus().mul(base.saturate().mul(1.32).add(0.33))
    const skirt = smoothstep(0, 2.1, d.abs()).oneMinus()
    const longitude = n.dot(vec3(0.95, 0.31, 0)).div(magnetic.pow2().oneMinus().max(0.035).sqrt())
    const rays = longitude
      .mul(473)
      .add(longitude.mul(89).sin().mul(4.5))
      .sin()
      .mul(0.13)
      .add(longitude.mul(703).sin().mul(0.065))
      .add(0.8)
    const curtain = band
      .mul(rays)
      .add(skirt.mul(0.21))
      .mul(phase.mul(0.6).sin().mul(0.36).add(0.64))
    const active = magnetic.sub(0.91).abs().lessThan(0.07).and(mu.lessThan(-0.045))
    const tint = mix(
      vec3(0.019, 0.034, 0.046),
      vec3(0.005, 0.057, 0.023),
      smoothstep(0, 0.65, base),
    )
    const extent = width.add(span.mul(0.051))
    const aurora = active.select(tint.mul(curtain).mul(float(0.004).div(extent)), vec3(0))
    const airglow = vec3(0.00032, 0.00088, 0.00074)
    return aurora.add(airglow).mul(smoothstep(-0.23, -0.045, mu).oneMinus())
  },
  {
    name: 'earthNightEmission',
    type: 'vec3',
    inputs: [
      { name: 'point', type: 'vec3' },
      { name: 'solar', type: 'vec3' },
      { name: 'extent', type: 'float' },
      { name: 'viewRay', type: 'vec3' },
    ],
  },
)

// Analytic length through the faint airglow layer. The surface sees one
// crossing. On the limb the more distant crossing is dimmed by the air
// in front of it. Average along the chord to avoid a singular tangent.
export function nightGlow(
  n: Direction,
  v: Direction,
  sun: Direction,
  radius: number,
  eye: Direction,
  pixel: Scalar,
  facing: Scalar,
  limbOpacity?: Scalar,
) {
  const inner = 85000 / radius
  const outer = 105000 / radius
  const delta = limbOpacity ? float(1).sub(n.dot(n)) : facing.pow2()
  const q = delta.add(inner * (inner + 2))
  const a = sqrt(q.add(q.pow2().add(5e-7).sqrt()).mul(0.5).max(0))
  const b = sqrt(delta.add(outer * (outer + 2)).max(0))
  const mid = a.add(b).mul(0.5)
  const span = b.sub(a).max(0)
  const coverage = span.mul(radius / 20000).mul(smoothstep(0, 0.055, b))
  // Fade the thin, finely folded layer as its apparent extent falls
  // below a pixel. Use the same projected scale across the silhouette.
  const resolved = smoothstep(4900, 16500, pixel).oneMinus()
  const outside = smoothstep(1 + inner, 1 + outer, eye.length()).mul(resolved)
  const near = nightEmission(n.add(v.mul(mid.sub(facing))).div(1 + 95000 / radius), sun, span, v)
  const far = limbOpacity
    ? nightEmission(n.sub(v.mul(mid)).div(1 + 95000 / radius), sun, span, v).mul(
        limbOpacity.oneMinus(),
      )
    : vec3(0)
  return n.dot(sun).lessThan(0.16).select(near.add(far).mul(coverage).mul(outside), vec3(0))
}

// Saturated tangent path, with a longer blue tail and warm low-altitude
// twilight. Retained when the optional transport tables are unavailable.
export function scatter(mu: Scalar, forward: Scalar, density: Scalar) {
  const lit = smoothstep(-0.105, 0.165, mu)
  const sunset = smoothstep(-0.102, 0.012, mu).mul(smoothstep(0.01, 0.15, mu).oneMinus())
  const blue = vec3(0.102, 0.268, 0.77)
    .mul(lit)
    .add(vec3(0.002, 0.008, 0.026))
  const glow = vec3(1, 0.37, 0.075).mul(sunset).mul(density).mul(forward.mul(0.48).add(0.29))
  const sunward = pow(forward, 5).mul(smoothstep(-0.11, 0.045, mu))
  const aureole = vec3(1, 0.45, 0.14).mul(sunward).mul(0.36)
  return blue.mul(forward.mul(0.22).add(1)).add(glow).add(aureole)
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
  const cos = dot(v.negate(), sun).clamp(-1, 1)
  const base = scatter(mu, forward, density)
    .mul(opacity)
    .mul(mix(vec3(0.19, 0.52, 1), vec3(1), density))
  let color: Node<'vec4'> = vec4(base, opacity)
  if (tables) {
    const fit = tables.amount.lessThan(1).select(color, vec4(0))
    const detail = tables.amount
      .greaterThan(0)
      .select(limbLight(tables, radius, h.min(top), mu, cos), vec4(0))
    color = mix(fit, detail, tables.amount)
  }
  const pixel = limbFootprint(eye, radius)
  const glow = nightGlow(tangent, v, sun, radius, eye, pixel, float(0), color.a).add(
    dawnLight(mu, cos, h, pixel),
  )
  // Logarithmic depth can defer the hardware depth test. Suppress the
  // far-side air over the solid disc, leaving a generous MSAA margin.
  const rim = tangent.length().add(tangent.fwidth().length()).greaterThan(0.9995)
  mat.colorNode = rim.select(vec4(color.rgb.add(glow), color.a), vec4(0))
  mat.side = BackSide
  mat.transparent = true
  mat.depthWrite = false
  // The emitted radiance already includes optical depth. Use the green
  // channel for scalar attenuation of stars behind the translucent limb.
  mat.blending = CustomBlending
  mat.blendSrc = OneFactor
  mat.blendDst = OneMinusSrcAlphaFactor
  return mat
}
