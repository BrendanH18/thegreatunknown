import type { Authority, FlightRecord, Mode, SlotHeader } from '../core/contracts'
import { limit } from './archiveCodec'
import { digest, partLimit } from './chunkedDigest'
import { readHistory } from './history'
import { journalLimit, validId } from './validation'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const batch = 512
// Five lists (four journal/event lists and nodes), six framing fragments.
const maxParts = (4 * journalLimit) / batch + 1024 / batch + 6
export type Entry = [number, string]
export interface Selection {
  readonly header: SlotHeader
  readonly root: string
  readonly bytes: number
  readonly count: number
  readonly tableHash: string
}
export function check(value: unknown): asserts value {
  if (!value) throw new RangeError('Invalid experimental archive')
}
export function hashText(value: string) {
  return digest(encoder.encode(value))
}
function hash(value: unknown) {
  return typeof value === 'string' && value.length === 64 && /^[0-9a-f]+$/.test(value)
}
function positive(n: number, max: number) {
  return Number.isSafeInteger(n) && n > 0 && n <= max
}
function decimal(n: number) {
  return Object.is(n, -0) ? '-0' : String(n)
}
export function headText(h: SlotHeader, bytes: number, count: number, tableHash: string) {
  check(h.time !== null && h.seed !== null)
  return JSON.stringify([
    1,
    h.mode,
    h.revision,
    decimal(h.seed),
    decimal(h.time),
    bytes,
    count,
    tableHash,
  ])
}
export function decodeHead(mode: Mode, raw: unknown): Selection {
  check(typeof raw === 'string' && raw.length <= 256)
  const fields = JSON.parse(raw)
  check(Array.isArray(fields) && fields.length === 8)
  const [version, key, revision, seedText, epoch, bytes, count, tableHash] = fields
  const seed = Number(seedText)
  const time = Number(epoch)
  check(
    version === 1 &&
      key === mode &&
      ['sol', 'sandbox', 'unknown'].includes(mode) &&
      positive(revision, Number.MAX_SAFE_INTEGER) &&
      Number.isInteger(seed) &&
      seed >= 0 &&
      seed <= 0xffffffff &&
      Number.isFinite(time) &&
      time + 1 / 60 > time &&
      time - 1 / 60 < time &&
      positive(bytes, limit) &&
      positive(count, maxParts) &&
      count >= 11 &&
      count <= bytes &&
      bytes <= count * partLimit &&
      hash(tableHash),
  )
  const header = Object.freeze({ mode, revision, seed, time })
  check(headText(header, bytes, count, tableHash) === raw)
  return Object.freeze({ header, bytes, count, tableHash, root: hashText(raw) })
}
export function decodeTable(selection: Selection, raw: unknown): Entry[] {
  check(
    typeof raw === 'string' && raw.length <= maxParts * 80 && hashText(raw) === selection.tableHash,
  )
  const table = JSON.parse(raw)
  check(Array.isArray(table) && table.length === selection.count)
  let total = 0
  for (const row of table) {
    check(Array.isArray(row) && row.length === 2 && positive(row[0], partLimit) && hash(row[1]))
    total += row[0]
  }
  check(total === selection.bytes)
  return table
}
function shape(obj: object, keys: string[]) {
  check(
    obj &&
      Object.getPrototypeOf(obj) === Object.prototype &&
      Object.keys(obj).length === keys.length &&
      keys.every((key) => Object.hasOwn(obj, key)),
  )
}
function envelope(input: FlightRecord) {
  shape(input, ['version', 'voyage', 'temperatureK', 'shieldKg'])
  const { version, voyage, temperatureK, shieldKg } = input
  check(
    version === 3 &&
      voyage.version === 2 &&
      voyage.snapshot.version === 1 &&
      voyage.snapshot.generatorVersion === 1,
  )
  const { ship } = voyage.snapshot
  check(
    Number.isFinite(shieldKg) &&
      shieldKg >= 0 &&
      shieldKg <= 24 &&
      Number.isFinite(temperatureK) &&
      temperatureK >= 0 &&
      temperatureK <= (shieldKg > 0 ? 1200 : 500000) &&
      ship.dryMass === 5976 + shieldKg &&
      ship.heat === Math.max(0, Math.min(1, (temperatureK - 300) / 1200)) &&
      ship.landed === false,
  )
  return { version, voyage, temperatureK, shieldKg }
}
// Same thermal envelope and detached C707 history checks as v3. C707
// resolves canonical bodies in batches, but requires the entire graph.
export async function authorize(
  mode: Mode,
  input: FlightRecord,
  authority: Authority,
  signal: AbortSignal,
) {
  const { seed, homeId } = authority
  check(
    mode === authority.mode &&
      Number.isInteger(seed) &&
      seed >= 0 &&
      seed <= 0xffffffff &&
      authority.generatorVersion === 1 &&
      validId(homeId) &&
      (mode === 'unknown' || homeId === 'sun'),
  )
  const { version, voyage, temperatureK, shieldKg } = envelope(input)
  const { record } = await readHistory(voyage, authority, signal)
  signal.throwIfAborted()
  check(record.snapshot.journal.mode === mode && record.snapshot.journal.seed === seed)
  return Object.freeze(envelope({ version, voyage: record, temperatureK, shieldKg }))
}

// Validated lists contain no nested arrays or NULs. Preserve v3 property
// order, JSON escaping and signed zero. Each part is independently UTF-8.
const marker = '\0list'
function json(value: unknown, lists?: unknown[][]) {
  return JSON.stringify(value, (_, item: unknown) => {
    if (lists && Array.isArray(item)) {
      lists.push(item)
      return marker
    }
    return Object.is(item, -0) ? '\0' : item
  }).replaceAll('"\\u0000"', '-0')
}
export function* pieces(header: SlotHeader, record: FlightRecord) {
  const lists: unknown[][] = []
  const frame = json({ header, record }, lists).split(JSON.stringify(marker))
  check(frame.length === 6 && lists.length === 5)
  for (const [i, list] of lists.entries()) {
    yield encoder.encode(frame[i]!)
    if (!list.length) yield encoder.encode('[]')
    for (let j = 0; j < list.length; j += batch) {
      const rows = json(list.slice(j, j + batch)).slice(1, -1)
      yield encoder.encode((j ? ',' : '[') + rows + (j + batch >= list.length ? ']' : ''))
    }
  }
  yield encoder.encode(frame[5]!)
}

// Parse only one batch at a time. No whole-archive string or byte buffer.
// The finished graph stays private until history and authority both pass.
export function assembler() {
  const lists: unknown[][] = []
  let frame = '',
    literal = true,
    start = true
  return {
    append(bytes: Uint8Array) {
      const text = decoder.decode(bytes)
      if (literal) {
        check(text.length <= 16384 && frame.length + text.length <= 16384)
        frame += text
        literal = false
        start = true
        return
      }
      check(text.startsWith(start ? '[' : ','))
      if (start) {
        check(lists.length < 5)
        lists.push([])
        frame += JSON.stringify(marker)
      }
      literal = text.endsWith(']')
      const rows = JSON.parse('[' + text.slice(1) + (literal ? '' : ']'))
      const list = lists.at(-1)!
      check(
        Array.isArray(rows) &&
          rows.length <= batch &&
          (literal || rows.length === batch) &&
          list.length + rows.length <= journalLimit,
      )
      list.push(...rows)
      start = false
    },
    finish(expected: SlotHeader): FlightRecord {
      check(!literal && start && lists.length === 5)
      let index = 0
      const payload = JSON.parse(frame, (_, v: unknown) => (v === marker ? lists[index++] : v))
      check(index === 5)
      shape(payload, ['header', 'record'])
      const { header, record } = payload
      shape(header, ['mode', 'revision', 'seed', 'time'])
      check(
        header.mode === expected.mode &&
          header.revision === expected.revision &&
          header.seed === expected.seed &&
          Object.is(header.time, expected.time) &&
          Object.is(record.voyage.snapshot.time, header.time) &&
          record.voyage.snapshot.journal.seed === header.seed,
      )
      return record
    },
  }
}
