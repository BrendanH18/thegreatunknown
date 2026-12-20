import { readExact } from '../core/images/encoded'

// HYG 4.4 optical supplement. Faintest last, so the navigable batch
// always keeps its full allocation, even in a very dense field.
const bytes = 8114 * 5 * Float32Array.BYTES_PER_ELEMENT
const digest = 'be43cf502a432c2be048fd7581d152e26b59419b9f87755ca4c61abbd18c4924'

export async function distantStars(owner: AbortSignal) {
  // Can queue behind full-resolution Earth and vehicle upgrades without
  // blocking a draw. Cancel immediately if the view goes away.
  const signal = AbortSignal.any([owner, AbortSignal.timeout(30_000)])
  const response = await fetch('/catalogue/bright-4.4.bin', {
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => {})
    throw Error('Missing bright stars')
  }
  const table = await readExact(response.body, bytes, signal)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', table))
  signal.throwIfAborted()
  if (hash.some((byte, i) => byte !== parseInt(digest.slice(i * 2, i * 2 + 2), 16)))
    throw Error('Invalid bright stars')
  const rows = new Float32Array(table.buffer)
  if (new Uint16Array(Uint8Array.of(1, 0).buffer)[0] !== 1) {
    const source = new DataView(table.buffer)
    for (let i = 0; i < rows.length; i++) rows[i] = source.getFloat32(i * 4, true)
  }
  return rows
}
