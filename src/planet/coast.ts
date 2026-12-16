import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
} from 'three/webgpu'
import { checkCaps, maskBytes, maskHash } from './ground/earth'

export { coastEarth } from '../../shaders/planet/coast'

export interface CoastMaps {
  bits: DataTexture
  area: DataTexture
}

// No full-resolution expansion. Average each 4 × 4 block directly
// from little-endian bits. Both textures use north-first row indexing.
export function coastMaps(raw: Uint8Array<ArrayBuffer>) {
  checkCaps(raw)
  const mean = new Uint8Array(2048 * 1024)
  const counts = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]
  for (let y = 0; y < 1024; y++) {
    for (let x = 0; x < 1024; x++) {
      let a = 0,
        b = 0
      const i = 4096 * y + x
      for (let j = i; j < i + 4096; j += 1024) {
        const value = raw[j]!
        a += counts[value & 15]!
        b += counts[value >> 4]!
      }
      const k = y * 2048 + x * 2
      mean[k] = Math.round((a * 255) / 16)
      mean[k + 1] = Math.round((b * 255) / 16)
    }
  }
  const bits = new DataTexture(raw, 1024, 4096, RedFormat)
  const area = new DataTexture(mean, 2048, 1024, RedFormat)
  area.magFilter = LinearFilter
  area.minFilter = LinearMipmapLinearFilter
  area.generateMipmaps = true
  for (const map of [bits, area]) {
    map.wrapS = RepeatWrapping
    map.needsUpdate = true
  }
  return { bits, area }
}

const packed = 129635
const gzipHash = 'afcbfce0b009943bb79b9f2cdd907c0dbb53e9957a9697c2f1e7831fde3e5ce8'

async function read(
  stream: ReadableStream<Uint8Array>,
  limit: number,
  hash: string,
  signal: AbortSignal,
) {
  const reader = stream.getReader()
  const stop = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', stop, { once: true })
  const data = new Uint8Array(limit)
  try {
    let size = 0
    for (;;) {
      signal.throwIfAborted()
      const next = await reader.read()
      signal.throwIfAborted()
      if (next.done) break
      if (size + next.value.length > limit) throw RangeError('Oversized mask')
      data.set(next.value, size)
      size += next.value.length
    }
    if (size !== limit) throw RangeError('Truncated mask')
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    signal.throwIfAborted()
    if (Array.from(digest, (v) => v.toString(16).padStart(2, '0')).join('') !== hash)
      throw Error('Incorrect mask digest')
    return data
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
    reader.releaseLock()
  }
}

// A single owner per visual. Abort or dispose before releasing its renderer.
// Retain the two CPU arrays for context restoration. Borrowers must never
// modify or transfer them. The supplied load resolves to C905's gzip file.
export function coastLease(load: (signal: AbortSignal) => Promise<Response>) {
  const controller = new AbortController()
  const { signal } = controller
  let held: CoastMaps | undefined
  const ready = (async () => {
    const response = await load(signal)
    if (!response.ok || !response.body || signal.aborted) {
      await response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
      throw Error('Missing coast mask')
    }
    const compressed = await read(response.body, packed, gzipHash, signal)
    const bytes = await read(
      new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')),
      maskBytes,
      maskHash,
      signal,
    )
    signal.throwIfAborted()
    held = coastMaps(bytes)
  })()
  // Retaining the promise must not keep the maps alive after disposal.
  return {
    ready,
    maps: () => held,
    stats: () => ({
      disposed: signal.aborted,
      maps: held ? 2 : 0,
      cpuBytes: held ? maskBytes + 2048 * 1024 : 0,
      textureBytes: held ? maskBytes + 2796203 : 0,
      transfer: packed,
    }),
    dispose() {
      if (signal.aborted) return
      controller.abort()
      held?.bits.dispose()
      held?.area.dispose()
      held = undefined
    },
  }
}
