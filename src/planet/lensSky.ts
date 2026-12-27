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
import { band } from '../render/skyColour'

const tenPc = 3.085677581491367e17
const pi = Math.PI
// Linear display units per steradian, before lensing, exposure and bloom.
// A zero apparent V star integrates to this Y over its entire footprint.
export const zeroFlux = 0.0001

const bandRows = 32
const luminance = [0.2126, 0.7152, 0.0722]

interface SkyBand {
  field: Float32Array
  offsets: Uint32Array
  weights: Float64Array
  h: number
  w: number
  step: number
  sigma: number
  radius: number
  cutoff: number
}

// Keep the original star order for Float32 additions. A star on a
// band boundary still uses one whole footprint for normalisation.
function accumulate(
  work: SkyBand,
  first: number,
  lat: number,
  j: number,
  power: number,
  i: number,
  t: number,
) {
  const { field, h, w, step, sigma, radius, cutoff, offsets, weights } = work
  const r = band(610, t),
    g = band(550, t),
    b = band(465, t)
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  // Spherical Gaussian, truncated at four sigma. Integrate actual texel
  // solid angles, including caps covering a pole and stars on the seam.
  const cosLat = Math.cos(lat)
  const sinLat = Math.sin(lat)
  const lon = Math.abs(lat) + radius >= pi / 2 ? pi : Math.asin(Math.sin(radius) / cosLat)
  const start = Math.ceil(i - lon / step)
  const stop = Math.min(start + w - 1, Math.floor(i + lon / step))
  let count = 0
  let integral = 0
  for (
    let v = Math.max(0, Math.ceil(j - radius / step));
    v <= Math.min(h - 1, j + radius / step);
    v++
  ) {
    const l = (v + 0.5) * step - pi / 2
    const area = 2 * Math.sin(step / 2) * Math.cos(l) * step
    const north = Math.sin(l) * sinLat
    const horizontal = Math.cos(l) * cosLat
    for (let u = start; u <= stop; u++) {
      const chord = 1 - (north + horizontal * Math.cos((u - i) * step))
      if (chord > cutoff) continue
      const weight = Math.exp(-chord / (sigma * sigma))
      integral += area * weight
      if (v < first || v >= first + bandRows) continue
      offsets[count] = 3 * ((v - first) * w + ((u + w) % w))
      weights[count++] = weight
    }
  }
  for (let k = 0; k < count; k++) {
    const p = offsets[k]!
    const q = (weights[k]! * power) / (integral * Y)
    field[p] = field[p]! + q * r
    field[p + 1] = field[p + 1]! + q * g
    field[p + 2] = field[p + 2]! + q * b
  }
}

function writeBand(
  pixels: Uint16Array,
  field: Float32Array,
  first: number,
  w: number,
  step: number,
  totals: { underflow: number; storedFlux: number },
) {
  let { underflow, storedFlux } = totals
  for (let v = first; v < first + bandRows; v++) {
    const area = 2 * Math.sin(step / 2) * step * Math.sin((v + 0.5) * step)
    for (let i = v * w; i < (v + 1) * w; i++) {
      for (let c = 0; c < 3; c++) {
        const value = field[3 * (i - first * w) + c]!
        if (!value) continue
        if (value > 65504) throw RangeError('Stellar HDR overflow')
        const half = DataUtils.toHalfFloat(value)
        pixels[4 * i + c] = half
        storedFlux += area * luminance[c]! * DataUtils.fromHalfFloat(half)
        if (!half) underflow++
      }
    }
  }
  totals.underflow = underflow
  totals.storedFlux = storedFlux
}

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
  const cutoff = 1 - Math.cos(radius)
  // Keep a band of RGB sums instead of a second full-size image. A
  // four-sigma footprint touches at most nine rows, even at a pole.
  const field = new Float32Array(w * bandRows * 3)
  const pixels = new Uint16Array(w * h * 4)
  const latitude = new Float64Array(stars.length)
  const column = new Float64Array(stars.length)
  const powers = new Float64Array(stars.length)
  const temperatures = new Float64Array(stars.length)
  const offsets = new Uint32Array(9 * w)
  const weights = new Float64Array(offsets.length)
  let visible = 0,
    skipped = 0,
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
    latitude[visible] = Math.atan2(z, Math.hypot(x, y))
    column[visible] = (Math.atan2(y, x) + pi) / step - 0.5
    powers[visible] = power
    temperatures[visible] = Math.max(1500, Math.min(50000, star.temperature))
    visible++
  }

  const work = { field, h, w, step, sigma, radius, cutoff, offsets, weights }
  const totals = { underflow: 0, storedFlux: 0 }
  for (let first = 0; first < h; first += bandRows) {
    field.fill(0)
    for (let star = 0; star < visible; star++) {
      const lat = latitude[star]!
      const j = (lat + pi / 2) / step - 0.5
      if (j + radius / step < first || j - radius / step > first + bandRows - 1) continue
      if (performance.now() - slice > 6) await pause()
      accumulate(work, first, lat, j, powers[star]!, column[star]!, temperatures[star]!)
    }
    if (performance.now() - slice > 6) await pause()
    writeBand(pixels, field, first, w, step, totals)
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
    storedFlux: totals.storedFlux,
    underflow: totals.underflow,
    sigma,
    width: w,
    height: h,
    bytes,
    decoded: pixels.byteLength,
    scratch:
      field.byteLength +
      offsets.byteLength +
      weights.byteLength +
      latitude.byteLength +
      column.byteLength +
      powers.byteLength +
      temperatures.byteLength,
  })
  return { texture, proof }
}
