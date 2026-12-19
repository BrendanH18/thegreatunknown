import { DoubleSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { dot, float, length, mix, normalize, positionLocal, smoothstep, vec3 } from 'three/tsl'
import type { Body } from '../../src/core/contracts'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

export function rings(body: Body, sun: Direction, eye: Direction, light: Scalar) {
  if (!body.rings) return
  const inner = body.rings[0] / body.radius
  const outer = body.rings[1] / body.radius
  const saturn = body.id === 'saturn'
  // Normal optical depth, with footprint-filtered divisions and ringlets.
  function density(r: Scalar, cone: Scalar = float(0)) {
    const t = r.sub(inner).div(outer - inner)
    const pixel = t
      .fwidth()
      .mul(0.74)
      .add(cone.div(outer - inner))
      .max(0.00015)
    const edge = (x: number) => smoothstep(pixel.negate(), pixel, t.sub(x))
    const zone = (a: number, b: number) => edge(a).sub(edge(b))
    const ripple = (frequency: number) =>
      t
        .mul(frequency)
        .sin()
        .mul(smoothstep(0.6, 3, pixel.mul(frequency)).oneMinus())
    const fine = ripple(37)
      .mul(0.21)
      .add(ripple(79).mul(0.12))
      .add(ripple(143).mul(0.17))
      .add(ripple(397).mul(0.21))
      .add(ripple(1244).mul(0.24))
      .add(ripple(2963).mul(0.17))
    const tau = saturn
      ? zone(0, 0.28)
          .mul(0.061)
          .add(zone(0.097, 0.132).mul(0.094))
          .add(zone(0.24, 0.266).mul(0.14))
          .add(zone(0.28, 0.692).mul(0.68))
          .add(zone(0.315, 0.392).mul(0.22))
          .sub(zone(0.411, 0.436).mul(0.18))
          .add(zone(0.454, 0.676).mul(0.73))
          .add(zone(0.517, 0.552).mul(0.38))
          .sub(zone(0.643, 0.648).mul(0.49))
          .add(zone(0.692, 0.762).mul(0.027))
          .add(zone(0.731, 0.748).mul(0.021))
          .add(zone(0.762, 1).mul(0.41))
          .add(zone(0.79, 0.869).mul(0.085))
          .sub(zone(0.937, 0.944).mul(0.392))
          .sub(zone(0.988, 0.991).mul(0.36))
      : body.id === 'uranus'
        ? zone(0, 1)
            .mul(0.001)
            .add(zone(0.03, 0.048).mul(0.12))
            .add(zone(0.079, 0.095).mul(0.06))
            .add(zone(0.305, 0.321).mul(0.24))
            .add(zone(0.412, 0.425).mul(0.2))
            .add(zone(0.573, 0.583).mul(0.22))
            .add(zone(0.62, 0.633).mul(0.14))
            .add(zone(0.694, 0.714).mul(0.27))
            .add(zone(0.879, 0.89).mul(0.23))
            .add(zone(0.979, 1).mul(0.43))
        : body.id === 'neptune'
          ? zone(0, 0.09)
              .mul(0.008)
              .add(zone(0.522, 0.538).mul(0.032))
              .add(zone(0.54, 0.73).mul(0.006))
              .add(zone(0.949, 0.961).mul(0.012))
              .add(zone(0.989, 1).mul(0.066))
          : zone(0, 1)
              .mul(body.id === 'jupiter' ? 0.002 : 0.019)
              .add(zone(0.943, 1).mul(body.id === 'jupiter' ? 0.008 : 0.026))
    return { tau: tau.max(0).mul(fine.add(1)), fine }
  }
  const sine = sun.z.abs().max(0.001)
  const p = positionLocal
  const toward = dot(p, sun).min(0)
  const miss = length(p.sub(sun.mul(toward)))
  // Undo the local photographic exposure to recover the apparent
  // angular solar radius in Sol. The same finite source softens both
  // the planet's shadow on the annulus and the annulus on the planet.
  const angular =
    body.parentId === 'sun' ? light.pow(1 / 0.18).mul(695700000 / 149597870700) : float(0.0006)
  const blur = miss.fwidth().mul(1.32).add(toward.abs().mul(angular)).max(0.0001)
  const daylight = smoothstep(blur.negate(), blur, miss.sub(1))
  const view = normalize(eye.sub(p)).z.abs().max(0.012)
  const { tau, fine } = density(length(p.xy))
  // Single scattering integrated through a slab of ice and dust. Use
  // its limit at equal secants to avoid cancellation in transmission.
  const x = tau.div(sine)
  const y = tau.div(view)
  const alpha = y.negate().exp().oneMinus()
  const reflected = x.add(y).negate().exp().oneMinus().mul(sine).div(sine.add(view))
  const delta = x.sub(y).abs()
  const ratio = delta
    .lessThan(0.001)
    .select(1, delta.negate().exp().oneMinus().div(delta.max(0.001)))
  const transmitted = x.min(y).negate().exp().mul(y).mul(ratio)
  const front = smoothstep(-0.009, 0.009, sun.z.mul(eye.z.sign()))
  const scatter = mix(transmitted.mul(0.71), reflected, front).div(alpha.max(0.00001))
  const ice = mix(
    vec3(0.412, 0.323, 0.254),
    vec3(1.026, 0.948, 0.819),
    smoothstep(0.019, 1.61, tau),
  ).mul(fine.mul(0.18).add(0.973))
  const bounce = float(0.046).div(dot(p, p))
  const mat = new MeshBasicNodeMaterial({ side: DoubleSide, transparent: true, depthWrite: false })
  mat.forceSinglePass = true
  mat.colorNode = ice.mul(daylight.mul(scatter).mul(1.16).add(bounce)).mul(light)
  mat.opacityNode = alpha
  // Intersect a ray from the visible surface with the equatorial plane.
  const n = normalize(positionLocal)
  const travel = n.z.negate().mul(sun.z.sign()).div(sine)
  const hit = length(n.xy.add(sun.xy.mul(travel)))
  const shade = density(hit, travel.abs().mul(angular).div(sine)).tau.div(sine).negate().exp()
  const crossing = smoothstep(0, 0.035, travel).mul(smoothstep(0, 0.01, sun.z.abs()))
  return { mat, inner, outer, transmission: mix(float(1), shade, crossing) }
}
