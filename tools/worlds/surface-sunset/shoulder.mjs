import {
  ACESFilmicToneMapping,
  LinearSRGBColorSpace,
  NoToneMapping,
  SRGBColorSpace,
} from 'three/webgpu'
import {
  Fn,
  If,
  float,
  logarithmicDepthToViewZ,
  mix,
  renderOutput,
  screenUV,
  smoothstep,
  texture,
  vec2,
  vec4,
} from 'three/tsl'

// Fixed in advance on synthetic colour ramps. At exposure 6, peak
// 0.16 still leaves headroom on the saturated red axis of the ACES fit.
// Keep its entire lower range. Above it compress distance to display
// white by a rational function of stops, faster for stronger channels.
// The 1/64 floor keeps even a zero channel moving towards white.
// No time, angle, frame statistic, pixel coordinate or object input.
const displayLinear = Fn(([sample]) => {
  const ratio = sample.r.max(sample.g).max(sample.b).div(0.16).max(1).toVar()
  const anchor = vec4(sample.rgb.div(ratio), sample.a)
  const base = renderOutput(anchor, ACESFilmicToneMapping, LinearSRGBColorSpace).rgb.toVar()
  const lift = base
    .add(1 / 64)
    .mul(ratio.log2())
    .toVar()
  return base.add(base.oneMinus().mul(lift.div(lift.add(1))))
})

const encode = (rgb, alpha) => renderOutput(vec4(rgb, alpha), NoToneMapping, SRGBColorSpace)
export const shoulder = Fn(([sample]) => encode(displayLinear(sample), sample.a))

// At the supported site C4105 measured reflected radiances near 0.0001
// per channel at sunset. Stock ACES rounds these to black. Give the
// foreground a softer toe at display time, bounded by 0.00864 per channel.
// True zero remains zero. Fade out over the meadow's visible range so
// neither the distant silhouette nor the warm sky changes exposure.
export function previewOutput(hdr, camera, ridge, solar) {
  const sample = texture(hdr.texture)
  const z = texture(hdr.depthTexture).r
  const distance = logarithmicDepthToViewZ(z, float(camera.near), float(camera.far)).negate()
  const near = smoothstep(650, 3400, distance).oneMinus()
  const rgb = sample.rgb.max(0)
  const toe = rgb.mul(0.00864).div(rgb.add(0.00024))
  const original = rgb.add(toe.mul(near))
  if (!ridge) return shoulder(vec4(original, sample.a))

  // The opaque terrain mesh covers whole sample centres. At the slow
  // resolution its shallow crest otherwise jumps a full display row.
  // Resolve fractional area only on adjacent sky/ground depth pairs.
  const w = ridge.map.width
  const u = screenUV.x
    .mul(w - 1)
    .add(0.5)
    .div(w)
  const crest = texture(ridge.map, vec2(u, 0.5)).r.add(ridge.origin)
  const ground = z.lessThan(1)
  const fraction = screenUV.y.sub(crest).mul(hdr.height).add(0.5).saturate()
  const offset = ground.select(-1 / hdr.height, 1 / hdr.height)
  const next = screenUV.add(vec2(0, offset))
  const opposite = texture(hdr.depthTexture, next).r.lessThan(1).notEqual(ground)
  const blend = ground.select(fraction.oneMinus(), fraction)
  const across = texture(hdr.texture, next)
  const resolved = mix(original, across.rgb, opposite.select(blend, 0))
  if (!solar) return shoulder(vec4(resolved, 1))

  // Even a sliver of transmitted sunlight can saturate the shoulder.
  // Resolve covered and clear sky separately, then average *display*
  // light. Alpha carries the actual uncovered fraction from the march.
  // RGB remains its full HDR integral, including clouds and extinction.
  return Fn(() => {
    const result = displayLinear(vec4(resolved, 1)).toVar()
    const edge = opposite.and(blend.greaterThan(0))
    const sky = ground.select(across, sample)
    const clear = sky.a.saturate()
    If(ground.not().or(edge).and(clear.lessThan(1)), () => {
      const light = displayLinear(vec4(sky.rgb, 1)).toVar()
      If(clear.greaterThan(0), () => {
        // Approximate the unobscured air at the same elevation from
        // either side of the disc. Step one projected diameter plus
        // the sample filter. Never import ground or add solar energy.
        const dx = solar.angular
          .div(solar.right.length())
          .mul(1.08)
          .add(2 / hdr.width)
        const pos = ground.select(next, screenUV)
        const air = (sign) => {
          const uv = pos.add(vec2(dx.mul(sign), 0))
          const visible = texture(hdr.depthTexture, uv).level(0).r.equal(1)
          return visible.select(texture(hdr.texture, uv).level(0).rgb, sky.rgb)
        }
        const background = air(-1).add(air(1)).mul(0.5).min(sky.rgb)
        const disc = sky.rgb.sub(background.mul(clear)).div(clear.oneMinus())
        light.assign(mix(displayLinear(vec4(disc, 1)), displayLinear(vec4(background, 1)), clear))
      })
      const land = ground.select(original, across.rgb)
      result.assign(mix(light, displayLinear(vec4(land, 1)), edge.select(fraction, 0)))
    })
    return encode(result, 1)
  })()
}
