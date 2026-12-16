import type { Node } from 'three/webgpu'
import { atan, dFdx, dFdy, float, mix, smoothstep, texture, uint, vec2 } from 'three/tsl'
import type { CoastMaps } from '../../src/planet/coast'

type F = Node<'float'>

// Schlick approximation for a smooth air-water interface, F0 ≈ 2%.
// Roughness, incident light and atmospheric extinction are applied separately.
export function waterFresnel(facing: F) {
  return facing.saturate().oneMinus().pow(5).mul(0.98).add(0.02)
}

export function coastMask({ bits, area }: CoastMaps, n: Node<'vec3'>) {
  const r = n.xy.length()
  const lon = atan(n.y, r.equal(0).select(1, n.x))
  const lat = atan(n.z, r)
  const uv = vec2(lon.div(2 * Math.PI), lat.div(-Math.PI)).add(0.5)
  const size = vec2(8192, 4096)
  const p = uv.mul(size)
  const cell = p.floor()
  const t = p.fract()
  // Match C905's centred quadratic B-spline, including western neighbours
  // of column zero. R8 has exact byte recovery at nearest level zero.
  function at(i: number, j: number) {
    const x = cell.x.add(i).add(8192).mod(8192)
    const pos = vec2(x.div(8).floor(), cell.y.add(j)).add(0.5).div(vec2(1024, 4096))
    const byte = uint(texture(bits, pos).level(float(0)).r.mul(255).round())
    return float(byte.shiftRight(uint(x.mod(8))).bitAnd(uint(1)))
  }
  const blend = (a: F, b: F, c: F, w: F) =>
    b.add(a.sub(b).mul(w.oneMinus().pow2()).add(c.sub(b).mul(w.pow2())).mul(0.5))
  const line = (j: number) => blend(at(-1, j), at(0, j), at(1, j), t.x)
  const land = blend(line(-1), line(0), line(1), t.y)
  const wrap = (d: Node<'vec2'>) => vec2(d.x.sub(d.x.round()), d.y)
  const dx = wrap(dFdx(uv)),
    dy = wrap(dFdy(uv))
  const span = dx.mul(size).length().max(dy.mul(size).length())
  const far = texture(area, uv).grad(dx, dy).r
  // Suppress spurious longitudinal minification across a pole. C905's
  // cap is constant here, even when adjacent pixels span half the globe.
  const fade = smoothstep(1, 4, span).mul(smoothstep(0, Math.sin((4 * Math.PI) / 4096), r))
  const sea = mix(land, far, fade).oneMinus().saturate()
  return { land, sea }
}
