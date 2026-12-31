import type { PackedImage } from '../contracts'
import { allowed, firstMip, maps } from './maps'
import { encodedMap, readExact } from './encoded'

export { readExact }

export function flipRows(bytes: Uint8Array, stride: number) {
  const row = new Uint8Array(stride)
  for (let lo = 0, hi = bytes.length - stride; lo < hi; lo += stride, hi -= stride) {
    row.set(bytes.subarray(lo, lo + stride))
    bytes.copyWithin(lo, hi, hi + stride)
    bytes.set(row, hi)
  }
}

// Firefox can stall frame delivery even for worker createImageBitmap.
// Prefer a streamed decoder and read packed frames directly. A YUV-to-RGB
// canvas conversion can differ from the legacy WebP pixels on Chromium.
async function packedFrame(blob: Blob, width: number, height: number) {
  if (typeof ImageDecoder === 'undefined' || !(await ImageDecoder.isTypeSupported(blob.type)))
    return
  const decoder = new ImageDecoder({
    type: blob.type,
    data: blob.stream(),
    colorSpaceConversion: 'none',
  })
  try {
    const { image } = await decoder.decode()
    try {
      if (image.displayWidth !== width || image.displayHeight !== height)
        throw new RangeError('Wrong WebP dimensions')
      const { format } = image
      if (!format || !['BGRX', 'BGRA', 'RGBX', 'RGBA'].includes(format)) return
      const bytes = new Uint8Array(width * height * 4)
      const [plane] = await image.copyTo(bytes)
      if (plane?.offset !== 0 || plane.stride !== width * 4) throw new Error('Wrong WebP stride')
      const swap = format[0] === 'B'
      // All three pinned WebPs are opaque. X padding is unspecified.
      for (let i = 0; i < bytes.length; i += 4) {
        if (swap) {
          const blue = bytes[i]!
          bytes[i] = bytes[i + 2]!
          bytes[i + 2] = blue
        }
        bytes[i + 3] = 255
      }
      return bytes
    } finally {
      image.close()
    }
  } finally {
    decoder.close()
  }
}

async function webp(blob: Blob, width: number, height: number) {
  const direct = await packedFrame(blob, width, height)
  if (direct) return direct
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    throw new Error('Worker WebP decoding unavailable')
  }
  const bitmap = await createImageBitmap(blob, {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  try {
    if (bitmap.width !== width || bitmap.height !== height)
      throw new RangeError('Wrong WebP dimensions')
    // These opaque VP8 sources have no ICC profile. Read raw channels in
    // strips so an 8K map doesn't need another full-size canvas backing.
    const rows = 256
    const canvas = new OffscreenCanvas(width, rows)
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('Worker canvas unavailable')
      const bytes = new Uint8Array(width * height * 4)
      for (let y = 0; y < height; y += rows) {
        ctx.drawImage(bitmap, 0, y, width, rows, 0, 0, width, rows)
        bytes.set(ctx.getImageData(0, 0, width, rows).data, y * width * 4)
      }
      return bytes
    } finally {
      canvas.width = 0
    }
  } finally {
    bitmap.close()
  }
}

function toLinear(i: number) {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const linear = Float64Array.from({ length: 256 }, (_, i) => toLinear(i))
const threshold = Float64Array.from({ length: 256 }, (_, i) => toLinear(i + 0.5))
// A 1/4096 bin is narrower than the smallest sRGB step (1/255/12.92).
// At most one rounding threshold can fall inside it. Compare the original
// mean there, avoiding both per-channel powers and a quantized intermediate.
const lower = new Uint8Array(4097)
for (let i = 0, code = 0; i < lower.length; i++) {
  if (i / 4096 >= threshold[code]!) code++
  lower[i] = code
}

function encode(c: number) {
  const code = lower[Math.floor(c * 4096)]!
  return c >= threshold[code]! ? code + 1 : code
}

function colour(src: Uint8Array, i: number, j: number) {
  return encode(
    (linear[src[i]!]! + linear[src[i + 4]!]! + linear[src[j]!]! + linear[src[j + 4]!]!) / 4,
  )
}

// A four-texel channel sum never exceeds 1020. Adding two before
// shifting implements Math.round(sum / 4) exactly for these integers.
function average(src: Uint8Array, i: number, j: number, step: number) {
  return (src[i]! + src[i + step]! + src[j]! + src[j + step]! + 2) >> 2
}

function filter(src: Uint8Array, dst: Uint8Array, row: number, format: PackedImage['format']) {
  const stride = row || src.length
  let out = 0
  for (let y = 0; y < src.length; y += stride * 2) {
    const end = y + stride
    if (format === 'r8') {
      for (let i = y; i < end; i += 2) dst[out++] = average(src, i, i + row, 1)
    } else {
      for (let i = y; i < end; i += 8) {
        const j = i + row
        if (format === 'srgb') {
          dst[out++] = colour(src, i, j)
          dst[out++] = colour(src, i + 1, j + 1)
          dst[out++] = colour(src, i + 2, j + 2)
        } else {
          dst[out++] = average(src, i, j, 4)
          dst[out++] = average(src, i + 1, j + 1, 4)
          dst[out++] = average(src, i + 2, j + 2, 4)
        }
        dst[out++] = average(src, i + 3, j + 3, 4)
      }
    }
  }
}

export function mipChain(
  base: Uint8Array<ArrayBuffer>,
  width: number,
  format: PackedImage['format'],
) {
  const channels = format === 'r8' ? 1 : 4
  const levels = [base]
  for (let w = width / 2; w >= 1; w /= 2) {
    const src = levels.at(-1)!
    const dst = new Uint8Array(w * Math.max(1, w / 2) * channels)
    // The final 2 × 1 level has just one row. Count it twice.
    const row = w === 1 ? 0 : 2 * w * channels
    filter(src, dst, row, format)
    levels.push(dst)
  }
  return levels
}

export async function decodeMap(
  layer: unknown,
  input?: Uint8Array<ArrayBuffer>,
  resolution?: 'mip-tail',
  progress?: () => void,
): Promise<PackedImage> {
  if (!allowed(layer)) throw new TypeError('Unknown Earth layer')
  const first = firstMip(layer, resolution)
  const { width, format } = maps[layer]
  const height = width / 2
  const red = format === 'r8'
  const data = input
    ? await encodedMap(layer, input)
    : await encodedMap(layer, undefined, undefined, progress)
  const blob = new Blob([data], { type: red ? 'application/gzip' : 'image/webp' })
  if (red && typeof DecompressionStream === 'undefined') throw new Error('gzip unavailable')
  const base = red
    ? await readExact(blob.stream().pipeThrough(new DecompressionStream('gzip')), width * height)
    : await webp(blob, width, height)
  flipRows(base, width * (red ? 1 : 4))
  // Keep the exact successive filters, including sRGB rounding at each
  // step. Only the requested buffers enter the worker reply and transfer list.
  const levels = mipChain(base, width, format)
  if (first) levels.splice(0, first)
  return { width: width >> first, height: height >> first, format, levels }
}
