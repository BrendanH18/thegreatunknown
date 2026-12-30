import type {
  Authority,
  DamagedSlot,
  FlightRecord,
  Mode,
  OpenStoredWorld,
  OpenTransferWorld,
  RecoveryRefusal,
  SlotHeader,
} from '../core/contracts'
import { latestFlightVersion } from '../core/cloudProtocol'
import { compareOriginal, encodeOriginal, type Review } from './archiveRecovery'
import {
  absent,
  ArchiveConflict,
  conflict,
  equalBytes,
  isRow,
  observe,
  transact,
  type connections,
  type LocalHistory,
  type Row,
} from './archiveStorage'
import { exact, journalLimit } from './validation'
import { saveDetails, type SaveDetails } from './saveDetails'

// Only explicit checks in the local archive decoder may raise this verdict.
// Errors crossing a world, storage or cryptography boundary are never proof.
export class InvalidEnvelope extends RangeError {}

export function check(ok: unknown): asserts ok {
  if (!ok) throw new InvalidEnvelope('Invalid flight archive')
}

export function fields(value: object, names: readonly string[]) {
  check(exact(value, names))
}

// Only the displaced flight gets a deadline. Preserve it separately if
// its pose is unusable or the terrain cannot be fetched in time.
export async function canBackUp(
  world: Awaited<ReturnType<OpenTransferWorld>>,
  record: FlightRecord,
  signal: AbortSignal,
) {
  try {
    await world.verifyStart(record, AbortSignal.timeout(4000))
    return true
  } catch {
    signal.throwIfAborted()
    return false
  }
}

interface Verifier {
  checksum(bytes: Uint8Array<ArrayBuffer>): Promise<string>
  decode(
    row: Row,
    mode: Mode,
    value: { header: SlotHeader; record: FlightRecord },
  ): { header: SlotHeader; record: FlightRecord }
  selection(mode: Mode, authority: Authority): void
  verify(record: FlightRecord, authority: Authority, signal: AbortSignal): Promise<FlightRecord>
}

export type Proof = {
  header: SlotHeader
  digest: string
  mark: number
  details?: SaveDetails
  checkpoint?: string
}
type Checked =
  | Exclude<RecoveryRefusal, { kind: 'healthy' }>
  | { kind: 'verified'; proof: Proof; commitId?: string }
type Verdict = Checked | { kind: 'damaged'; review: Review }
type Finding = Checked | { kind: 'defect'; revision: number }

// A row-only writer may legitimately advance beyond the counter. Compare
// like evidence with like evidence, never a past header with today's mark.
export function checkRevision(
  revision: number,
  mark: number,
  known: Proof | undefined,
  digest?: string,
) {
  if (
    revision < mark ||
    (known &&
      (mark < known.mark ||
        revision < known.header.revision ||
        (revision === known.header.revision && digest !== undefined && digest !== known.digest)))
  )
    conflict()
}

export function futureArchive(value: { version?: number; record?: FlightRecord } | null) {
  const record = value?.record
  const voyage = record?.voyage
  const save = voyage?.snapshot
  return (
    (value?.version ?? 0) > 3 ||
    (record?.version ?? 0) > latestFlightVersion ||
    (voyage?.version ?? 0) > 2 ||
    (save?.version ?? 0) > 1 ||
    (save?.generatorVersion ?? 0) > 1
  )
}

// Directly observable contradictions in supported records. A rejection
// by the full history reader alone cannot distinguish unavailable evidence
// from a defect. In particular never infer damage from a catalogue mismatch.
function inconsistent(record: FlightRecord) {
  const { events, snapshot } = record.voyage
  const { ship, journal } = snapshot
  if (
    !Number.isFinite(ship.fuel) ||
    ship.fuel < 0 ||
    ship.fuel > 18000 ||
    !Number.isSafeInteger(journal.data) ||
    journal.data < 0 ||
    !Number.isSafeInteger(journal.resources) ||
    journal.resources < 0
  )
    return true
  if (!Array.isArray(events)) return true
  if (events.length > journalLimit) return false
  return events.some((event, i) => event?.sequence !== i + 1)
}

// An opener may ignore cancellation. Stop waiting immediately, and retire
// even a world delivered after the request has already been abandoned.
async function storedWorld(open: OpenStoredWorld, mode: Mode, seed: number, signal: AbortSignal) {
  signal.throwIfAborted()
  let cancel!: () => void
  const stopped = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
  })
  const pending = Promise.resolve().then(() => {
    signal.throwIfAborted()
    return open(mode, seed, signal)
  })
  try {
    return await Promise.race([pending, stopped])
  } catch (error) {
    if (signal.aborted) void pending.then((world) => world.dispose()).catch(() => {})
    throw error
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

async function classify(
  value: unknown,
  mode: Mode,
  mark: number,
  known: Proof | undefined,
  open: OpenStoredWorld,
  verifier: Verifier,
  signal: AbortSignal,
  { checkpoint, unchecked }: LocalHistory,
): Promise<Finding> {
  if (known && mark < known.mark) conflict()
  // A raw object (including I118 version 999) has no row envelope.
  if (!isRow(value)) return { kind: 'defect', revision: 0 }
  const digest = await verifier.checksum(value.bytes)
  signal.throwIfAborted()
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(value.bytes)
  if (text.includes('\ufffd') && !equalBytes(new TextEncoder().encode(text), value.bytes))
    return { kind: 'defect', revision: 0 }
  let payload: { header: SlotHeader; record: FlightRecord }
  try {
    payload = JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) return { kind: 'defect', revision: 0 }
    throw error
  }
  // Even a damaged checksum cannot authorize overwriting a later format.
  if (futureArchive(payload)) return { kind: 'unverified' }
  // A changed digit under a failed checksum is not revision evidence.
  if (digest !== value.digest) return { kind: 'defect', revision: 0 }
  const prior = payload?.header?.revision
  const revision = Number.isSafeInteger(prior) && prior > 0 ? prior : 0
  if (revision) checkRevision(revision, mark, known)
  let decoded
  try {
    decoded = verifier.decode(value, mode, payload)
  } catch (error) {
    if (error instanceof InvalidEnvelope) return { kind: 'defect', revision }
    throw error
  }
  const { header, record } = decoded
  if (inconsistent(record)) return { kind: 'defect', revision }
  // Keep the deterministic local defect controls above. A different
  // otherwise readable body cannot reuse a verified revision.
  checkRevision(header.revision, mark, known, digest)
  const seed = header.seed
  if (seed === null) return { kind: 'unverified' }
  const world = await storedWorld(open, mode, seed, signal)
  try {
    signal.throwIfAborted()
    const authority = world.authority
    verifier.selection(mode, authority)
    if (authority.seed !== seed) return { kind: 'unverified' }
    await verifier.verify(record, authority, signal)
    return {
      kind: 'verified',
      proof: {
        header,
        digest,
        mark,
        ...(checkpoint && { checkpoint }),
        details: saveDetails(record, undefined, unchecked ? 'unchecked' : !!checkpoint),
      },
    }
  } finally {
    world.dispose()
  }
}

export function refused(
  error: unknown,
  signal: AbortSignal,
): Extract<RecoveryRefusal, { kind: 'conflict' | 'unverified' }> {
  signal.throwIfAborted()
  return error instanceof ArchiveConflict ? { kind: 'conflict' } : { kind: 'unverified' }
}

export async function assess(
  db: ReturnType<typeof connections>,
  mode: Mode,
  known: Proof | undefined,
  open: OpenStoredWorld,
  verifier: Verifier,
  signal: AbortSignal,
): Promise<Verdict> {
  const source = await observe(db, mode, signal)
  const { value, mark, savedAt } = source
  if (value === absent) {
    checkRevision(0, mark, known)
    return { kind: 'missing' }
  }
  const bytes = encodeOriginal(value)
  let decision: Verdict
  try {
    const finding = await classify(value, mode, mark, known, open, verifier, signal, source)
    if (finding.kind !== 'defect') {
      if (finding.kind === 'verified') {
        if (savedAt) finding.proof.details = { ...finding.proof.details, savedAt }
        // Like inspect, bind the observed stamp to this selection alone.
        // A later assessment cannot inherit it from the cached proof.
        if (source.commitId) finding.commitId = source.commitId
      }
      decision = finding
    } else {
      const last = Math.max(finding.revision || 2 ** 52, mark, known?.header.revision ?? 0)
      if (last >= Number.MAX_SAFE_INTEGER) conflict()
      signal.throwIfAborted()
      const fingerprint = await verifier.checksum(bytes)
      const offer = Object.freeze({ mode, fingerprint, bytes: bytes.length })
      decision = { kind: 'damaged', review: { bytes, mark, offer, revision: last + 1 } }
    }
  } catch (error) {
    decision = refused(error, signal)
  }
  // Even uncertainty must not hide a competing change during verification.
  const present = await transact(db, mode, signal, { track: mode }, (raw, _, n) => {
    compareOriginal({ bytes, mark }, raw, n)
    return true
  })
  signal.throwIfAborted()
  if (present === absent) conflict()
  return decision
}

export function matchesAssessment(
  expected: DamagedSlot,
  review: Review,
  prior: Review | undefined,
) {
  const { offer, mark, bytes } = review
  return (
    !!prior &&
    prior.mark === mark &&
    prior.offer.mode === offer.mode &&
    prior.offer.fingerprint === offer.fingerprint &&
    equalBytes(prior.bytes, bytes) &&
    expected.kind === 'damaged' &&
    expected.generation === mark &&
    expected.offer.mode === offer.mode &&
    expected.offer.bytes === offer.bytes &&
    expected.offer.fingerprint === offer.fingerprint
  )
}
