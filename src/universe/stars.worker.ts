import type { JobHandler, Random } from '../core/contracts'
import { createRandom } from '../core/random'
import { decay, expectation } from './density'
import { capacity, cellKey, sideMetres, stride } from './starSchema'

// Inverse Poisson CDF. Even an extreme draw has fixed work and storage limits.
function count(mean: number, draw: number) {
  let probability = decay(mean)
  let n = 0
  while (draw >= probability && n < capacity) {
    draw -= probability
    probability *= mean / ++n
  }
  return n
}

// Cumulative parts per million, class code, Solar masses, K and absolute V
// at either end of each bin. Linear interpolation along the dwarf sequence.
// prettier-ignore
const bins = [
  [350000, 0, 0.08, 0.18, 2400, 3200, 19, 13],
  [700000, 0, 0.18, 0.58, 3200, 3900, 13, 8.6],
  [840000, 1, 0.58, 0.9, 3900, 5300, 8.6, 5.8],
  [890000, 2, 0.9, 1, 5300, 5772, 5.8, 4.83],
  [910000, 2, 1, 1.08, 5772, 6050, 4.83, 4.3],
  [937000, 3, 1.08, 1.6, 6050, 7400, 4.3, 2.5],
  [942500, 4, 1.6, 2.3, 7400, 10000, 2.5, 0.9],
  [942999, 5, 2.3, 16, 10000, 30000, 0.9, -4],
  [943000, 6, 16, 50, 30000, 43000, -4, -5.8],
  [949000, 7, 0.85, 2.5, 5000, 4000, 1, -1.5],
  [997000, 8, 0.5, 1.1, 4500, 20000, 16, 10],
  [999480, 9, 1.2, 2.1, 100000, 900000, 29, 23],
  [999500, 10, 1.2, 2.1, 100000, 900000, 25, 17],
  [1000000, 11, 5, 25, 0, 0, 99, 99],
] as const

function profile(random: Random, thinFraction: number, out: Float64Array, offset: number) {
  const old = random.next() >= thinFraction
  let draw = random.next() * 1_000_000
  // Suppress short-lived hot dwarfs outside the thin disk.
  if (old && draw >= 890000 && draw < 943000) draw -= 890000
  const [, code, low, high, cool, hot, faint, bright] = bins.find(([end]) => draw < end)!
  const t = random.next()
  const mass = low + (high - low) * (code === 8 ? t * t * t : t)
  out[offset] = code
  out[offset + 1] = mass * (1.3271244004127942e20 / 6.6743e-11)
  out[offset + 2] = cool + (hot - cool) * t
  out[offset + 3] = faint + (bright - faint) * t
}

// Each record is [candidate, x m, y m, z m, class, kg, K, absolute V].
// Keep original candidate indices even when the 100 ly mask removes a row.
export const starsJob: JobHandler = ({ id, domain, key, params, seed, shared }) => {
  if (
    domain !== 'stars' ||
    !Number.isFinite(id) ||
    !(params instanceof Float64Array) ||
    params.length !== 3
  )
    throw new RangeError('Invalid stars job')
  const i = params[0]!,
    j = params[1]!,
    k = params[2]!
  if (cellKey(i, j, k) !== key) throw new RangeError('Wrong star cell key')
  if (
    shared !== undefined &&
    (typeof SharedArrayBuffer === 'undefined' ||
      !(shared instanceof SharedArrayBuffer) ||
      shared.byteLength % 8 !== 0 ||
      shared.byteLength < 8 + 8 * stride * capacity)
  )
    throw new RangeError('Invalid stars slot')
  const ready = shared && new Int32Array(shared, 0, 1)
  if (ready && Atomics.load(ready, 0) !== 0) throw new Error('Stars already published')

  const root = createRandom(seed).fork('stars/1/' + key)
  const positions = root.fork('positions')
  const profiles = root.fork('profiles')
  const { mean, thinFraction } = expectation(i, j, k)
  const n = count(mean, root.next())
  const out = shared ? new Float64Array(shared, 8, n * stride) : new Float64Array(n * stride)
  // Midpoints stay strictly within the signed cell even after SI rounding.
  const axis = (base: number) => (base + (positions.uint32() + 0.5) / 4294967296) * sideMetres
  let offset = 0
  for (let slot = 0; slot < n; slot++) {
    const x = axis(i)
    const y = axis(j)
    const z = axis(k)
    if (x * x + y * y + z * z <= 100 * sideMetres * sideMetres) continue
    out[offset] = slot
    out[offset + 1] = x
    out[offset + 2] = y
    out[offset + 3] = z
    profile(profiles, thinFraction, out, offset + 4)
    offset += stride
  }
  if (ready) Atomics.store(ready, 0, 1)
  if (offset === out.length) return out
  return shared ? out.subarray(0, offset) : out.slice(0, offset)
}
