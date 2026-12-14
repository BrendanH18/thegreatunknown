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
  function density(r: Scalar) {
    const t = r.sub(inner).div(outer - inner)
    const pixel = t.fwidth().max(0.0003)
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
    const tau = saturn
      ? zone(0, 0.28)
          .mul(0.105)
          .add(zone(0.28, 0.692).mul(0.79))
          .add(zone(0.46, 0.676).mul(0.62))
          .add(zone(0.692, 0.762).mul(0.049))
          .add(zone(0.762, 1).mul(0.49))
          .sub(zone(0.937, 0.944).mul(0.44))
      : zone(0, 1)
          .mul(body.id === 'jupiter' ? 0.003 : 0.019)
          .add(zone(0.976, 1).mul(body.id === 'uranus' ? 0.38 : 0.026))
    return tau.max(0).mul(fine.add(1))
  }
  const sine = sun.z.abs().max(0.001)
  const p = positionLocal
  const toward = dot(p, sun).min(0)
  const miss = length(p.sub(sun.mul(toward)))
  const blur = miss.fwidth().max(0.002)
  const daylight = smoothstep(blur.negate(), blur, miss.sub(1))
  const view = normalize(eye.sub(p)).z.abs().max(0.012)
  const tau = density(length(p.xy))
  const depth = tau.div(view)
  const front = smoothstep(-0.01, 0.01, sun.z.mul(eye.z.sign()))
  const ice = mix(vec3(0.35, 0.267, 0.205), vec3(1.16, 1.04, 0.89), tau.mul(0.64).saturate())
  const backlit = tau.div(sine).negate().exp().mul(0.54)
  const scatter = mix(backlit, sine.div(sine.add(view)).mul(1.54), front)
  const mat = new MeshBasicNodeMaterial({ side: DoubleSide, transparent: true, depthWrite: false })
  mat.forceSinglePass = true
  mat.colorNode = ice.mul(daylight.mul(scatter).mul(light).add(0.004))
  mat.opacityNode = depth.negate().exp().oneMinus()
  // Intersect a ray from the visible surface with the equatorial plane.
  const n = normalize(positionLocal)
  const travel = n.z.negate().mul(sun.z.sign()).div(sine)
  const hit = length(n.xy.add(sun.xy.mul(travel)))
  const shade = density(hit).div(sine).negate().exp()
  const crossing = smoothstep(0, 0.035, travel).mul(smoothstep(0, 0.01, sun.z.abs()))
  return { mat, inner, outer, transmission: mix(float(1), shade, crossing) }
}
