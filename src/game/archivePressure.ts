import type {
  Authority,
  DamagedSlot,
  FlightRecord,
  Mode,
  OpenStoredWorld,
  RecoveryRefusal,
  RecoveryTicket,
  SlotHeader,
  VerifiedArchive,
} from '../core/contracts'
import { isFlightVersion } from '../core/cloudProtocol'
import { sampleLimit } from '../core/field'
import { reportLimit } from '../core/missions'
import { portIds } from '../core/ports'
import { missionRowBytes } from './archiveCodec'
import { absent, connections, isRow, scanKeys, transact } from './archiveStorage'
import { journalLimit } from './validation'

type Profile = 'compact' | 'desktop'
const MiB = 1024 * 1024

// Admission units, not heap limits. Reserve roughly 32x combined wire weight
// for live + detached graphs, verification, codec, crypto, IDB and IPC copies.
function budget(profile: Profile) {
  return profile === 'desktop' ? 8 * MiB : MiB
}

// Use the recorder's event count, never infer it from the journal. The live
// owner can supply the lengths before making a detached checkpoint.
export interface ArchiveCounts {
  readonly nodes: number
  readonly visited: number
  readonly sampled: number
  readonly discoveries: number
  readonly events: number
  readonly fieldSamples?: number
  readonly portCalls?: number
  readonly missionCount?: number
}

// Charge an entire row even for a newly accepted assignment. Never
// enumerate reports or proofs to decide whether a capture can start.
function missionCount(record: FlightRecord) {
  if (!isFlightVersion(record.version)) return Infinity
  if (!('missions' in record)) return record.version < 7 ? 0 : Infinity
  const ledger = record.missions
  if (!Array.isArray(ledger?.reports)) return Infinity
  if (ledger.active === null) return ledger.reports.length
  if (!ledger.active || typeof ledger.active !== 'object' || Array.isArray(ledger.active))
    return Infinity
  return ledger.reports.length + 1
}

export function archiveCounts(record: FlightRecord): Required<ArchiveCounts> {
  const {
    events,
    snapshot: { nodes, journal },
  } = record.voyage
  const samples = 'expedition' in record ? record.expedition?.samples : undefined
  const calls = 'shipLog' in record ? record.shipLog?.calls : undefined
  return {
    nodes: nodes.length,
    visited: journal.visited.length,
    sampled: journal.sampled.length,
    discoveries: journal.discoveries.length,
    events: events.length,
    fieldSamples: record.version < 5 ? 0 : Array.isArray(samples) ? samples.length : Infinity,
    portCalls: record.version < 6 ? 0 : Array.isArray(calls) ? calls.length : Infinity,
    missionCount: missionCount(record),
  }
}

export function matchesArchiveCounts(expected: ArchiveCounts, actual: Required<ArchiveCounts>) {
  return (
    actual.nodes === expected.nodes &&
    actual.events === expected.events &&
    actual.visited === expected.visited &&
    actual.sampled === expected.sampled &&
    actual.discoveries === expected.discoveries &&
    actual.fieldSamples === (expected.fieldSamples ?? 0) &&
    actual.portCalls === (expected.portCalls ?? 0) &&
    actual.missionCount === (expected.missionCount ?? 0)
  )
}

// Upper estimate for canonical output. IDs use <=256 ASCII bytes,
// names <=48 four-byte letters, numbers <=25 bytes. Leave room for keys,
// delimiters, three 512-unit labels and all fixed fields. Never validate here.
export function archiveWeight({
  nodes,
  visited,
  sampled,
  discoveries,
  events,
  fieldSamples = 0,
  portCalls = 0,
  missionCount = 0,
}: ArchiveCounts) {
  if (
    nodes > 1024 ||
    fieldSamples > sampleLimit ||
    portCalls > portIds.length ||
    missionCount > reportLimit ||
    [nodes, visited, sampled, discoveries, events, fieldSamples, portCalls, missionCount].some(
      (n) => !Number.isSafeInteger(n) || n < 0 || n > journalLimit,
    )
  )
    return Infinity
  return (
    16 * 1024 +
    192 * nodes +
    260 * (visited + sampled) +
    560 * discoveries +
    640 * events +
    448 * fieldSamples +
    128 * portCalls +
    missionRowBytes * missionCount
  )
}

interface Stage {
  readonly counts: ArchiveCounts
  readonly capture: () => FlightRecord
  readonly authority: Authority
  /** Abort on flight edits or authority/generation changes. Hold through settlement. */
  readonly signal: AbortSignal
}

const deferred = Object.freeze({ kind: 'deferred' } as const)
type Result<T> = typeof deferred | { kind: 'ok'; value: T }

// One adapter per archive owner. The caller retains the original archive for
// explicit export, stored-world assessment and a deliberate full-size retry.
// A decline or exception never initiates an assessment, repair or retry.
// Pass a pilot archive's namespace so the size checks read the same store.
export function createArchivePressure(
  archive: VerifiedArchive,
  profile: Profile = 'compact',
  namespace?: string,
) {
  const open = connections(namespace)
  const lifetime = new AbortController()
  const limit = budget(profile)
  // Only header objects actually returned by this foreground owner. Never
  // retain the record, admit a guessed size, or use this as a CAS proof.
  const admitted = new WeakSet<SlotHeader>()
  let busy = false
  let declined = 0
  let measuredBytes: number | null = null

  async function run<T extends { readonly kind: string }>(
    caller: AbortSignal,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const page = new AbortController()
    const signal = AbortSignal.any([caller, lifetime.signal, page.signal])
    signal.throwIfAborted()
    if (busy) throw new Error('Archive operation pending')
    busy = true
    measuredBytes = null
    const hide = () => page.abort()
    const visibility = () => {
      if (document.hidden) hide()
    }
    try {
      window.addEventListener('pagehide', hide)
      document.addEventListener('visibilitychange', visibility)
      visibility()
      signal.throwIfAborted()
      const result = await work(signal)
      // A terminal commit wins a late cancellation.
      if (result.kind === 'deferred') declined++
      return result
    } finally {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      busy = false
    }
  }

  // Explicit foreground operation only. The row has no sidecar length. Even this
  // read materializes one structured clone. Release it before any decode.
  // A peer can still grow the slot between requests. Only the real archive
  // may verify headers, authority and the final byte-for-byte CAS.
  async function measure(mode: Mode, signal: AbortSignal) {
    const size = await transact(open, mode, signal, {}, (value) => {
      if (value === absent) return 0
      if (!isRow(value) || value.digest.length !== 64) return null
      const length = value.bytes.length
      structuredClone(null, { transfer: [value.bytes.buffer] })
      return length
    })
    signal.throwIfAborted()
    measuredBytes = size === absent ? 0 : size
    return measuredBytes ?? Infinity
  }

  async function stage(
    request: Stage,
    prior: number,
    signal: AbortSignal,
    write: RecoveryTicket['replace'],
  ): Promise<Result<SlotHeader>> {
    signal.throwIfAborted()
    if (prior + archiveWeight(request.counts) > limit) return deferred
    const record = request.capture()
    signal.throwIfAborted()
    const actual = archiveCounts(record)
    if (!matchesArchiveCounts(request.counts, actual) || prior + archiveWeight(actual) > limit)
      return deferred
    const value = await write(record, request.authority, signal)
    admitted.add(value)
    return { kind: 'ok', value }
  }

  return {
    inspect: (mode: Mode, caller: AbortSignal, cold: 'keys' | 'measure' = 'keys') =>
      run<Result<SlotHeader>>(caller, async (signal) => {
        if (cold === 'measure') {
          if ((await measure(mode, signal)) > limit) return deferred
        } else {
          // The default cold path never requests the value of an existing
          // key. Even one structured clone can exceed compact headroom.
          let present = false
          await scanKeys(open, IDBKeyRange.only(mode), signal, () => {
            present = true
            return false
          })
          signal.throwIfAborted()
          if (present) return deferred
        }
        const value = await archive.inspect(mode, signal)
        admitted.add(value)
        return { kind: 'ok', value }
      }),
    read: (expected: SlotHeader, authority: Authority, caller: AbortSignal) =>
      run<Result<FlightRecord | null>>(caller, async (signal) => {
        if (!admitted.has(expected) || (await measure(expected.mode, signal)) > limit)
          return deferred
        return { kind: 'ok', value: await archive.read(expected, authority, signal) }
      }),
    write: (expected: SlotHeader, source: Stage) =>
      run<Result<SlotHeader>>(source.signal, async (signal) => {
        const request = { ...source, counts: { ...source.counts } }
        if (!admitted.has(expected) || archiveWeight(request.counts) > limit) return deferred
        const prior = await measure(expected.mode, signal)
        return stage(request, prior, signal, (record, authority, s) =>
          archive.write(expected, record, authority, s),
        )
      }),
    // Only after separate explicit C1607 assessment and pilot confirmation.
    // Budget extra copies for retained + fresh evidence, comparison and
    // preservation. Compact never enters full ticket review.
    repair: (expected: DamagedSlot, openStored: OpenStoredWorld, source: Stage) =>
      run<Result<SlotHeader> | RecoveryRefusal>(source.signal, async (signal) => {
        const request = { ...source, counts: { ...source.counts } }
        const bytes = expected.offer.bytes
        const prior = 4 * bytes
        if (
          profile !== 'desktop' ||
          !Number.isSafeInteger(bytes) ||
          bytes <= 0 ||
          prior + archiveWeight(request.counts) > limit
        )
          return deferred
        const review = await archive.reviewSlot(expected, openStored, signal)
        if (review.kind !== 'ready') return review
        try {
          return await stage(request, prior, signal, (record, authority, s) =>
            review.ticket.replace(record, authority, s),
          )
        } finally {
          review.ticket.dispose()
        }
      }),
    stats: () => ({ busy, measuredBytes, declined, disposed: lifetime.signal.aborted }),
    dispose: () => lifetime.abort(),
  }
}
