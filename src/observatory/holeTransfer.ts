import { readExact } from '../core/images/encoded'

const digest = '4bc093405fc8890534472aeda126db0f90f9d1632c71de1b5e2c09776109434e'

// Optional colour data only. Failure must never relax the v1 geometry check.
export async function discTransfer(lifetime: AbortSignal) {
  lifetime.throwIfAborted()
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(8000)])
  try {
    const response = await fetch('/lens.bin', { mode: 'same-origin', redirect: 'error', signal })
    if (!response.ok || !response.body || signal.aborted) {
      void response.body?.cancel().catch(() => {})
      throw Error('Disc spectrum unavailable')
    }
    const bytes = await readExact(response.body, 512 * 128 * 16)
    signal.throwIfAborted()
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    signal.throwIfAborted()
    if (
      Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('') !== digest
    )
      throw Error('Disc spectrum mismatch')
    return new Float32Array(bytes.buffer)
  } catch {
    lifetime.throwIfAborted()
    return undefined
  }
}
