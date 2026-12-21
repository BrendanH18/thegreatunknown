import type { Authority, FlightRecord, Mode, SlotHeader } from '../core/contracts'
import { isFlightVersion } from '../core/cloudProtocol'
import { sampleLimit } from '../core/field'
import { portIds } from '../core/ports'
import { limit } from './archiveCodec'
import { digest, partLimit } from './chunkedDigest'
import { verifyFlight } from './flightRecord'
import { journalLimit, validId } from './validation'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const batch = 512
// Four journal/event lists, burns, v5 samples and v6 calls, plus the
// framing fragments between lists and at both ends of the record.
const maxLists = 7
const maxParts =
  (4 * journalLimit) / batch +
  1024 / batch +
  Math.ceil(sampleLimit / batch) +
  Math.ceil(portIds.length / batch) +
  maxLists +
  1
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
// The same detached checkpoint and batched authority checks as a local save.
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
  const record = await verifyFlight(input, authority, signal)
  const { journal } = record.voyage.snapshot
  check(journal.mode === mode && journal.seed === seed)
  return record
}

// Validated lists contain no nested arrays or NULs. Preserve wire property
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

function checkLists(record: FlightRecord, lists: unknown[][]) {
  check(isFlightVersion(record?.version))
  const {
    events,
    snapshot: { nodes, journal },
  } = record.voyage
  const expected: (readonly unknown[])[] = [
    journal.visited,
    journal.sampled,
    journal.discoveries,
    events,
    nodes,
  ]
  check(nodes.length <= 1024)
  if (record.version === 5 || record.version === 6) {
    check(record.expedition?.samples?.length <= sampleLimit)
    expected.push(record.expedition.samples)
  }
  if (record.version === 6) {
    check(record.shipLog?.calls?.length <= portIds.length)
    expected.push(record.shipLog.calls)
  }
  check(
    lists.length === expected.length && expected.every((list) => lists.some((row) => row === list)),
  )
}

// Only accept canonical list keys here. Otherwise an escaped key could
// borrow the much larger journal allowance until the final byte check.
function listBound(frame: string) {
  if (frame.endsWith('"calls":')) return portIds.length
  if (frame.endsWith('"samples":')) return sampleLimit
  if (frame.endsWith('"nodes":')) return 1024
  check(/"(visited|sampled|discoveries|events)":$/.test(frame))
  return journalLimit
}

export function* pieces(header: SlotHeader, record: FlightRecord) {
  const lists: unknown[][] = []
  const frame = json({ header, record }, lists).split(JSON.stringify(marker))
  checkLists(record, lists)
  check(frame.length === lists.length + 1)
  for (const [i, list] of lists.entries()) {
    check(list.length <= journalLimit)
    yield encoder.encode(frame[i]!)
    if (!list.length) yield encoder.encode('[]')
    for (let j = 0; j < list.length; j += batch) {
      const rows = json(list.slice(j, j + batch)).slice(1, -1)
      yield encoder.encode((j ? ',' : '[') + rows + (j + batch >= list.length ? ']' : ''))
    }
  }
  yield encoder.encode(frame.at(-1)!)
}

// Parse only one batch at a time. No whole-archive string or byte buffer.
// The finished graph stays private until history and authority both pass.
export function assembler() {
  const lists: unknown[][] = []
  let frame = '',
    literal = true,
    start = true,
    bound = journalLimit,
    total = 0
  return {
    append(bytes: Uint8Array) {
      total += bytes.length
      check(bytes.length > 0 && bytes.length <= partLimit && total <= limit)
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
        check(lists.length < maxLists)
        bound = listBound(frame)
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
          (start || rows.length > 0) &&
          list.length + rows.length <= bound,
      )
      list.push(...rows)
      start = false
    },
    finish(expected: SlotHeader): FlightRecord {
      check(!literal && start && lists.length >= 5 && lists.length <= maxLists)
      let index = 0
      const payload = JSON.parse(frame, (_, v: unknown) => (v === marker ? lists[index++] : v))
      check(index === lists.length)
      shape(payload, ['header', 'record'])
      const { header, record } = payload
      checkLists(record, lists)
      shape(header, ['mode', 'revision', 'seed', 'time'])
      check(
        header.mode === expected.mode &&
          header.revision === expected.revision &&
          Object.is(header.seed, expected.seed) &&
          Object.is(header.time, expected.time) &&
          Object.is(record.voyage.snapshot.time, header.time) &&
          Object.is(record.voyage.snapshot.journal.seed, header.seed),
      )
      return record
    },
  }
}
