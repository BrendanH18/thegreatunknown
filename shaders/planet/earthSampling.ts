import type { Node, Texture, TextureNode } from 'three/webgpu'
import {
  Fn,
  atan,
  dFdx,
  dFdy,
  float,
  length,
  mix,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec4,
} from 'three/tsl'

type Direction = Node<'vec3'>
type Scalar = Node<'float'>

// Explicit filtering for the ground maps. Most near-orbit fragments
// magnify them. Use one trilinear tap there and for unlit albedo. For
// an oblique footprint, integrate along its principal axis with up
// to four taps, opening each pair continuously as the footprint grows.
function groundFilter(
  map: Texture,
  uv: Node<'vec2'>,
  dx: Node<'vec2'>,
  dy: Node<'vec2'>,
  quality: Scalar,
) {
  const scale = uniform(map.width)
  const x = dx.mul(vec2(1, 0.5)).mul(scale)
  const y = dy.mul(vec2(1, 0.5)).mul(scale)
  const a = x.dot(x)
  const b = y.dot(y)
  const c = x.dot(y).mul(2)
  const delta = a.sub(b)
  const span = delta.pow2().add(c.pow2()).sqrt()
  const major = a.add(b).add(span).mul(0.5)
  const minor = a.add(b).sub(span).mul(0.5).max(1)
  const aniso = uniform(map.anisotropy)
  const ratio = major.div(minor).min(aniso.pow2()).max(1)
  const taps = mix(float(1), ratio, quality)
  const lod = major.div(taps).max(1).log2().mul(0.5)
  const read = (p: Node<'vec2'>) => texture(map, p).level(lod)
  const alongX = a.greaterThan(b)
  const k = c.div(delta.abs().add(span).max(1e-8))
  const axis = alongX.select(dx, dy).add(alongX.select(dy, dx).mul(k)).div(k.pow2().add(1).sqrt())
  const pair = (d: Scalar) => {
    const offset = axis.mul(d)
    return read(uv.add(offset))
      .add(read(uv.sub(offset)))
      .mul(0.5)
  }
  const spacing = smoothstep(1, 4, taps).mul(0.25)
  const spread = smoothstep(4, 16, taps).mul(0.125)
  const four = pair(spacing.add(spread))
    .add(pair(spacing.sub(spread)))
    .mul(0.5)
  return taps.greaterThan(1).select(taps.greaterThan(4).select(four, pair(spacing)), read(uv))
}

// Presentation only. Shoreline safety belongs to the landing map.
export function oceanTint(base: Node<'vec3'>) {
  return smoothstep(0.001, 0.004, base.b.sub(base.r.max(base.g))).mul(
    smoothstep(0.008, 0.055, base.r).oneMinus(),
  )
}

// Longitude increases east from +X. Supply periodic U derivatives explicitly:
// implicit mip selection would smear a whole hemisphere across the date line.
export function project(n: Direction) {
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
  function polar(map: Texture, value: Node<'vec4'>) {
    // Promotion changes the pole width, but can use the same program.
    const width = uniform(Math.sin(Math.PI / map.width))
    const pole = horizontal.lessThan(width).select(texture(map, axis).level(float(0)), vec4(0))
    return mix(pole, value, smoothstep(0, width, horizontal))
  }

  function coverage(map: Texture, visible?: Node<'bool'>) {
    // MODIS coverage is deliberately soft. One trilinear read at the
    // longer screen-space derivative suffices for the cloud and shadow.
    const mapped = texture(map, uv)
    const size = uniform(map.width)
    const level = (u: Node<'vec2'>, v: Node<'vec2'>) => {
      const x = u.mul(vec2(1, 0.5)),
        y = v.mul(vec2(1, 0.5))
      return x.dot(x).max(y.dot(y)).mul(size.pow2()).max(1).log2().mul(0.5)
    }
    if (!visible) return polar(map, mapped.level(level(dx, dy)))
    // Assign explicitly. In r187 a gradient used only by a texture read
    // otherwise moves inside the nonuniform branch, breaking edge quads.
    // Pass the texture as an input so admission can inspect it before use.
    return Fn(([image]: [TextureNode]) => {
      const gradients = vec4(0).toVar()
      gradients.assign(vec4(dx, dy))
      const filtered = image.level(level(gradients.xy, gradients.zw))
      return visible.select(polar(map, filtered), vec4(0))
    })(mapped)
  }
  return {
    surface: (map: Texture, quality: Scalar) => polar(map, groundFilter(map, uv, dx, dy, quality)),
    blur: (map: Texture, level: Scalar) => polar(map, texture(map, uv).level(level)),
    coverage,
  }
}

// At the north pole the MODIS mosaic converges to different values by
// longitude. Fade to local mean cover over the last few degrees.
export function cloudCover(map: Texture, n: Direction, visible?: Node<'bool'>) {
  return mix(project(n).coverage(map, visible).r, 0.43, smoothstep(0.997, 0.99998, n.z))
}

// Interpolate a body-fixed lattice in 3D so neither the poles nor the
// antimeridian need special handling. Evaluate the four corners of each
// horizontal slice together. Keep the footprint outside the branch.
const lattice = Fn(
  ([p]: [Direction]) => {
    const cell = p.floor()
    const weights = p.fract().smoothstep(0, 1)
    const plane = (z: number) => {
      const layer = cell.z.add(z)
      const key = vec4(cell.x)
        .add(vec4(0, 1, 0, 1))
        .mul(0.61307)
        .add(
          vec4(cell.y)
            .add(vec4(0, 0, 1, 1))
            .mul(0.43817),
        )
        .add(layer.mul(0.28657))
        .fract()
      const data = key.mul(key.add(1.71)).mul(83.57).fract()
      const line = mix(data.xz, data.yw, weights.x)
      return mix(line.x, line.y, weights.y)
    }
    return mix(plane(0), plane(1), weights.z).sub(0.5)
  },
  { name: 'earthLattice', type: 'float', inputs: [{ name: 'point', type: 'vec3' }] },
)

export function grain(p: Direction, amount: Scalar) {
  return amount.greaterThan(0).select(lattice(p).mul(amount), float(0))
}
