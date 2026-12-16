import { solarReceiver } from '../../../tools/worlds/ground-shadow/receiver.mjs'
import { Vector3, type Node, type Texture } from 'three/webgpu'
import {
  Fn,
  Loop,
  atan,
  float,
  mix,
  mx_noise_float,
  normalLocal,
  normalize,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { coastMask } from '../../../shaders/planet/coastMask'
import { cloudVolume } from '../../../shaders/planet/cloudVolume'
import { cloudMotion } from '../../../shaders/planet/cloudMotion'
import type { Body } from '../../core/contracts'
import { diffuseRows, diffuseWidth, profile, rows, width } from '../scattering/tables'
import type { SunsetMaps } from '../sunset'
import type { earthGround } from './earth'
import { reliefShadow, seaReceiver } from './earthReliefShadow'

type F = Node<'float'>
type V = Node<'vec3'>

// C2105 draws the sea and distant field. Mesh fragments use their own
// shorter air column, ending at the signed C905 floor. Keep all lighting
// linear through the shared opaque target, including the low Sun penumbra.
export function reliefLight(
  body: Body,
  { earth, tables, coast, strata }: SunsetMaps,
  point: V,
  oracle: ReturnType<typeof earthGround>,
) {
  const p = profile(body)
  const R = p.radius
  const axis = uniform(new Vector3()),
    sun = uniform(new Vector3())
  const altitude = uniform(0),
    flux = uniform(1),
    angular = uniform(0)
  const eye = axis.mul(altitude.add(R))
  const solar = solarReceiver()
  const shadow = reliefShadow(oracle, sun, angular)
  const radial = normalize(eye.add(point))
  // Factored radial difference avoids losing sub-metre elevations.
  const delta = point
    .dot(point)
    .add(eye.dot(point).mul(2))
    .add(altitude.mul(altitude.add(2 * R)))
  const h = delta
    .div(
      delta
        .add(R * R)
        .sqrt()
        .add(R),
    )
    .max(0)
  const land = delta.greaterThan(0).and(coastMask(coast, radial).land.greaterThan(0.5))
  function uv(n: V) {
    return vec2(atan(n.y, n.x).div(2 * Math.PI), atan(n.z, n.xy.length()).div(Math.PI)).add(0.5)
  }
  // Inverse C1505 table coordinates. Sample from the visible edge of
  // the source at grazing angles instead of illuminating the night side.
  function light(z: F, mu: F) {
    const low = z
      .mul(z.add(2 * R))
      .sqrt()
      .negate()
      .div(z.add(R))
    const u = mu.sub(low).div(low.oneMinus()).max(0).mul(1.1).add(0.0025).sqrt().sub(0.05)
    const v = z.div(p.top).sqrt()
    const s = mu.abs().sqrt().mul(mu.sign()).mul(0.5).add(0.5)
    const read = (map: Texture, x: F, w: number, l: number) =>
      texture(
        map,
        vec2(x, v)
          .mul(vec2(w - 1, l - 1))
          .add(0.5)
          .div(vec2(w, l)),
      ).level(float(0)).rgb
    const sine = mu
      .mul(R)
      .div(z.add(R))
      .sub(low.mul(mu.pow2().oneMinus().max(0).sqrt()))
    return {
      beam: read(tables.direct, u, width, rows).mul(smoothstep(angular.negate(), angular, sine)),
      sky: read(tables.diffuse, s, diffuseWidth, diffuseRows),
    }
  }
  // Use mapped coverage for local cloud columns. No high-frequency
  // weather perturbation or remote terrain shadow in this approximation.
  const motion = cloudMotion(R)
  const volume = cloudVolume(
    R,
    earth.cloud,
    sun,
    float(1),
    (n) => smoothstep(0.095, 1.12, texture(earth.cloud, uv(n)).level(float(0)).r),
    motion.sample,
    strata,
  )
  function shade(detail: V) {
    const dir = normalize(point)
    const path = point.length()
    const normal = normalize(normalLocal)
    const mu = radial.dot(sun)
    const { beam, sky } = light(h, mu)
    const direct = beam
      .mul(volume.surface(radial, land))
      .mul(normal.dot(sun).max(0).div(Math.PI))
      .mul(shadow.blocked(radial, h, path).oneMinus())
      .mul(solar.visibility(point))
    const pos = uv(radial)
    const wrap = (d: Node<'vec2'>) => vec2(d.x.sub(d.x.round()), d.y)
    const day = texture(earth.day, pos).grad(wrap(pos.dFdx()), wrap(pos.dFdy())).rgb
    const lamps = texture(earth.lights, pos).level(float(0)).r
    // Resolve the mixed albedo footprint as dry sediment at the waterline.
    // Grain modulates reflectance only. Normals remain C905's derivative.
    const rock = vec3(0.23, 0.154, 0.084)
    const cover = mix(rock, day, smoothstep(1, 155, h).mul(0.84))
    const grain = (scale: number) =>
      mx_noise_float(radial.mul(scale)).mul(
        smoothstep(0.4, 1.6, radial.fwidth().length().mul(scale)).oneMinus(),
      )
    const textureGain = grain(18000)
      .mul(0.45)
      .add(grain(95000).mul(0.43))
      .add(grain(415000).mul(0.38))
      .add(grain(1750000).mul(0.25))
      .add(1)
      .max(0)
    // Thin leaves transmit more of a grazing beam towards the observer.
    // Restrict this broad forward lobe to the local canopy. It uses the
    // same foreshortened, cloud- and terrain-shadowed beam as the soil.
    const grazing = normal.dot(dir).negate().saturate().oneMinus()
    const canopy = smoothstep(850, 3100, path)
      .oneMinus()
      .mul(smoothstep(1, 155, h))
    const sheen = dir.dot(sun).max(0).pow(8).mul(grazing.pow2()).mul(canopy)
    const reflectance = cover.mul(textureGain).mul(detail).min(0.85)
    const surface = reflectance.mul(direct.mul(sheen.mul(1.6).add(1)).add(sky)).add(
      vec3(1, 0.39, 0.11)
        .mul(lamps.pow2())
        .mul(0.14)
        .mul(smoothstep(-0.13, 0, mu).oneMinus())
        .div(flux),
    )
    return haze(dir, path, surface)
  }
  function haze(dir: V, path: F, surface: V) {
    const b = eye.dot(dir)
    const local = volume.detail(eye, dir, b, altitude, path)
    const column = volume.column(eye, dir, b, altitude, path, local)
    const cosine = dir.dot(sun).clamp(-1, 1)
    const g = p.g[0]
    const phaseM = float((1 - g * g) / (4 * Math.PI)).div(
      float(1 + g * g)
        .sub(cosine.mul(2 * g))
        .pow(1.5),
    )
    const phaseR = cosine
      .pow2()
      .add(1)
      .mul(3 / (16 * Math.PI))
    const air = vec3(0).toVar(),
      through = vec3(1).toVar()
    // Only the lower five kilometres. The ray descends to terrain, so
    // concentrate samples at its far end. Ozone starts above our envelope.
    const steps = 12
    const edge = (t: F) => t.div(steps).oneMinus().pow2().oneMinus().mul(path)
    Loop(steps, ({ i }) => {
      const x = edge(float(i)),
        y = edge(float(i).add(1))
      const q = eye.add(dir.mul(x.add(y).mul(0.5)))
      const z = q.length().sub(R).max(0)
      const l = light(z, normalize(q).dot(sun))
      const gas = vec3(...p.gas).mul(z.div(-p.scale).exp())
      const dust = vec3(...p.aerosol).mul(z.div(-p.height).exp())
      const aerosol = dust.mul(vec3(...p.albedo))
      const cell = column(x, y, light)
      const tau = gas.add(dust).mul(y.sub(x)).add(cell.tau)
      const emission = gas
        .mul(phaseR)
        .add(aerosol.mul(phaseM))
        .mul(l.beam)
        .add(gas.add(aerosol).mul(l.sky))
        .mul(y.sub(x))
        .add(cell.emission)
      const t = tau.negate().exp()
      air.addAssign(through.mul(t.oneMinus()).mul(emission.div(tau.max(1e-18))))
      through.mulAssign(t)
    })
    return air.add(through.mul(surface)).mul(flux)
  }
  const receiver = seaReceiver(coast, axis, altitude, shadow, (dir, path, n) => {
    const { sky } = light(float(0), n.dot(sun))
    const fresnel = n.dot(dir).negate().saturate().oneMinus().pow(5).mul(0.98).add(0.02)
    return haze(dir, path, sky.mul(mix(vec3(0.002, 0.014, 0.036), vec3(0.64), fresnel)))
  })
  return {
    land,
    colour: Fn(() => shade(vec3(1)))(),
    withDetail: (detail: V) => Fn(() => shade(detail))(),
    solar,
    shadow,
    receiver,
    update(position: Vector3, light: Vector3, distance: number, time: number) {
      motion.update(time)
      axis.value.copy(position).normalize()
      altitude.value = position.length() - R
      sun.value.copy(light)
      flux.value = (149597870700 / distance) ** 2
      angular.value = 695700000 / distance
    },
  }
}
