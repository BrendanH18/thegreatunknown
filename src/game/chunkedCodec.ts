import type { Authority, FlightRecord, Mission, Mode, SlotHeader } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { reportLimit } from '../core/missions'
import { portIds } from '../core/ports'
import { limit, reportBatch } from './archiveCodec'
import { partLimit } from './chunkedDigest'
import { checkFlightFields, verifyFlight } from './flightRecord'
import { journalLimit, validId } from './validation'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const batch = 512
const journalRows = { bound: journalLimit, size: batch }
const reportRows = { bound: reportLimit, size: reportBatch }
// An active mission has a separate proofs list. Filed proofs travel
// inside their report so each part still contains only complete rows.
const rules = {
  visited: journalRows,
  sampled: journalRows,
  discoveries: journalRows,
  events: journalRows,
  nodes: { bound: 1024, size: batch },
  samples: { bound: sampleLimit, size: batch },
  calls: { bound: portIds.length, size: batch },
  proofs: { bound: 3, size: batch },
  reports: reportRows,
}
const maxLists = Object.keys(rules).length
function check(value: unknown): asserts value {
  if (!value) throw new RangeError('Invalid experimental archive')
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

// Validated fields contain no NULs. Preserve wire property order,
// JSON escaping and signed zero. Each part is independently UTF-8.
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

function checkProofs(row: Mission) {
  check(Array.isArray(row?.proofs) && row.proofs.length <= rules.proofs.bound)
}

function checkLists(record: FlightRecord, lists: unknown[][]) {
  checkFlightFields(record)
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
  if ('expedition' in record) expected.push(record.expedition.samples)
  if ('shipLog' in record) expected.push(record.shipLog.calls)
  if ('missions' in record) {
    const { active, reports } = record.missions
    if (active !== null) {
      checkProofs(active)
      expected.push(active.proofs)
    }
    check(Array.isArray(reports) && reports.length <= reportLimit)
    for (const report of reports) checkProofs(report)
    expected.push(reports)
  }
  check(
    lists.length === expected.length && expected.every((list) => lists.some((row) => row === list)),
  )
}

// Only accept canonical list keys here. Otherwise an escaped key could
// borrow the much larger journal allowance until the final byte check.
function listRule(frame: string) {
  const key = /(?:^|[,{])"([a-z]+)":$/.exec(frame)?.[1]
  check(key && Object.hasOwn(rules, key))
  return rules[key as keyof typeof rules]
}

export function* pieces(header: SlotHeader, record: FlightRecord) {
  const lists: unknown[][] = []
  const frame = json({ header, record }, lists).split(JSON.stringify(marker))
  checkLists(record, lists)
  check(frame.length === lists.length + 1)
  for (const [i, list] of lists.entries()) {
    const { bound, size } = listRule(frame[i]!)
    check(list.length <= bound)
    yield encoder.encode(frame[i]!)
    if (!list.length) yield encoder.encode('[]')
    for (let j = 0; j < list.length; j += size) {
      const rows = json(list.slice(j, j + size)).slice(1, -1)
      yield encoder.encode((j ? ',' : '[') + rows + (j + size >= list.length ? ']' : ''))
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
    rule = journalRows,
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
        rule = listRule(frame)
        lists.push([])
        frame += JSON.stringify(marker)
      }
      literal = text.endsWith(']')
      const rows = JSON.parse('[' + text.slice(1) + (literal ? '' : ']'))
      const list = lists.at(-1)!
      check(
        Array.isArray(rows) &&
          rows.length <= rule.size &&
          (literal || rows.length === rule.size) &&
          (start || rows.length > 0) &&
          list.length + rows.length <= rule.bound,
      )
      if (rule === reportRows) for (const row of rows) checkProofs(row)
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
