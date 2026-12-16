import {
  ACESFilmicToneMapping,
  LinearSRGBColorSpace,
  NoToneMapping,
  SRGBColorSpace,
} from 'three/webgpu'
import { Fn, renderOutput, vec4 } from 'three/tsl'

// Fixed in advance on synthetic colour ramps. At exposure 6, peak
// 0.16 still leaves headroom on the saturated red axis of the ACES fit.
// Keep its entire lower range. Above it compress distance to display
// white by a rational function of stops, faster for stronger channels.
// The 1/64 floor keeps even a zero channel moving towards white.
// No time, angle, frame statistic, pixel coordinate or object input.
export const shoulder = Fn(([sample]) => {
  const ratio = sample.r.max(sample.g).max(sample.b).div(0.16).max(1).toVar()
  const anchor = vec4(sample.rgb.div(ratio), sample.a)
  const base = renderOutput(anchor, ACESFilmicToneMapping, LinearSRGBColorSpace).rgb.toVar()
  const lift = base
    .add(1 / 64)
    .mul(ratio.log2())
    .toVar()
  const mapped = base.add(base.oneMinus().mul(lift.div(lift.add(1))))
  return renderOutput(vec4(mapped, sample.a), NoToneMapping, SRGBColorSpace)
})
