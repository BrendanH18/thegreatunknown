import type { Node, Texture } from 'three/webgpu'
import {
  Fn,
  Loop,
  If,
  float,
  vec2,
  vec3,
  vec4,
  positionGeometry,
  normalize,
  mix,
  smoothstep,
  texture,
  atan,
  uvec4,
  uint,
  bitXor,
  shiftRight,
  screenUV,
} from 'three/tsl'
import type { sunsetMaterial } from '../../../shaders/planet/sunset'
import type { SunsetMaps } from '../sunset'
import { width, rows, type Profile } from './tables'

// The frozen C1905 material exposes radiance but not throughput. Mirror its
// column sampling here until the two studies can share a shader module.
// No second illumination pass. Only the density is needed for extinction.
type V = Node<'vec3'>
type F = Node<'float'>

// C1205 longitude gradient and pole reconstruction, south-first imagery.
function sample(map: Texture, n: V) {
  const r = n.xy.length()
  const uv = vec2(
    atan(n.y, r.equal(0).select(1, n.x)).div(2 * Math.PI),
    atan(n.z, r).div(Math.PI),
  ).add(0.5)
  const wrap = (d: Node<'vec2'>) => vec2(d.x.sub(d.x.round()), d.y)
  const pixel = texture(map, uv).grad(wrap(uv.dFdx()), wrap(uv.dFdy()))
  const pole = texture(map, vec2(0.5, n.z.greaterThan(0).select(1, 0))).level(float(0))
  return mix(pole, pixel, smoothstep(0, Math.sin(Math.PI / map.width), r))
}

// Three supports uvec4 bit operations. Its current declarations list
// only scalar overloads. Keep the two vector overloads local.
type U = Node<'uvec4'>
const xor = bitXor as unknown as (a: U, b: U) => U
const shift = shiftRight as unknown as (a: U, b: U) => U
// Repeatable 3D value noise. Hash two horizontal quads in parallel.
// Pack signed cells through signed ints before wrapping to uint.
function noise(n: V, k: number, footprint = n) {
  const p = n.mul(k),
    q = p.floor(),
    s = p.fract(),
    w = s.mul(s).mul(s.mul(-2).add(3))
  const x = uint(q.x.toInt()),
    y = uint(q.y.toInt()),
    z = uint(q.z.toInt())
  const xy = xor(
    uvec4(x)
      .add(uvec4(0, 1, 0, 1))
      .mul(uint(1597334677)),
    uvec4(y)
      .add(uvec4(0, 0, 1, 1))
      .mul(uint(3812015801)),
  )
  function plane(d: number) {
    const hash = xor(xy, uvec4(z.add(uint(d))).mul(uint(2798796415)))
    const a = xor(hash, shift(hash, uvec4(16))).mul(uint(2246822519))
    const entries = vec4(xor(a, shift(a, uvec4(13))))
      .mul(1 / 2147483648)
      .sub(1)
    const line = mix(entries.xz, entries.yw, w.x)
    return mix(line.x, line.y, w.y)
  }
  return mix(plane(0), plane(1), w.z).mul(
    smoothstep(0.45, 1.55, footprint.fwidth().length().mul(k)).oneMinus(),
  )
}

export function transmitSky(
  p: Profile,
  u: ReturnType<typeof sunsetMaterial>,
  { earth, tables }: SunsetMaps,
  background: Texture,
) {
  const { axis, height, clouds, sun, angular, forward, right, up, material } = u
  const R = p.radius,
    r = height.add(R)
  const eye = axis.mul(r)
  const C = (h: number) => height.sub(h).mul(r.add(R + h))
  const btm = C(0)
  const plane = forward.add(right.mul(positionGeometry.x)).add(up.mul(positionGeometry.y))
  const ray = normalize(plane)
  const b = r.mul(ray.dot(axis))
  const tangent = btm.sqrt()
  const hit = b.lessThanEqual(tangent.negate())
  function weather(n: V) {
    const base = mix(sample(earth.cloud, n).r, 0.43, smoothstep(0.997, 0.99998, n.z))
    // Rotate and advect successive octaves in 3D to avoid a latitude
    // grid. Use the original footprint to avoid differentiating gradients.
    const turn = (p: V) =>
      vec3(p.dot(vec3(2, 2, 1)), p.dot(vec3(-2, 1, 2)), p.dot(vec3(1, -2, 2))).div(3)
    const q = turn(n)
    const warp = noise(q, 931).mul(0.00072)
    const flow = q.add(vec3(0.72, -0.83, 0.45).mul(warp))
    const fine = turn(flow)
    const detail = noise(flow, 430, n)
      .add(noise(fine, 1730, n).mul(0.87))
      .add(noise(flow, 5830, n).mul(0.68))
      .add(noise(fine, 19500, n).mul(0.45))
      .add(noise(n, 56200).mul(0.3))
    return smoothstep(0.095, 1.12, base.mul(detail.mul(0.57).add(1)).add(detail.mul(0.105)))
  }

  const incoming = Fn(() => {
    // Move an exterior observer to the *incoming* atmosphere intersection.
    // Sampling the outgoing cosine instead loses the far half of the chord.
    const exit = b.pow2().sub(C(p.top)).max(0).sqrt()
    const start = b.negate().sub(exit).max(0)
    const end = exit.sub(b).max(start)
    const outer = b.pow2().sub(C(6400)).max(0).sqrt()
    const inner = b.pow2().sub(C(4000)).max(0).sqrt()
    function layer(lo: F, hi: F) {
      const x = lo.sub(b).clamp(start, end)
      const y = hi.sub(b).clamp(start, end)
      const pos = eye.add(ray.mul(x.add(y).mul(0.5)))
      const normal = normalize(pos)
      const local = weather(normal).toVar()
      // A grazing branch can be 175 km long. Sampling one weather
      // column there can open an implausible slit through the whole deck.
      // Average in optical depth, tapering at the bottom and top.
      const path = y.sub(x)
      const mean = float(0).toVar()
      If(path.greaterThan(18000), () => {
        Loop(10, ({ i }) => {
          const along = x.add(path.mul(float(i).add(0.5).div(10)))
          const point = eye.add(ray.mul(along))
          const dir = normalize(point)
          const r = dir.xy.length()
          const uv = vec2(
            atan(dir.y, r.equal(0).select(1, dir.x)).div(2 * Math.PI),
            atan(dir.z, r).div(Math.PI),
          ).add(0.5)
          const value = texture(earth.cloud, uv).level(float(0)).r
          const base = mix(value, 0.43, smoothstep(0.997, 0.99998, dir.z))
          const weight = point
            .length()
            .sub(R + 5200)
            .div(1200)
            .pow2()
            .oneMinus()
            .saturate()
          mean.addAssign(smoothstep(0.095, 1.12, base).pow2().mul(weight).mul(0.15))
        })
      })
      const weight = mix(local.pow2(), mean, smoothstep(18000, 65000, path))

      return weight.mul(path)
    }
    const tau = layer(outer.negate(), inner.negate())
      .add(layer(inner, outer))
      .mul(clouds)
      .mul(2.45 / 2400)
    const h = height.min(p.top)
    const mu = height.greaterThan(p.top).select(exit.negate().div(R + p.top), b.div(r))
    const low = h
      .mul(h.add(2 * R))
      .sqrt()
      .negate()
      .div(h.add(R))
    const x = mu.sub(low).div(low.oneMinus()).saturate().mul(1.1).add(0.0025).sqrt().sub(0.05)
    const uv = vec2(x, h.div(p.top).sqrt())
      .mul(vec2(width - 1, rows - 1))
      .add(0.5)
      .div(vec2(width, rows))
    const clear = texture(tables.direct, uv).level(float(0)).rgb
    const gas = end.greaterThan(start).select(clear, vec3(1))
    // Source pixels already contain the C1702 point spread function.
    // Test the centre ray against both opaque discs; no second solar halo.
    const blocked = hit.or(ray.sub(sun).length().lessThanEqual(angular))
    const sky = texture(background, screenUV).level(float(0)).rgb
    return blocked.select(vec3(0), sky.mul(gas).mul(tau.negate().exp()))
  })()
  material.colorNode = (material.colorNode as V).add(incoming)
}
