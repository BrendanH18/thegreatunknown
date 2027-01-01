import type { EarthLayer } from '../contracts'
import { maps } from './maps'

// Consume to EOF even when the final pixel arrived, so gzip validates its trailer.
export async function readExact(
  stream: ReadableStream<Uint8Array>,
  size: number,
  signal?: AbortSignal,
  progress?: () => void,
) {
  const output = new Uint8Array(size)
  const reader = stream.getReader()
  const cancel = () => void reader.cancel(signal?.reason).catch(() => {})
  let offset = 0
  try {
    if (signal?.aborted) {
      cancel()
      signal.throwIfAborted()
    }
    signal?.addEventListener('abort', cancel, { once: true })
    for (;;) {
      const { value, done } = await reader.read()
      signal?.throwIfAborted()
      if (done) break
      if (offset + value.length > size) {
        void reader.cancel().catch(() => {})
        throw new RangeError('Oversized map')
      }
      output.set(value, offset)
      offset += value.length
      progress?.()
    }
    if (offset !== size) throw new RangeError('Truncated map')
    return output
  } finally {
    signal?.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
}

export async function encodedMap(
  layer: EarthLayer,
  input?: Uint8Array<ArrayBuffer>,
  signal?: AbortSignal,
  progress?: () => void,
) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure context required for map integrity')
  const { format, bytes, sha256 } = maps[layer]
  let data = input
  if (!data) {
    const path = '/worlds/earth/' + layer + (format === 'r8' ? '.bin' : '.webp')
    const response = await fetch(path, {
      redirect: 'error',
      mode: 'same-origin',
      signal: signal ?? null,
    })
    if (!response.ok || !response.body) {
      void response.body?.cancel().catch(() => {})
      throw new Error(path + ' HTTP ' + response.status)
    }
    progress?.()
    data = await readExact(response.body, bytes, signal, progress)
  }
  if (!(data instanceof Uint8Array) || data.byteLength !== bytes)
    throw new RangeError('Wrong map length')
  const digest = await crypto.subtle.digest('SHA-256', data)
  const hash = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
  if (hash !== sha256) throw new Error('Map integrity failure')
  signal?.throwIfAborted()
  return data
}
