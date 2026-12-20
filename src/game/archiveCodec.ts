import type { FlightRecord, SlotHeader } from '../core/contracts'
import { flightLimit } from '../core/cloudProtocol'
import { yieldTask } from './validation'

// Even five 256-byte IDs per journal/event row and 48 four-byte alias
// characters fit. UTF-16 structured clones can exceed Chromium's IDB limit.
export const limit = flightLimit

// Only called after C707 capture. Valid fields cannot contain NUL. Keep
// JSON's own key order, escaping and number formatting except for -0.
function json(value: unknown, lists?: unknown[][]) {
  return JSON.stringify(value, (_, item: unknown) => {
    if (lists && Array.isArray(item) && item.length > batch) {
      lists.push(item)
      return '\0list'
    }
    return Object.is(item, -0) ? '\0' : item
  }).replaceAll('"\\u0000"', '-0')
}

const batch = 1024

export async function serialize(header: SlotHeader, record: FlightRecord, signal: AbortSignal) {
  const encoder = new TextEncoder()
  const lists: unknown[][] = []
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
  for (const [index, list] of lists.entries()) {
    append(parts[index]! + '[')
    for (let i = 0; i < list.length; i += batch) {
      if (i % (batch * 8) === 0) {
        await yieldTask()
        signal.throwIfAborted()
      }
      const rows = json(list.slice(i, i + batch)).slice(1, -1)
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
