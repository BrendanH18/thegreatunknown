import type { FlightRecord, SlotHeader } from '../core/contracts'
import { flightLimit } from '../core/cloudProtocol'
import { yieldTask } from './validation'

// Even five 256-byte IDs per journal/event row and 48 four-byte alias
// characters fit. UTF-16 structured clones can exceed Chromium's IDB limit.
export const limit = flightLimit

// Three 256-byte IDs plus up to three proofs, each with an ID and
// at most seven numbers. 128 complete rows fit a 384 KiB streamed part.
export const missionRowBytes = 3 * 1024
export const reportBatch = 128
const batch = 1024
type List = { rows: unknown[]; size: number }

// Only called after C707 capture. Valid fields cannot contain NUL. Keep
// JSON's own key order, escaping and number formatting except for -0.
function json(value: unknown, lists?: List[]) {
  return JSON.stringify(value, (key, item: unknown) => {
    if (lists && Array.isArray(item)) {
      const size = key === 'reports' ? reportBatch : batch
      if (item.length > size) {
        lists.push({ rows: item, size })
        return '\0list'
      }
    }
    return Object.is(item, -0) ? '\0' : item
  }).replaceAll('"\\u0000"', '-0')
}

export async function serialize(header: SlotHeader, record: FlightRecord, signal: AbortSignal) {
  signal.throwIfAborted()
  const encoder = new TextEncoder()
  const lists: List[] = []
  const outer = json({ header, record }, lists)
  if (!lists.length) return encoder.encode(outer)

  // Encode long lists separately. One supplementary letter could widen the
  // entire record to UTF-16, twice when replacing the signed-zero tokens.
  const parts = outer.split('"\\u0000list"')
  if (parts.length !== lists.length + 1) throw new RangeError('Invalid archive marker')
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let length = 0
  function append(text: string) {
    const chunk = encoder.encode(text)
    length += chunk.length
    if (length > limit) throw new RangeError('Archive too large')
    chunks.push(chunk)
  }
  for (const [index, { rows: list, size }] of lists.entries()) {
    append(parts[index]! + '[')
    for (let i = 0; i < list.length; i += size) {
      if (size === reportBatch || i % (size * 8) === 0) {
        await yieldTask()
        signal.throwIfAborted()
      }
      const rows = json(list.slice(i, i + size)).slice(1, -1)
      append(i ? ',' + rows : rows)
    }
    append(']')
  }
  append(parts.at(-1)!)
  // The digest and stored row use a single contiguous buffer. Detach
  // staging buffers before asking Web Crypto to copy the input.
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  structuredClone(null, { transfer: chunks.map((chunk) => chunk.buffer) })
  return bytes
}
