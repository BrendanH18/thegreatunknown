import type { Mode, PreservedPage, RecoveryOffer } from '../core/contracts'
import { flightLimit } from '../core/cloudProtocol'
import {
  absent,
  conflict,
  equalBytes,
  isRow,
  scanKeys,
  transact,
  type connections,
} from './archiveStorage'

// Review is exceptional, synchronous during the final comparison and stricter
// than ordinary export. Never silently flatten a clone into lossy JSON.
export const reviewLimit = 8 * 1024 * 1024
class UnsupportedOriginal extends RangeError {}
function safe(ok: boolean): asserts ok {
  if (!ok)
    throw new UnsupportedOriginal(
      'Cannot safely preserve this save. Keep the original and export a copy.',
    )
}

export function encodeOriginal(value: unknown): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  if (isRow(value)) {
    // Invalid UTF-8 sentinel, one JSON line describing the two fields in
    // original order, then the entire raw buffer, even if not valid UTF-8.
    safe(!Reflect.get(value.bytes.buffer, 'resizable') && value.digest.length <= 1024)
    const line = encoder.encode(JSON.stringify([Object.keys(value), value.digest]) + '\n')
    const length = 1 + line.length + value.bytes.length
    safe(length <= reviewLimit)
    const bytes = new Uint8Array(length)
    bytes[0] = 255
    bytes.set(line, 1)
    bytes.set(value.bytes, 1 + line.length)
    return bytes
  }

  const seen = new WeakSet<object>()
  let nodes = 65536
  let characters = 1024 * 1024
  function quote(text: string) {
    characters -= text.length
    safe(characters >= 0)
    return JSON.stringify(text)
  }
  function json(item: unknown, depth: number): string {
    safe(--nodes >= 0 && depth <= 32)
    if (typeof item === 'string') return quote(item)
    if (typeof item === 'number') {
      safe(Number.isFinite(item))
      return Object.is(item, -0) ? '-0' : String(item)
    }
    if (item === null || typeof item === 'boolean') return String(item)
    safe(typeof item === 'object' && !seen.has(item))
    seen.add(item)
    if (Array.isArray(item)) {
      safe(item.length <= nodes && Object.keys(item).length === item.length)
      const parts = []
      for (let i = 0; i < item.length; i++) {
        safe(Object.hasOwn(item, i))
        parts.push(json(item[i], depth + 1))
      }
      return '[' + parts.join(',') + ']'
    }
    safe(Object.getPrototypeOf(item) === Object.prototype)
    const keys = Object.keys(item)
    safe(keys.length <= nodes)
    return (
      '{' + keys.map((k) => quote(k) + ':' + json(Reflect.get(item, k), depth + 1)).join(',') + '}'
    )
  }
  const bytes = encoder.encode(json(value, 0))
  safe(bytes.length <= reviewLimit)
  return bytes
}

function fingerprintKey(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

export function preserved(mode: Mode, fingerprint: string) {
  safe(fingerprintKey(fingerprint))
  return ['preserved', mode, fingerprint]
}

export async function pageOriginals(
  open: ReturnType<typeof connections>,
  mode: Mode,
  after: string | null,
  signal: AbortSignal,
): Promise<PreservedPage> {
  const range = IDBKeyRange.bound(
    preserved(mode, after === null ? '0'.repeat(64) : after),
    ['preserved', mode, 'f'.repeat(64) + '\0'],
    after !== null,
    true,
  )
  const fingerprints: string[] = []
  let next: string | null = null
  await scanKeys(open, range, signal, (key) => {
    // The range fixes the first two components. Ignore malformed suffixes
    // and stop on the first valid key beyond the page, without loading data.
    if (!Array.isArray(key) || key.length !== 3 || !fingerprintKey(key[2])) return true
    if (fingerprints.length === 16) {
      next = fingerprints[15]!
      return false
    }
    fingerprints.push(key[2])
    return true
  })
  signal.throwIfAborted()
  return Object.freeze({ mode, fingerprints: Object.freeze(fingerprints), next })
}

export interface Review {
  bytes: Uint8Array<ArrayBuffer>
  mark: number
  revision: number
  offer: RecoveryOffer
}

export function compareOriginal(
  review: Pick<Review, 'bytes' | 'mark'>,
  value: unknown,
  mark: number,
) {
  if (value === absent || review.mark !== mark) conflict()
  try {
    if (!equalBytes(review.bytes, encodeOriginal(value))) conflict()
  } catch (error) {
    if (error instanceof UnsupportedOriginal) conflict()
    throw error
  }
}

export async function exportOriginal(
  open: ReturnType<typeof connections>,
  mode: Mode,
  fingerprint: string,
  signal: AbortSignal,
  checksum: (bytes: Uint8Array<ArrayBuffer>) => Promise<string>,
) {
  const raw = await transact(open, preserved(mode, fingerprint), signal, {}, (value) => value)
  signal.throwIfAborted()
  if (raw === absent) return null
  // Readable flights are keyed by their file digest. Keep the exact JSON
  // so it can be imported again when the missing terrain is available.
  if (isRow(raw) && raw.digest === fingerprint) {
    safe(raw.bytes.length <= flightLimit && (await checksum(raw.bytes)) === fingerprint)
    signal.throwIfAborted()
    return new Blob([raw.bytes], { type: 'application/json' })
  }
  const bytes = encodeOriginal(raw)
  safe((await checksum(bytes)) === fingerprint)
  signal.throwIfAborted()
  return new Blob([bytes], { type: isRow(raw) ? 'application/octet-stream' : 'application/json' })
}
