import { Matrix4, Vector2, type Texture, type Node } from 'three/webgpu'
import { float, mix, texture, uniform, uv, vec2, vec4 } from 'three/tsl'

export function motionUniforms(width: number, height: number) {
  return {
    size: uniform(new Vector2(width, height)),
    ray: uniform(new Vector2()),
    near: uniform(0),
    logRange: uniform(0),
    previous: uniform(new Matrix4()),
    feedback: uniform(0),
  }
}

// One rigid foreground over a separately drawn, unjittered sky. History
// stores scene radiance and positive view depth in metres (zero = sky).
export function resolveMotion(
  color: Texture,
  depth: Texture,
  history: Texture,
  { size, ray, near, logRange, previous, feedback }: ReturnType<typeof motionUniforms>,
) {
  const here = uv()
  const centre = texture(color, here).rgb
  let low = centre,
    high = centre,
    closest = texture(depth, here).r
  // Dilate the foreground by one texel for partial silhouette coverage.
  // Outside this footprint a newly uncovered sky always wins immediately.
  for (const [x, y] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const point = here.add(vec2(x, y).div(size)).clamp()
    const sample = texture(color, point).rgb
    low = low.min(sample)
    high = high.max(sample)
    closest = closest.min(texture(depth, point).r)
  }
  const metres = closest.mul(logRange).exp2().mul(near)
  const z = closest.lessThan(1).and(metres.lessThan(2048)).select(metres, float(0))
  // Histories are on the *unjittered* pixel grid. Reproject the pixel
  // centre, not the jittered ray used to sample coverage this frame.
  const xy = here.mul(2).sub(1).mul(ray).mul(z)
  const clip = previous.mul(vec4(xy, z.negate(), 1))
  const old = clip.xy.div(clip.w.max(0.00001)).mul(vec2(0.5, -0.5)).add(0.5)
  const velocity = old.sub(here).mul(size).length()
  const valid = z
    .greaterThan(0)
    .and(clip.w.greaterThan(0))
    .and(old.x.min(old.y).greaterThanEqual(0))
    .and(old.x.max(old.y).lessThanEqual(1))
    .and(velocity.lessThan(3))
  // Bilinear colour only among matching depths. Filtering depth first
  // could admit two wholly unrelated surfaces at their mean distance.
  const p = old.clamp().mul(size).sub(0.5)
  const fraction = p.fract()
  let total: Node<'float'> = float(0)
  let filtered = centre.mul(0)
  for (const x of [0, 1])
    for (const y of [0, 1]) {
      const at = p
        .floor()
        .add(vec2(x + 0.5, y + 0.5))
        .div(size)
      const tap = texture(history, at)
      const area = (x ? fraction.x : fraction.x.oneMinus()).mul(
        y ? fraction.y : fraction.y.oneMinus(),
      )
      const w = tap.a.sub(clip.w).abs().lessThan(clip.w.mul(0.035)).select(area, float(0))
      total = total.add(w)
      filtered = filtered.add(tap.rgb.mul(w))
    }
  const prior = filtered.div(total.max(0.0001)).clamp(low, high)
  // Fractional reprojection repeatedly resamples thin lines. Shorten
  // history as soon as motion starts to limit diffusion of instruments.
  const trust = feedback
    .min(float(0.84).sub(velocity.smoothstep(0.02, 0.25).mul(0.16)))
    .mul(total.smoothstep(0.15, 0.85))
    .mul(velocity.smoothstep(0.8, 3).oneMinus())
  return vec4(mix(centre, prior, valid.select(trust, float(0))), z)
}
