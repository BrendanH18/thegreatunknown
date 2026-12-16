import type { Node, Texture } from 'three/webgpu'
import {
  Fn,
  If,
  Loop,
  atan,
  dot,
  float,
  ivec2,
  mix,
  smoothstep,
  texture,
  textureLoad,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { critical, guard, limit } from '../../src/universe/deflection'

type S = Node<'float'>
type V = Node<'vec3'>
type XY = Node<'vec2'>
const pi = Math.PI
const tau = 2 * pi

// C1303 v1. Integer loads are intentional: two adjacent columns on
// opposite sides of the critical orbit describe different endpoints.
export function trace(table: Texture, xy: XY, R: S, k: V) {
  const rho = xy.length()
  const t = rho.equal(0).select(vec2(1, 0), xy.div(rho.max(1e-20)))
  const b = rho.div(rho.div(R).pow(2).add(1).mul(R.reciprocal().oneMinus()).sqrt())
  const caught = b.lessThan(critical)
  const delta = b.sub(critical).abs()
  const escape = float(caught.not())
  const span = mix(float(critical), float(limit - critical), escape)
  const x = delta
    .max(critical * guard)
    .div(span)
    .log()
    .mul(1023)
    .div(
      float(critical * guard)
        .div(span)
        .log(),
    )
    .clamp(0, 1023)
  const ix = x.floor().min(1022)
  const i = ix.add(escape.mul(1024))
  const lut = texture(table)
  const cell = (y: S) =>
    mix(lut.load(ivec2(vec2(i, y))).r, lut.load(ivec2(vec2(i.add(1), y))).r, x.sub(ix))
  const H = cell(float(0))
  const A = b.div(R)
  const total = H.mul(escape.add(1)).sub(A)
  const tangent = dot(k.xy, t)
  // With the eye in the plane all transverse orbits cross at nπ.
  // Keep that same limiting phase for derivative lanes of singular rays.
  // atan(±0, negative) followed by fract can shift a whole order.
  const edgeOn = k.z.equal(0)
  const axis = tangent.equal(0)
  const abscissa = k.z.lessThan(0).select(tangent, tangent.negate())
  const first = atan(k.z.abs(), axis.select(1, abscissa))
  const crossing = edgeOn.select(0, axis.select(pi / 2, first))
  const lambda = b.mul(dot(k.xy, vec2(t.y, t.x.negate())))
  const direction = vec3(t.mul(total.sin()), total.cos())
  const resolved = R.greaterThanEqual(2e5)
    .and(R.lessThanEqual(1e6))
    .and(rho.lessThanEqual(limit))
    .and(b.lessThanEqual(limit))
    .and(delta.greaterThanEqual(critical * guard))
    .and(total.lessThan(4 * pi))
  const poleSafe = dot(k, k)
    .sub(1)
    .abs()
    .lessThan(1e-5)
    .and(vec2(k.z, tangent).length().greaterThanEqual(1e-4))
    .and(rho.greaterThan(0).or(k.z.notEqual(0)))
  let valid = resolved.and(poleSafe)
  const hits = []
  let intensity: S = float(0)
  for (let order = 0; order < 4; order++) {
    const phi = crossing.add(order * pi)
    const q = phi.add(A).div(H.max(1e-12))
    const y = q.min(float(2).sub(q)).saturate().mul(256)
    const j = y.floor().min(255)
    const u = mix(cell(j.add(1)), cell(j.add(2)), y.sub(j))
    const before = phi.lessThan(total)
    const rim = u.sub(1 / 12).min(float(1 / 3).sub(u))
    valid = valid.and(before.not().or(rim.abs().greaterThanEqual(0.0003)))
    const hit = before.and(rim.greaterThanEqual(0))
    const omega = u.pow(3).mul(0.5).sqrt()
    const g = u
      .mul(1.5)
      .oneMinus()
      .max(0)
      .div(R.reciprocal().oneMinus())
      .sqrt()
      .div(omega.mul(lambda).oneMinus().max(1e-5))
    const weight = g.pow(4).mul(u.mul(3).pow(3)).mul(float(hit))
    intensity = intensity.add(weight)
    const p = vec3(t.mul(edgeOn.select(0, phi.sin())), phi.cos())
    hits.push({ u, hit, rim, g, weight, p, omega })
  }
  return {
    hits,
    total,
    lambda,
    caught,
    intensity,
    valid,
    resolved,
    direction,
    delta,
    poleSafe,
    t,
    xy,
    R,
    k,
    table,
  }
}

type Ray = ReturnType<typeof trace>

// Quantitative output, before exposure, gas texture or display filtering.
export function diagnostic(ray: Ray, mode: 'hits' | 'transfer' | 'direction') {
  const { valid, hits, total, lambda, caught, intensity, direction } = ray
  const values = hits.map(({ hit, u }) => hit.select(u, 0))
  const data =
    mode === 'hits'
      ? vec4(values[0]!, values[1]!, values[2]!, values[3]!)
      : mode === 'transfer'
        ? vec4(total, lambda, intensity, caught.select(1, 0))
        : vec4(direction, caught.select(1, 0))
  return valid.select(data, vec4(-1))
}

// Three isolated reference sources at infinity. No disc, haze or glare.
export function beacons(d: V) {
  const spot = (x: number, y: number, z: number) =>
    d
      .sub(vec3(x, y, z).normalize())
      .length()
      .div(0.008)
      .pow(2)
      .negate()
      .exp()
  return vec3(spot(0.27, 0, -1), spot(-0.13, 0.22, -1), spot(0.06, -0.18, -1))
}

// Sol-relative ecliptic axes. Row zero is south. Wrap longitude gradients
// before mip selection, including for rays straddling the antimeridian.
function catalogue(map: Texture, d: V) {
  const r = d.xy.length()
  const u = atan(d.y, r.equal(0).select(1, d.x)).div(tau).add(0.5)
  const v = atan(d.z, r).div(pi).add(0.5)
  const p = vec2(u, v)
  const grad = (s: XY) => vec2(s.x.sub(s.x.round()), s.y)
  return texture(map, p).grad(grad(p.dFdx()), grad(p.dFdy())).rgb
}

function sky(map: Texture, d: V) {
  const a = vec2(
    atan(d.x, d.xz.length().equal(0).select(1, d.z.negate())),
    atan(d.y, d.xz.length()),
  ).div(tau)
  const dust = texture(map, d.xy.mul(0.62).add(d.z.mul(vec2(0.17, 0.29)))).g
  const ribbon = d.y.add(d.x.mul(0.36)).sub(d.z.mul(0.067)).add(dust.sub(0.5).mul(0.13)).abs()
  const haze = ribbon.mul(-19).exp().mul(dust.pow(2))
  let light = vec3(0.000045, 0.00012, 0.00036).add(vec3(0.0021, 0.0038, 0.008).mul(haze))
  for (const scale of [384, 1024]) {
    const p = a.mul(scale)
    const seed = textureLoad(map, ivec2(p.div(512).fract().mul(512)))
    const r = p.fract().sub(seed.ba.mul(0.58).add(0.21)).length()
    const key = dot(seed.ba, vec2(137.31, 43.12)).fract()
    const size = key.pow(30).mul(0.046).add(0.014)
    const pixel = p.fwidth().length()
    const area = size.pow(2).add(pixel.pow(2).mul(0.13))
    const spot = r.pow(2).negate().div(area).exp().mul(size.pow(2)).div(area)
    const colour = mix(vec3(0.34, 0.62, 1), vec3(1, 0.65, 0.36), seed.a)
    light = light.add(
      colour
        .mul(spot)
        .mul(key.pow(27))
        .mul(smoothstep(0.14, 0.55, pixel).oneMinus()),
    )
  }
  return light
}

// False-colour ramp driven by Doppler-shifted effective temperature.
function emission({ u, g, weight, rim }: Ray['hits'][number]) {
  const heat = u.mul(3).pow(0.75).mul(g)
  const amber = mix(vec3(1, 0.059, 0.012), vec3(1, 0.34, 0.058), smoothstep(0.26, 0.58, heat))
  const hot = mix(amber, vec3(1, 0.84, 0.58), smoothstep(0.52, 0.91, heat))
  const colour = mix(hot, vec3(0.37, 0.66, 1), smoothstep(0.85, 1.2, heat))
  const taper = smoothstep(0.0003, 0.0018, rim).mul(
    smoothstep(9, 12, u.max(1 / 14).reciprocal()).oneMinus(),
  )
  return colour.mul(weight).mul(taper)
}

export function radiance(
  ray: Ray,
  map: Texture,
  d: V,
  discX: V,
  discY: V,
  clock: S,
  mode: S,
  pixel: S,
  stellarField?: Texture,
) {
  // A uniform loop bound avoids fully unrolling the ray solver in GL.
  const steps = uniform(12, 'int')
  return Fn(() => {
    const { caught, delta, resolved, hits } = ray
    const background = stellarField ? catalogue(stellarField, d) : sky(map, d)
    const backdrop = background.mul(float(caught.not())).toVar()
    let light: V = vec3(0)
    let rimCoverage: S = float(0)
    const gains: S[] = []
    for (const hit of hits) {
      const { p, omega, u } = hit
      const edge = u
        .sub(1 / 3)
        .abs()
        .div(u.fwidth().max(0.0001))
      rimCoverage = rimCoverage.max(smoothstep(0.65, 1.5, edge).oneMinus())
      const r = u.max(1 / 14).reciprocal()
      // A whole image can lie on the meridian. Choose its longitude
      // exactly, independent of the signs of zero in the projection.
      const x = dot(p, discX)
      const y = dot(p, discY)
      const quarter = y.lessThan(0).select(-0.25, 0.25)
      const theta = y
        .equal(0)
        .select(
          x.lessThan(0).select(0.5, 0),
          x.equal(0).select(quarter, atan(y, x.equal(0).select(1, x)).div(tau)),
        )
      // Two overlapping gas lifetimes avoid a reset seam and bound shear.
      const field = (age: S) => {
        const az = theta.sub(omega.mul(age).div(tau))
        const v = vec2(az, r.mul(0.098))
        const grad = (s: XY) => vec2(s.x.sub(s.x.round()), s.y)
        const gas = texture(map, v).grad(grad(v.dFdx()), grad(v.dFdy())).rg
        const curl = vec2(az.mul(3), r.mul(0.23)).add(gas.yx.mul(vec2(0.27, 0.048)))
        const fine = texture(map, curl).grad(grad(curl.dFdx()), grad(curl.dFdy())).rg
        return mix(gas, fine, 0.43)
      }
      const phase = clock.div(64)
      const texturePair = mix(
        field(phase.sub(0.5).mul(64)),
        field(phase.add(0.5).fract().sub(0.5).mul(64)),
        phase.mul(tau).cos().mul(0.5).add(0.5),
      )
      const grain = texturePair.x
      const warp = texturePair.y.sub(0.5)
      const bands = r.add(warp.mul(0.48)).add(grain.mul(0.084))
      const rings = (frequency: number) => {
        const phase = bands.mul(frequency)
        return phase.cos().mul(smoothstep(1, 3.14, phase.fwidth()).oneMinus())
      }
      const filaments = rings(18).mul(0.31).add(rings(57).mul(0.33)).add(rings(127).mul(0.19))
      const textureGain = grain.sub(0.5).mul(7.1).add(warp.mul(2)).add(filaments).exp()
      const gain = mix(textureGain, float(1), smoothstep(0.015, 0.065, u.fwidth())).toVar()
      gains.push(gain)
      light = light.add(emission(hit).mul(gain))
    }
    // The rim exclusion is per crossing. An unresolved secondary image
    // must never cut a dark line through an independently resolved sheet.
    const display = backdrop.add(mode.equal(0).and(ray.poleSafe).select(light, vec3(0)))
    const output = resolved
      .select(mode.equal(2).select(caught.select(vec3(0), beacons(d)), display), vec3(0))
      .toVar()
    // Around B the outer images can cross a pixel several times. Integrate
    // radial subrays, reusing filtered gas and sky from the centre. Unresolved
    // fractions of the footprint stay dark. No derivatives inside the branch.
    const radial = smoothstep(pixel.mul(1.5), pixel.mul(3), delta).oneMinus()
    // The coplanar centre ray remains excluded. A pixel straddling
    // that line can still receive light from resolved off-plane rays.
    const strip = ray.k.z
      .equal(0)
      .and(dot(ray.xy, ray.k.xy).abs().lessThan(ray.xy.length().mul(1e-4).add(pixel)))
    const mixRing = radial.max(rimCoverage).max(float(strip))
    If(mode.equal(0).and(mixRing.greaterThan(0)).and(ray.poleSafe.or(strip)), () => {
      const sum = vec3(0).toVar()
      Loop(steps, ({ i }) => {
        // The inner disc rim can be oblique. Use a rank-one lattice
        // away from B, where the steepest gradient need not be radial.
        const f = float(i).add(0.5).div(float(steps))
        const square = vec2(f, f.mul(5).fract()).sub(0.5)
        const widened = mix(square, ray.t.mul(f.sub(0.5)), radial).mul(1.4)
        const offset = strip.select(square, widened).mul(pixel)
        const sub = trace(ray.table, ray.xy.add(offset), ray.R, ray.k)
        let value: V = vec3(0)
        sub.hits.forEach((hit, j) => {
          value = value.add(emission(hit).mul(gains[j]!))
        })
        sum.addAssign(value.mul(float(sub.resolved.and(sub.poleSafe))))
      })
      output.assign(
        mix(output, sum.div(float(steps)).add(resolved.select(backdrop, vec3(0))), mixRing),
      )
    })
    return output
  })()
}

export function develop(map: Texture, exposure: S, mode: S, stellarField?: Texture) {
  const image = texture(map, uv()).level(float(0)).rgb
  // Blur adjacent mip texels to avoid projecting a square mip cell
  // onto the shadow. Kernel radius is in output pixels.
  function halo(mip: number) {
    const step = vec2(uv().x.dFdx(), uv().y.dFdy())
      .abs()
      .mul(0.4 * 2 ** mip)
    let result: V = vec3(0)
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1])
        result = result.add(texture(map, uv().add(step.mul(vec2(x, y)))).level(float(mip)).rgb)
    return result.div(9)
  }
  const bloom = halo(2).mul(0.039).add(halo(4).mul(0.019)).add(halo(5).mul(0.009))
  // No image-plane halo across captured or unresolved stellar rays.
  const x = (stellarField ? mode.equal(1).select(image, image.add(bloom)) : image.add(bloom)).mul(
    exposure,
  )
  return mode.equal(2).select(image, x.div(x.add(1)))
}
