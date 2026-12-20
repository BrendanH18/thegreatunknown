import type { Node, Texture } from 'three/webgpu'
import { float, mix, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl'

type F = Node<'float'>
type V = Node<'vec3'>

export interface OrbitTables {
  direct: Texture
  diffuse: Texture
  strata: Texture
  amount: F
}

// Project in a rotated body frame. Three overlapping tangent charts avoid
// a longitude seam, a pinched pole and the horizon of any one projection.
// Decode integrated reference optical depths, not a painted cloud colour.
export function cloudStrata(map: Texture, n: V) {
  const q = vec3(n.dot(vec3(2, 2, 1)), n.dot(vec3(-2, 1, 2)), n.dot(vec3(1, -2, 2))).div(3)
  const p = q.mul(6371008.4 / 168000)
  const w = q.pow2().pow2()
  const opacity = texture(map, p.xy)
    .level(float(0))
    .mul(w.z)
    .add(texture(map, p.yz).level(float(0)).mul(w.x))
    .add(texture(map, p.zx).level(float(0)).mul(w.y))
    .div(w.x.add(w.y).add(w.z))
  return opacity.oneMinus().max(0.36).log().negate()
}

export function cloudLayer(map: Texture, n: V, altitude: F) {
  const tau = cloudStrata(map, n)
  const z = altitude
    .sub(250)
    .mul(4 / 9350)
    .sub(0.5)
    .clamp(0, 3)
  const weights = vec4(0, 1, 2, 3).sub(z).abs().oneMinus().saturate()
  return tau.dot(weights).mul(1.65).add(0.25)
}

// Same inverse coordinates as the return march, evaluated at the dominant
// scattering height for the fast orbital view. Retain the finite solar edge.
export function columnLight(tables: OrbitTables, h: F, mu: F) {
  const low = h.mul(h.add(12742016.8)).sqrt().negate().div(h.add(6371008.4))
  const x = mu.sub(low).div(low.oneMinus()).max(0).mul(1.1).add(0.0025).sqrt().sub(0.05)
  const y = h.div(120000).sqrt()
  const s = mu.abs().sqrt().mul(mu.sign()).mul(0.5).add(0.5)
  const read = (map: Texture, u: F, w: number, l: number) =>
    texture(
      map,
      vec2(u, y)
        .mul(vec2(w - 1, l - 1))
        .add(0.5)
        .div(vec2(w, l)),
    ).level(float(0)).rgb
  const through = read(tables.direct, x, 192, 96)
  const disc = smoothstep(-0.00465, 0.00465, mu.sub(low))
  const sunlit = disc.greaterThan(0)
  return {
    through,
    sunlit,
    beam: sunlit.select(through.mul(disc), vec3(0)),
    sky: read(tables.diffuse, s, 64, 32),
  }
}

// Homogeneous equivalent source for a curved column of known optical
// thickness. Forward aerosol scattering is strong only in the lower air.
export function columnSource(
  tables: OrbitTables,
  h: F,
  mu: F,
  cos: F,
  { beam, sky } = columnLight(tables, h, mu),
) {
  const rayleigh = cos
    .pow2()
    .add(1)
    .mul(3 / (16 * Math.PI))
  const mie = float(0.36 / (4 * Math.PI)).div(float(1.64).sub(cos.mul(1.6)).pow(1.5))
  const gas = vec3(5.802, 13.558, 33.1).mul(h.div(-8500).exp())
  const aerosol = h.div(-1200).exp().mul(4.44)
  const ozone = vec3(0.65, 1.881, 0.085).mul(h.sub(25000).abs().div(15000).oneMinus().max(0))
  const source = gas
    .mul(rayleigh)
    .add(aerosol.mul(mie).mul(0.9))
    .mul(beam)
    .add(gas.add(aerosol.mul(0.9)).mul(sky))
  return source.div(gas.add(aerosol).add(ozone).max(1e-8))
}

export function orbitWeather(map: Texture, n: V, present: Node<'bool'>) {
  // The low deck carries most of the water. Higher anvils intercept
  // sunlight first. Suppress unresolved detail with the angular footprint.
  const resolved = smoothstep(0.00014, 0.0017, n.fwidth().length()).oneMinus()
  // A clear column transmits the entire surface radiance. The ground
  // shadow also needs direct light. Only use explicit levels in the branch.
  const read = resolved.greaterThan(0).and(present)
  const layers = read.select(cloudStrata(map, n), vec4(0))
  const depth = layers.dot(vec4(0.4, 0.33, 0.2, 0.07))
  return {
    density: mix(float(1), depth.mul(1.65).add(0.25), resolved),
    low: mix(
      float(1),
      layers.xy
        .dot(vec2(0.4, 0.33))
        .mul(1.65 / 0.73)
        .add(0.25),
      resolved,
    ),
    high: mix(
      float(1),
      layers.zw
        .dot(vec2(0.2, 0.07))
        .mul(1.65 / 0.27)
        .add(0.25),
      resolved,
    ),
  }
}
