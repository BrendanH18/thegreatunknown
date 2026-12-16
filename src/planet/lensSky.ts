import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipMapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three/webgpu'
import type { Star, Vec3 } from '../core/contracts'

const tenPc = 3.085677581491367e17
const pi = Math.PI
// Linear display units per steradian, before lensing, exposure and bloom.
// A zero apparent V star integrates to this Y over its entire footprint.
export const zeroFlux = 0.0001

export async function lensSky(
  stars: readonly Star[],
  eye: Readonly<Vec3>,
  primary: string,
  tier: 'detail' | 'compact',
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  if (stars.length > 16384) throw RangeError('Oversized C903 sky')
  const h = tier === 'detail' ? 1024 : 512
  const w = 2 * h
  const step = pi / h
  const sigma = step
  const radius = 4 * sigma
  const field = new Float32Array(w * h * 4)
  const band = (nm: number, t: number) =>
    Math.expm1(14387769 / nm / 6600) / Math.expm1(14387769 / nm / t)
  let skipped = 0,
    catalogue = 0,
    flux = 0
  let slice = performance.now()
  const pause = async () => {
    await new Promise<void>((done) => setTimeout(done, 0))
    signal.throwIfAborted()
    slice = performance.now()
  }

  for (const star of stars) {
    if (performance.now() - slice > 6) await pause()
    const x = star.position.x - eye.x,
      y = star.position.y - eye.y,
      z = star.position.z - eye.z
    const range = Math.hypot(x, y, z)
    if (star.id === primary || star.temperature <= 0 || range === 0) {
      skipped++
      continue
    }
    const power = zeroFlux * 10 ** (-0.4 * star.absoluteMagnitude) * (tenPc / range) ** 2
    if (!Number.isFinite(power + star.temperature + range))
      throw RangeError('Invalid stellar sample')
    if (star.id.startsWith('hyg/')) catalogue++
    flux += power
    const t = Math.max(1500, Math.min(50000, star.temperature))
    const r = band(610, t),
      g = band(550, t),
      b = band(465, t)
    const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const lat = Math.atan2(z, Math.hypot(x, y))
    const i = (Math.atan2(y, x) + pi) / step - 0.5,
      j = (lat + pi / 2) / step - 0.5
    // Spherical Gaussian, truncated at four sigma. Integrate actual texel
    // solid angles, including caps covering a pole and stars on the seam.
    const lon = Math.abs(lat) + radius >= pi / 2 ? pi : Math.asin(Math.sin(radius) / Math.cos(lat))
    const start = Math.ceil(i - lon / step)
    const stop = Math.min(start + w - 1, Math.floor(i + lon / step))
    const points: number[] = []
    let integral = 0
    for (
      let v = Math.max(0, Math.ceil(j - radius / step));
      v <= Math.min(h - 1, j + radius / step);
      v++
    ) {
      const l = (v + 0.5) * step - pi / 2
      const area = 2 * Math.sin(step / 2) * Math.cos(l) * step
      for (let u = start; u <= stop; u++) {
        const chord =
          1 - (Math.sin(l) * Math.sin(lat) + Math.cos(l) * Math.cos(lat) * Math.cos((u - i) * step))
        if (chord > 1 - Math.cos(radius)) continue
        const weight = Math.exp(-chord / (sigma * sigma))
        integral += area * weight
        points.push(4 * (v * w + ((u + w) % w)), weight)
      }
    }
    for (let k = 0; k < points.length; k += 2) {
      const p = points[k]!
      const q = (points[k + 1]! * power) / (integral * Y)
      field[p] = field[p]! + q * r
      field[p + 1] = field[p + 1]! + q * g
      field[p + 2] = field[p + 2]! + q * b
    }
  }

  const pixels = new Uint16Array(field.length)
  let underflow = 0,
    storedFlux = 0,
    area = 0
  const weights = [0.2126, 0.7152, 0.0722, 0]
  for (let p = 0; p < field.length; p++) {
    if (!(p % (4 * w))) area = 2 * Math.sin(step / 2) * step * Math.sin((p / (4 * w) + 0.5) * step)
    if (!(p % 262144) && performance.now() - slice > 6) await pause()
    const value = field[p]!
    if (!value) continue
    if (value > 65504) throw RangeError('Stellar HDR overflow')
    pixels[p] = DataUtils.toHalfFloat(value)
    storedFlux += area * weights[p % 4]! * DataUtils.fromHalfFloat(pixels[p]!)
    if (!pixels[p]) underflow++
  }
  signal.throwIfAborted()
  const texture = new DataTexture(pixels, w, h, RGBAFormat, HalfFloatType)
  texture.wrapS = RepeatWrapping
  texture.minFilter = LinearMipMapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  let bytes = 0
  for (let width = w; width; width >>= 1) bytes += width * Math.max(1, width >> 1) * 8
  const proof = Object.freeze({
    rows: stars.length,
    skipped,
    catalogue,
    flux,
    storedFlux,
    underflow,
    sigma,
    width: w,
    height: h,
    bytes,
    decoded: pixels.byteLength,
    scratch: field.byteLength,
  })
  return { texture, proof }
}
