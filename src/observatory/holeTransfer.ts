import { readExact } from '../core/images/encoded'
import { untilAborted } from '../core/untilAborted'

const digest = '4bc093405fc8890534472aeda126db0f90f9d1632c71de1b5e2c09776109434e'

async function table(lifetime: AbortSignal, path: string, size: number, ms: number, hash?: string) {
  lifetime.throwIfAborted()
  const deadline = new AbortController()
  const signal = AbortSignal.any([lifetime, deadline.signal])
  const timer = setTimeout(() => {
    deadline.abort(new DOMException('Optical table timed out', 'TimeoutError'))
  }, ms)
  async function read() {
    const response = await fetch(path, { mode: 'same-origin', redirect: 'error', signal })
    if (!response.ok || !response.body || signal.aborted) {
      void response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
      throw Error('Optical table unavailable')
    }
    const bytes = await readExact(response.body, size, signal)
    signal.throwIfAborted()
    if (hash) {
      const result = await crypto.subtle.digest('SHA-256', bytes)
      signal.throwIfAborted()
      const hex = Array.from(new Uint8Array(result), (n) => n.toString(16).padStart(2, '0')).join(
        '',
      )
      if (hex !== hash) throw Error('Disc spectrum mismatch')
    }
    return new Float32Array(bytes.buffer)
  }
  try {
    // Abort the fetch and reader, but never hold the next selection behind
    // a late response or an uninterruptible Web Crypto digest.
    return await untilAborted(signal, read)
  } finally {
    clearTimeout(timer)
  }
}

// createTelescope verifies the mandatory ray digest before using the station.
export function rayTransfer(lifetime: AbortSignal) {
  return table(lifetime, '/v1.r32f', 2113536, 15000)
}

// Optional colour data only. Failure must never relax the v1 geometry check.
export async function discTransfer(lifetime: AbortSignal) {
  try {
    return await table(lifetime, '/lens.bin', 512 * 128 * 16, 8000, digest)
  } catch {
    lifetime.throwIfAborted()
    return undefined
  }
}
