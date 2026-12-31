import { currentRecord, flightEnvelope, verifyFlight as verify } from './flightRecord'
import { isPreview, latestFlightVersion, sha256 } from '../core/cloudProtocol'
import { starterLayout } from '../core/spot'
import type {
  Authority,
  DamagedSlot,
  FlightRecord,
  Mode,
  OpenStoredWorld,
  OpenTransferWorld,
  RecoverableArchive,
  RecoveryTicket,
  SavePosition,
  SlotHeader,
  VerifiedArchive,
} from '../core/contracts'
import { limit, serialize } from './archiveCodec'
import { saveDetails, type SaveDetails } from './saveDetails'
import {
  acceptRemote,
  backupKey,
  baseKey,
  browserKey,
  queueSave,
  syncLog,
  type SyncState,
} from './archiveSync'
import {
  absent,
  access,
  checkpointKey,
  conflict,
  connections,
  counter,
  equalBytes,
  equalRows,
  hasKey,
  isRow,
  isSaveDate,
  observe,
  recoveryKey,
  stamp,
  transact,
  type LocalHistory,
  type Row,
} from './archiveStorage'
import type { Autosave } from './autosave'
import { captureHistory } from './history'
import {
  compareOriginal,
  encodeBackup,
  encodeOriginal,
  exportOriginal,
  pageOriginals,
  preserved,
  preservedInfo,
  type Review,
} from './archiveRecovery'
import {
  assess,
  canBackUp,
  check,
  checkRevision,
  fields,
  futureArchive,
  matchesAssessment,
  refused,
  type Proof,
} from './archiveVerified'
import { validId } from './validation'

function validSeed(seed: number | null): seed is number {
  return seed !== null && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff
}

const backupCheckpoint = (mode: Mode) => ['previous-approach', mode]
const latestRetry = (mode: Mode) => ['saved-retry', mode]
const retryCheckpoint = (mode: Mode, digest: string) => ['retry-approach', mode, digest]

// A fresh Sandbox already owns every upgrade. A practice landing alone
// must not fill storage or displace a previous attempt that earned progress.
function earnedProgress(record: FlightRecord) {
  const { journal } = record.voyage.snapshot
  return (
    journal.discoveries.length > 0 ||
    journal.sampled.length > 0 ||
    journal.visited.length > 1 ||
    (journal.mode !== 'sandbox' && Object.values(journal.upgrades).some((level) => level > 0)) ||
    ('expedition' in record && record.expedition.samples.length > 0) ||
    ('shipLog' in record && record.shipLog.calls.length > 0) ||
    ('missions' in record && (!!record.missions.active || record.missions.reports.length > 0))
  )
}

type SavedRetry = SaveDetails & { digest: string }
type BackupHistory = { owner: string; row?: Row; retry?: true; savedAt?: number; unchecked?: true }

// Never overwrite an unrelated row at a preservation key.
function preserve(store: IDBObjectStore, key: IDBValidKey, row: Row, copy: unknown) {
  if (copy === absent) store.add(row, key)
  else if (!isRow(copy) || !equalRows(row, copy)) conflict()
}

function header(input: SlotHeader): SlotHeader {
  fields(input, ['mode', 'revision', 'seed', 'time'])
  const { mode, revision, seed, time } = input
  check(
    ['sol', 'unknown', 'sandbox'].includes(mode) &&
      Number.isSafeInteger(revision) &&
      (revision === 0
        ? seed === null && time === null
        : revision > 0 && validSeed(seed) && Number.isFinite(time)),
  )
  return Object.freeze({ mode, revision, seed, time })
}

function match(expected: SlotHeader, actual: SlotHeader) {
  if (
    actual.mode !== expected.mode ||
    actual.revision !== expected.revision ||
    !Object.is(actual.seed, expected.seed) ||
    !Object.is(actual.time, expected.time)
  )
    conflict()
}

function selection(mode: Mode, authority: Authority) {
  check(
    authority.mode === mode &&
      validSeed(authority.seed) &&
      authority.generatorVersion === 1 &&
      validId(authority.homeId) &&
      (mode === 'unknown' || authority.homeId === 'sun'),
  )
}

function describe(record: FlightRecord, revision: number) {
  const {
    time,
    journal: { mode, seed },
  } = record.voyage.snapshot
  return header({ mode, revision, seed, time })
}

// A damaged or empty slot has no trustworthy earlier row. The new flight
// may still have its launch pose, including after an interrupted first edit.
async function firstApproach(
  updated: SlotHeader,
  row: Row,
  launch: FlightRecord | undefined,
  authority: Authority,
  signal: AbortSignal,
) {
  if (!launch) return row
  const record = await verify(launch, authority, signal)
  const start = describe(record, updated.revision)
  check(start.mode === updated.mode && start.seed === updated.seed)
  const bytes = await serialize(start, record, signal)
  return { bytes, digest: await checksum(bytes) }
}

function parse(bytes: Uint8Array<ArrayBuffer>) {
  check(bytes.length <= limit)
  return JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
}

export async function checksum(bytes: Uint8Array<ArrayBuffer>) {
  check(bytes.length <= limit)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  check(digest instanceof ArrayBuffer && digest.byteLength === 32)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function decode(
  raw: Row,
  mode: Mode,
  value: { header: SlotHeader; record: FlightRecord } = parse(raw.bytes),
) {
  fields(value, ['header', 'record'])
  const saved = header(value.header)
  const record = flightEnvelope(value.record)
  check(saved.mode === mode && saved.revision > 0)
  const snapshot = record.voyage.snapshot
  check(
    Object.is(saved.seed, snapshot.journal?.seed) &&
      saved.mode === snapshot.journal.mode &&
      Object.is(saved.time, snapshot.time),
  )
  return { header: saved, record, row: raw }
}

function earnedFlight(row: Row, mode: Mode) {
  const { record } = decode(row, mode)
  if (earnedProgress(record)) return { row, record }
}

function localDecodeError(error: unknown) {
  return error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError
}

function recovery(value: unknown) {
  const type = 'application/json'
  if (isRow(value)) {
    check(value.bytes.length <= limit)
    try {
      parse(value.bytes)
      return new Blob([value.bytes], { type })
    } catch {
      value = { digest: value.digest, damagedText: new TextDecoder().decode(value.bytes) }
    }
  }
  // An unknown structured clone can contain cycles, shared graphs or binary
  // data. Avoid expanding one array buffer into millions of JSON properties.
  const seen = new WeakSet<object>()
  let remaining = limit
  const json = JSON.stringify(value, (key, item: unknown) => {
    remaining -= key.length + (typeof item === 'string' ? item.length : 16)
    check(remaining >= 0)
    if (typeof item === 'bigint') return String(item)
    if (item && typeof item === 'object') {
      if (seen.has(item)) return '[repeated reference]'
      seen.add(item)
      if (ArrayBuffer.isView(item) || item instanceof ArrayBuffer) {
        remaining -= item.byteLength
        check(remaining >= 0)
        return new TextDecoder().decode(item)
      }
      if (Array.isArray(item)) check(item.length <= 65536)
    }
    return item
  })
  return new Blob([json ?? 'null'], { type })
}

const verifier = { checksum, decode, selection, verify }

interface PlayerProfile {
  namespace: string
  changed(deferSync?: boolean): void
}

export function transferHeader(bytes: Uint8Array<ArrayBuffer>) {
  return header(parse(bytes)?.header)
}

export function transferDetails(bytes: Uint8Array<ArrayBuffer>) {
  const value = parse(bytes)
  // A portable file has no local trajectory stamp. The world is verified
  // only after confirmation, so never promise a safe orbit in this preview.
  return { ...header(value?.header), ...saveDetails(value?.record, undefined, 'unchecked') }
}

function archive(profile?: PlayerProfile) {
  const lifetime = new AbortController()
  const open = connections(profile?.namespace)
  const keptSeparate = new WeakSet<SlotHeader>()
  const active = new Set<Mode>()
  // A digest detects damage, never authority. Keep one small proof per mode
  // of bytes actually read or written with the corresponding live authority.
  const verified = new Map<Mode, Proof & { replace: boolean }>()
  // The root can await world creation between selection and load. Preserve
  // its exact observation without adding fields to the public header.
  const selections = new WeakMap<
    SlotHeader,
    { mark: number; digest?: string; details?: SaveDetails; commitId?: string; checkpoint?: string }
  >()
  function selected(
    saved: SlotHeader,
    mark: number,
    digest?: string,
    details?: SaveDetails,
    commitId?: string,
    checkpoint?: string,
  ) {
    const result = header(saved)
    selections.set(result, {
      mark,
      ...(digest && { digest }),
      ...(details && { details }),
      ...(commitId && { commitId }),
      ...(checkpoint && { checkpoint }),
    })
    return result
  }
  function rememberWrite(
    saved: SlotHeader,
    digest: string,
    details: SaveDetails,
    deferSync = false,
    checkpoint?: string,
  ) {
    const mark = saved.revision
    if (!lifetime.signal.aborted)
      verified.set(saved.mode, { header: saved, mark, digest, replace: true, details })
    if (profile && !lifetime.signal.aborted) queueMicrotask(() => profile.changed(deferSync))
    return selected(saved, mark, digest, details, undefined, checkpoint)
  }
  let writes = 0
  let reads = 0
  let reviewOwner: AbortController | undefined
  // Retain at most one bounded comparison per mode. A caller's fingerprint
  // cannot stand in for the original bytes at the second inspection.
  const assessments = new Map<Mode, Review>()

  async function earlierRow(mode: Mode, mark: number, digest: string, signal: AbortSignal) {
    const row = await transact(
      open,
      checkpointKey(mode),
      signal,
      { track: mode },
      (value, _, revision) => {
        if (revision !== mark || !isRow(value) || value.digest !== digest) conflict()
        return value
      },
    )
    if (row === absent || (await checksum(row.bytes)) !== digest) conflict()
    return row
  }

  function backupValue(mode: Mode, signal: AbortSignal) {
    return transact(open, backupKey(mode), signal, {}, (value) => value)
  }

  async function retiringBackup(
    mode: Mode,
    mark: number,
    signal: AbortSignal,
    outgoing: string,
    incoming?: string,
  ) {
    const value = await backupValue(mode, signal)
    if (value === absent) return
    if (
      isRow(value) &&
      value.bytes.length <= limit &&
      value.digest === (await checksum(value.bytes))
    ) {
      // The next slot and backup will already contain these flights. A
      // restore from another file or device can displace a third flight.
      if (value.digest === incoming || value.digest === outgoing) return
      try {
        return earnedFlight(value, mode)
      } catch (error) {
        if (!localDecodeError(error)) throw error
      }
    }
    // An unreadable backup must never become a playable retry. Move its
    // exact raw form aside using the same bounded encoding as slot repair.
    // Storage, cancellation and hashing failures above still abort the save.
    signal.throwIfAborted()
    const bytes = encodeBackup(value)
    return { damaged: { bytes, mark, key: preserved(mode, await checksum(bytes)) } }
  }

  async function backupHistory(mode: Mode, digest: string, signal: AbortSignal) {
    const saved = await transact(
      open,
      backupCheckpoint(mode),
      signal,
      {},
      (value) => value as BackupHistory | null,
    )
    if (saved !== absent && saved?.owner === digest) return saved
  }

  async function earlierBackup(
    mode: Mode,
    digest: string,
    signal: AbortSignal,
    history?: BackupHistory,
  ) {
    const row =
      history?.row ??
      (await transact(open, retryCheckpoint(mode, digest), signal, {}, (value) => value))
    if (row === absent) return
    if (!isRow(row) || row.digest !== (await checksum(row.bytes))) conflict()
    return row
  }

  // On a repeat the original stays in the backup, so the current attempt
  // is at risk. A fresh start, transfer or first retry puts the backup at risk
  // instead. Keep earned progress in the same transaction as the new save.
  async function displacement(
    mode: Mode,
    mark: number,
    row: Row | typeof absent,
    source: LocalHistory & { savedAt?: number },
    policy: boolean | 'separate' | undefined,
    retry: boolean,
    signal: AbortSignal,
    incoming?: string,
  ) {
    if (!policy || row === absent) return
    if (policy === 'separate') {
      const original = preserved(mode, row.digest)
      return {
        original,
        separate: true,
        checkBackup: false,
        apply: (store: IDBObjectStore, copy: unknown) => preserve(store, original, row, copy),
      }
    }
    const repeat = retry && source.retry && (await hasKey(open, backupKey(mode), signal))
    const retiring = repeat
      ? earnedFlight(row, mode)
      : await retiringBackup(mode, mark, signal, row.digest, incoming)
    if (repeat && !retiring) return
    const damaged = retiring && 'damaged' in retiring ? retiring.damaged : undefined
    const flight = retiring && 'row' in retiring ? retiring : undefined
    const digest = flight?.row.digest
    const earlier = source.checkpoint
      ? await earlierRow(mode, mark, source.checkpoint, signal)
      : undefined
    const history = digest && !repeat ? await backupHistory(mode, digest, signal) : undefined
    const paired = repeat ? earlier : history?.row
    if (paired && !repeat && (!isRow(paired) || paired.digest !== (await checksum(paired.bytes))))
      conflict()
    const original = damaged?.key ?? (digest && preserved(mode, digest))
    const previous = repeat ? source : history
    const attempt: SavedRetry | undefined =
      flight && (repeat || history?.retry === true)
        ? {
            digest: flight.row.digest,
            ...saveDetails(
              flight.record,
              isSaveDate(previous?.savedAt) ? previous.savedAt : undefined,
              previous?.unchecked ? 'unchecked' : !!paired,
            ),
          }
        : undefined
    return {
      original,
      separate: !!repeat,
      checkBackup: !!damaged,
      apply(store: IDBObjectStore, copy: unknown, previousBackup: unknown) {
        if (damaged) {
          compareOriginal(damaged, previousBackup, mark)
          if (copy === absent) store.add(previousBackup, damaged.key)
          else compareOriginal(damaged, copy, mark)
        }
        if (flight && original) {
          preserve(store, original, flight.row, copy)
          const details =
            attempt ??
            saveDetails(
              flight.record,
              isSaveDate(previous?.savedAt) ? previous.savedAt : undefined,
              !previous || previous.unchecked ? 'unchecked' : !!paired,
            )
          store.put(
            { ...details, mode, digest: flight.row.digest },
            preservedInfo(mode, flight.row.digest),
          )
          if (attempt) store.put(attempt, latestRetry(mode))
          if (paired) store.put(paired, retryCheckpoint(mode, flight.row.digest))
        }
        if (!repeat) {
          store.put(row, backupKey(mode))
          if (earlier || source.retry || source.savedAt) {
            const saved: BackupHistory = {
              owner: row.digest,
              ...(earlier && { row: earlier }),
              ...(source.unchecked && { unchecked: true }),
              ...(source.retry && { retry: true }),
              ...(source.savedAt && { savedAt: source.savedAt }),
            }
            store.put(saved, backupCheckpoint(mode))
          } else store.delete(backupCheckpoint(mode))
        }
      },
    }
  }

  async function run<T>(
    mode: Mode,
    caller: AbortSignal,
    work: (signal: AbortSignal) => Promise<T>,
  ) {
    const signal = AbortSignal.any([caller, lifetime.signal])
    signal.throwIfAborted()
    check(['sol', 'unknown', 'sandbox'].includes(mode))
    if (active.has(mode)) throw new Error('Archive slot busy')
    active.add(mode)
    try {
      return await work(signal)
    } finally {
      active.delete(mode)
    }
  }

  async function current(
    mode: Mode,
    signal: AbortSignal,
    {
      read,
      source,
      selection,
    }: {
      read?: boolean
      source?: Awaited<ReturnType<typeof observe>>
      selection?: SlotHeader
    } = {},
  ) {
    const {
      value: raw,
      mark,
      savedAt,
      checkpoint,
      unchecked,
    } = source ?? (await observe(open, mode, signal))
    signal.throwIfAborted()
    const known = verified.get(mode)
    const chosen = selection && selections.get(selection)
    if (chosen && chosen.mark !== mark) conflict()
    if (raw === absent) {
      checkRevision(0, mark, known)
      return {
        mark,
        header: header({ mode, revision: 0, seed: null, time: null }),
        record: null,
        row: absent,
        details: undefined,
      } as const
    }
    check(isRow(raw) && raw.digest.length === 64 && raw.digest === (await checksum(raw.bytes)))
    signal.throwIfAborted()
    if (chosen && chosen.digest !== raw.digest) conflict()
    // Reuse only a previously verified header after hashing the actual bytes.
    // Reads always decode and resolve again. The final CAS still compares
    // every byte, including after a cache hit.
    const slot =
      !read && known?.replace && known.digest === raw.digest
        ? { header: known.header, record: null, row: raw }
        : decode(raw, mode)
    checkRevision(slot.header.revision, mark, known, raw.digest)
    const details = slot.record
      ? saveDetails(slot.record, savedAt, unchecked ? 'unchecked' : !!checkpoint)
      : known?.details
    return { ...slot, mark, details, checkpoint }
  }

  // Keep a cold replacement's decoded graph out of the encode and CAS phases.
  async function previous(
    expected: SlotHeader,
    authority: Authority,
    signal: AbortSignal,
    source: Awaited<ReturnType<typeof observe>>,
    selection: SlotHeader,
  ) {
    const slot = await current(expected.mode, signal, { source, selection })
    match(expected, slot.header)
    if (slot.record) {
      if (slot.header.seed !== authority.seed)
        throw new Error('Read the previous voyage with its own authority before replacing it.')
      await verify(slot.record, authority, signal)
    }
    return { previous: slot.row, mark: slot.mark } as const
  }

  // A readable envelope stays on the normal path even if its authority
  // cannot currently be resolved. Storage and crypto errors propagate.
  async function review(mode: Mode, signal: AbortSignal): Promise<Review> {
    const captured = await transact(open, mode, signal, { track: mode }, (value, store, mark) => {
      if (value === absent) conflict()
      return { value, mark }
    })
    signal.throwIfAborted()
    if (captured === absent) conflict()
    const { value, mark } = captured
    const bytes = encodeOriginal(value)
    let prior = 0
    if (isRow(value)) {
      const intact = value.digest === (await checksum(value.bytes))
      signal.throwIfAborted()
      let readable = false
      try {
        const payload = parse(value.bytes)
        if (futureArchive(payload)) throw new Error('Newer archive version. Keep this save.')
        const n = payload?.header?.revision
        if (Number.isSafeInteger(n) && n > 0) prior = n
        decode(value, mode, payload)
        readable = true
      } catch (error) {
        // Only local parsing and structural checks can establish damage.
        if (!localDecodeError(error)) throw error
      }
      if (intact && readable) throw new Error('Readable save. Review the normal save instead.')
    }
    const last = Math.max(prior || 2 ** 52, mark, verified.get(mode)?.header.revision ?? 0)
    check(last < Number.MAX_SAFE_INTEGER)
    const fingerprint = await checksum(bytes)
    const offer = Object.freeze({ mode, fingerprint, bytes: bytes.length })
    const review = { bytes, mark, revision: last + 1, offer }
    // Don't offer a value that changed during hashing.
    const present = await transact(open, mode, signal, { track: mode }, (raw, store, n) => {
      compareOriginal(review, raw, n)
      return true
    })
    if (present === absent) conflict()
    return review
  }

  function ticket(
    owner: AbortController,
    held: Review | undefined,
    lifetimeSignal: AbortSignal,
    reuse = false,
  ): RecoveryTicket {
    lifetimeSignal.throwIfAborted()
    if (!held) conflict()
    const offer = held.offer
    const { mode, fingerprint } = offer
    const witness = verified.get(mode)
    const dispose = () => owner.abort()
    lifetimeSignal.addEventListener(
      'abort',
      () => {
        held = undefined
        if (reviewOwner === owner) reviewOwner = undefined
      },
      { once: true },
    )
    return Object.freeze({
      offer,
      dispose,
      stats: () => ({ active: !!held, disposed: lifetimeSignal.aborted }),
      async replace(
        next: FlightRecord,
        authority: Authority,
        caller: AbortSignal,
        position?: SavePosition,
      ) {
        if (!held) throw new Error('Review expired. Inspect the slot again.')
        const attempt = held
        held = undefined
        try {
          return await run(mode, AbortSignal.any([caller, lifetimeSignal]), async (signal) => {
            // Even if another tab restored the original pair, a successful
            // intervening read or write by this owner retires this review.
            if (verified.get(mode) !== witness) conflict()
            selection(mode, authority)
            const record = await verify(next, authority, signal)
            const updated = describe(record, attempt.revision)
            check(updated.mode === mode && updated.seed === authority.seed)
            const bytes = await serialize(updated, record, signal)
            const row = { bytes, digest: await checksum(bytes) }
            const savedAt = Date.now()
            const keep = position?.approach
              ? await firstApproach(updated, row, position.launch, authority, signal)
              : undefined
            const details = saveDetails(record, savedAt, position?.approach)
            const key = preserved(mode, fingerprint)
            const committed = await transact(
              open,
              mode,
              signal,
              { track: mode, write: true, ...(reuse ? { copy: key } : {}) },
              (value, store, mark, copy) => {
                compareOriginal(attempt, value, mark)
                // Verified recovery may reuse only an exact original. C1407
                // still uses add unconditionally as its duplicate-key control.
                if (copy === absent) store.add(value, key)
                else compareOriginal(attempt, copy, mark)
                store.put(row, mode)
                store.put(updated.revision, counter(mode))
                if (keep) store.put(keep, checkpointKey(mode))
                stamp(
                  store,
                  mode,
                  row.digest,
                  savedAt,
                  undefined,
                  keep && {
                    checkpoint: keep.digest,
                    ...(details.unchecked && { unchecked: true }),
                  },
                )
                if (profile) queueSave(store, row, updated, details)
                return true
              },
            )
            if (committed === absent) conflict()
            writes++
            return rememberWrite(updated, row.digest, details, false, keep?.digest)
          })
        } finally {
          dispose()
        }
      },
    })
  }

  // Do not return an inspected or unchanged flight from a stale observation.
  async function confirmSelection(
    { header: saved, row, mark, details }: Awaited<ReturnType<typeof current>>,
    source: Awaited<ReturnType<typeof observe>>,
    signal: AbortSignal,
  ) {
    if (row !== absent) await access(open, saved.mode, signal, { previous: row, mark })
    signal.throwIfAborted()
    return selected(
      saved,
      mark,
      row === absent ? undefined : row.digest,
      details,
      source.commitId,
      source.checkpoint,
    )
  }

  const common: Omit<RecoverableArchive, 'prepareRecovery'> = {
    exportPreserved: (mode, fingerprint, caller) =>
      run(mode, caller, (signal) => exportOriginal(open, mode, fingerprint, signal, checksum)),
    inspect: (mode, caller) =>
      run(mode, caller, async (signal) => {
        const source = await observe(open, mode, signal)
        return confirmSelection(await current(mode, signal, { source }), source, signal)
      }),
    async read(input, authority, caller, checkpoint = false) {
      const expected = header(input)
      const { mode, seed } = expected
      return run(mode, caller, async (signal) => {
        selection(mode, authority)
        check(seed === null || seed === authority.seed)
        const {
          header: saved,
          row,
          record: source,
          mark,
          details,
        } = await current(mode, signal, { read: true, selection: input })
        match(expected, saved)
        if (!source) return null
        let chosen = source
        if (checkpoint) {
          const digest = selections.get(input)?.checkpoint
          if (!digest) conflict()
          const earlier = await earlierRow(mode, mark, digest, signal)
          const copy = decode(earlier, mode)
          if (copy.header.seed !== saved.seed || copy.header.revision > saved.revision) conflict()
          chosen = copy.record
        }
        const record = await verify(chosen, authority, signal)
        // An authority lookup can span many tasks. Refuse a stale result.
        await access(open, mode, signal, { previous: row, mark })
        signal.throwIfAborted()
        // Reading the fallback verifies that record, never the current
        // flight on its behalf. The write cursor stays on the live slot.
        if (!checkpoint)
          verified.set(mode, {
            header: saved,
            digest: row.digest,
            mark,
            replace: true,
            ...(details && { details }),
          })
        reads++
        return record.version === latestFlightVersion
          ? record
          : Object.freeze(currentRecord(record))
      })
    },
    async write(input, next, authority, caller, options) {
      const expected = header(input)
      const { mode, revision } = expected
      return run(mode, caller, async (signal) => {
        selection(mode, authority)
        check(revision < Number.MAX_SAFE_INTEGER)
        // C707 detaches the candidate synchronously. Hold its first world
        // lookup until the old slot and counter are pinned for the CAS.
        let pending: ReturnType<typeof observe> | undefined
        const pin = () => (pending ??= observe(open, mode, signal))
        const record = await verify(
          next,
          {
            ...authority,
            async star(id, s) {
              await pin()
              s.throwIfAborted()
              return authority.star(id, s)
            },
            async bodies(ids, s, starter) {
              await pin()
              s.throwIfAborted()
              return authority.bodies(ids, s, starter)
            },
          },
          signal,
        )
        const updated = describe(record, revision + 1)
        check(updated.mode === mode && updated.seed === authority.seed)
        const source = await pin()
        const prior = await previous(expected, authority, signal, source, input)
        const backup = await displacement(
          mode,
          prior.mark,
          prior.previous,
          source,
          options?.preservePrevious,
          !!options?.retry,
          signal,
        )
        const bytes = await serialize(updated, record, signal)
        const row = { bytes, digest: await checksum(bytes) }
        const savedAt = Date.now()
        const details = saveDetails(record, savedAt, options?.approach)
        const history: LocalHistory = {}
        if (options?.preservePrevious ? options.retry : source.retry) history.retry = true
        let keep: Row | undefined
        if (options?.approach) {
          if (details.unchecked) history.unchecked = true
          if (!options.preservePrevious && source.checkpoint) history.checkpoint = source.checkpoint
          else {
            // A real flight can descend before its first save. For an old
            // approach without any earlier state, keep its first verified
            // pose rather than chasing the ship all the way to impact.
            keep =
              !options.preservePrevious && prior.previous !== absent
                ? prior.previous
                : await firstApproach(updated, row, options.launch, authority, signal)
            history.checkpoint = keep.digest
          }
        }
        await access(
          open,
          mode,
          signal,
          {
            ...prior,
            next: row,
            revision: updated.revision,
            savedAt,
            history,
            ...(options?.commitId && { commitId: options.commitId }),
          },
          profile || options?.preservePrevious || keep
            ? {
                ...(backup?.original && { original: backup.original }),
                ...(backup?.checkBackup && { backup: backupKey(mode) }),
                apply(store, _previous, _extra, copy, previousBackup) {
                  if (keep) store.put(keep, checkpointKey(mode))
                  backup?.apply(store, copy, previousBackup)
                  if (profile) queueSave(store, row, updated, details)
                },
              }
            : undefined,
        )
        // Never turn a durable commit into an apparent failure on late abort.
        writes++
        const written = rememberWrite(
          updated,
          row.digest,
          details,
          options?.deferSync,
          history.checkpoint,
        )
        if (backup?.separate) keptSeparate.add(written)
        return written
      })
    },
    exportCopy: (mode, caller) =>
      run(mode, caller, async (signal) => {
        const value = await access(open, mode, signal)
        signal.throwIfAborted()
        // Avoid allocating a full parsed graph to export known large JSON.
        // Failed or unavailable crypto must still allow ordinary recovery.
        if (
          isRow(value) &&
          value.bytes.length > 1024 * 1024 &&
          verified.get(mode)?.digest === value.digest
        ) {
          const digest = await checksum(value.bytes).catch(() => null)
          signal.throwIfAborted()
          if (digest === value.digest) return new Blob([value.bytes], { type: 'application/json' })
        }
        return value === absent ? null : recovery(value)
      }),
    stats: () => ({ reads, writes, active: active.size, disposed: lifetime.signal.aborted }),
    dispose() {
      lifetime.abort()
      verified.clear()
      assessments.clear()
    },
  }

  function begin(caller: AbortSignal) {
    reviewOwner?.abort()
    const owner = new AbortController()
    reviewOwner = owner
    const signal = AbortSignal.any([caller, owner.signal, lifetime.signal])
    return { owner, signal }
  }

  const control: RecoverableArchive = {
    ...common,
    async prepareRecovery(mode, caller) {
      const { owner, signal } = begin(caller)
      try {
        const held = await run(mode, signal, (s) => review(mode, s))
        return ticket(owner, held, signal)
      } catch (error) {
        owner.abort()
        if (reviewOwner === owner) reviewOwner = undefined
        throw error
      }
    },
  }

  function classify(mode: Mode, openWorld: OpenStoredWorld, signal: AbortSignal) {
    return run(mode, signal, async (s) => {
      const prior = verified.get(mode)
      const result = await assess(open, mode, prior, openWorld, verifier, s)
      s.throwIfAborted()
      if (result.kind !== 'verified') return result
      const { proof } = result
      // A menu assessment guards against substitution but does not prime
      // a cross-seed overwrite. Only an ordinary read or write can do that.
      verified.set(mode, { ...proof, replace: !!prior?.replace && prior.digest === proof.digest })
      return {
        kind: 'healthy' as const,
        header: selected(
          proof.header,
          proof.mark,
          proof.digest,
          proof.details,
          result.commitId,
          proof.checkpoint,
        ),
      }
    })
  }

  const live: VerifiedArchive = {
    ...common,
    async assessSlot(mode, openWorld, caller) {
      reviewOwner?.abort()
      const signal = AbortSignal.any([caller, lifetime.signal])
      assessments.delete(mode)
      try {
        const result = await classify(mode, openWorld, signal)
        signal.throwIfAborted()
        if (result.kind !== 'damaged') return result
        assessments.set(mode, result.review)
        return Object.freeze({
          kind: 'damaged' as const,
          offer: result.review.offer,
          generation: result.review.mark,
        })
      } catch (error) {
        return refused(error, signal)
      }
    },
    async reviewSlot(expected, openWorld, caller) {
      const { owner, signal } = begin(caller)
      let issued = false
      try {
        // Snapshot even an untrusted caller's description before opening IDB.
        const input: DamagedSlot = {
          kind: expected.kind,
          generation: expected.generation,
          offer: { ...expected.offer },
        }
        const mode = input.offer.mode
        const result = await classify(mode, openWorld, signal)
        signal.throwIfAborted()
        if (result.kind !== 'damaged') return result
        if (!matchesAssessment(input, result.review, assessments.get(mode)))
          return { kind: 'conflict' }
        const next = ticket(owner, result.review, signal, true)
        assessments.delete(mode)
        issued = true
        return { kind: 'ready', ticket: next }
      } catch (error) {
        return refused(error, signal)
      } finally {
        if (!issued) {
          owner.abort()
          if (reviewOwner === owner) reviewOwner = undefined
        }
      }
    },
    listPreserved: (mode, after, caller) =>
      run(mode, caller, (signal) => pageOriginals(open, mode, after, signal)),
  }
  async function verifiedTransfer(
    saved: SlotHeader,
    record: FlightRecord,
    openWorld: OpenTransferWorld,
    signal: AbortSignal,
    incoming: boolean,
  ) {
    check(validSeed(saved.seed))
    const starter = starterLayout(record.voyage.snapshot.journal)
    const world = await openWorld(saved.mode, saved.seed, signal, starter)
    try {
      signal.throwIfAborted()
      selection(saved.mode, world.authority)
      check(world.authority.seed === saved.seed)
      const verified = await verify(record, world.authority, signal)
      let separate = false
      const start = incoming ? await world.verifyStart(verified) : undefined
      if (!incoming && (await hasKey(open, backupKey(saved.mode), signal)))
        separate = !(await canBackUp(world, verified, signal))
      signal.throwIfAborted()
      return { record: verified, separate, approach: start?.approach }
    } finally {
      world.dispose()
    }
  }

  // Background metadata reads must not consume the three foreground open
  // requests reserved for a simultaneous menu inspection of all modes.
  const log = syncLog(connections(profile?.namespace))
  const backupIndex = connections(profile?.namespace)
  const transfer = {
    log,
    keptSeparate: (header: SlotHeader) => keptSeparate.has(header),
    details: (header: SlotHeader) => selections.get(header)?.details ?? {},
    hasCheckpoint(header: SlotHeader) {
      // The first available pose in an imported descent is the fallback
      // for later saves. Until it advances there is only one choice.
      const selected = selections.get(header)
      return !!selected?.checkpoint && selected.checkpoint !== selected.digest
    },
    commitId: (header: SlotHeader) => selections.get(header)?.commitId,
    // Keep the chosen device revision, its backup and its sync queue intact.
    // Package the interrupted pose (and any independent launch pose) as
    // portable files. Validate the structure locally even without a catalogue
    // connection. Import still verifies the world and the physical start.
    preserveInterruption(
      selected: SlotHeader,
      copy: Autosave,
      caller: AbortSignal,
      checkPlayer: () => void,
    ) {
      const { mode } = selected
      return run(mode, caller, async (signal) => {
        async function file(record: FlightRecord, details: SaveDetails) {
          const saved = describe(record, 1)
          if (saved.mode !== mode) conflict()
          const bytes = await serialize(
            saved,
            { ...record, voyage: captureHistory(record.voyage) },
            signal,
          )
          const digest = await checksum(bytes)
          const key = preserved(mode, digest)
          const row = { bytes, digest }
          return {
            key,
            digest,
            keep(store: IDBObjectStore, original: unknown) {
              preserve(store, key, row, original)
              // An identical preserved file can already have a known date.
              if (original === absent)
                store.put({ ...details, mode, digest }, preservedInfo(mode, digest))
            },
          }
        }
        if (!selections.has(selected)) conflict()
        const flight = await file(
          copy.record,
          saveDetails(copy.record, copy.savedAt, copy.approach),
        )
        const launch =
          copy.launch && (await file(copy.launch, saveDetails(copy.launch, undefined, 'unchecked')))
        const { row, mark, header } = await current(mode, signal, { selection: selected })
        if (row === absent) conflict()
        match(selected, header)
        const result = await transact(
          open,
          mode,
          signal,
          {
            write: true,
            track: mode,
            copy: recoveryKey,
            original: flight.key,
            ...(launch && { backup: launch.key }),
          },
          (device, store, revision, pending, original, earlier) => {
            checkPlayer()
            if (revision !== mark || !isRow(device) || !equalRows(device, row)) conflict()
            const recovery = pending as Autosave | null
            if (
              recovery?.id !== copy.id ||
              recovery.savedAt !== copy.savedAt ||
              recovery.record.voyage.snapshot.journal.mode !== mode
            )
              conflict()
            flight.keep(store, original)
            if (launch && launch.digest !== flight.digest) launch.keep(store, earlier)
            store.delete(recoveryKey)
          },
        )
        if (result === absent) conflict()
      })
    },
    // Reading a transfer card must not lock the mode or compete for the
    // three foreground opens used when the pilot returns to Saved flights.
    async summary(mode: Mode, signal: AbortSignal) {
      const source = await observe(connections(profile?.namespace), mode, signal)
      const slot = await current(mode, signal, { source })
      return { ...slot.header, ...slot.details }
    },
    hasBackup: (mode: Mode, signal: AbortSignal) => hasKey(backupIndex, backupKey(mode), signal),
    async savedRetry(mode: Mode, signal: AbortSignal) {
      const value = await transact(
        connections(profile?.namespace),
        latestRetry(mode),
        signal,
        {},
        (v) => v as SavedRetry,
      )
      if (
        value === absent ||
        !value ||
        typeof value.digest !== 'string' ||
        !sha256.test(value.digest)
      )
        return null
      return {
        digest: value.digest,
        ...(isPreview(value.preview) && { preview: value.preview }),
        ...(isSaveDate(value.savedAt) && { savedAt: value.savedAt }),
      }
    },
    async queued(mode: Mode, state: SyncState, signal: AbortSignal) {
      if (!state.pending) conflict()
      const row = await log.read(mode, state.pending, signal)
      check(row.digest === (await checksum(row.bytes)))
      signal.throwIfAborted()
      return row
    },
    async backup(mode: Mode, signal: AbortSignal) {
      // Read the displaced flight, its optional date and the active revision
      // together. Older clients may have replaced only the flight bytes.
      const snapshot = await transact(
        open,
        backupKey(mode),
        signal,
        { track: mode, copy: backupCheckpoint(mode) },
        (row, _, currentRevision, copy) => {
          if (row === absent) return null
          check(isRow(row))
          const history = copy as BackupHistory | null
          const savedAt = history?.owner === row.digest ? history.savedAt : undefined
          return { row, currentRevision, ...(isSaveDate(savedAt) && { savedAt }) }
        },
      )
      if (snapshot === absent || !snapshot) return null
      const { row, ...details } = snapshot
      check(row.digest === (await checksum(row.bytes)))
      signal.throwIfAborted()
      return { bytes: row.bytes, ...details }
    },
    // Pin the guest bytes to their digest. The destination reopens the
    // original world and validates the entire record before committing.
    source(mode: Mode, caller: AbortSignal) {
      return run(mode, caller, async (signal) => {
        const { row, details } = await current(mode, signal)
        if (row === absent) throw new Error('No guest save in this slot')
        return { bytes: row.bytes, digest: row.digest, savedAt: details?.savedAt }
      })
    },
    replace(
      mode: Mode,
      state: SyncState,
      data: Uint8Array<ArrayBuffer>,
      openWorld: OpenTransferWorld,
      caller: AbortSignal,
      origin?: {
        savedAt?: number
        retryDigest?: string
        remote?: { head: string; latest: boolean; digest: string }
        browserFingerprints?: readonly string[]
      },
    ) {
      return run(mode, caller, async (signal) => {
        check(data.byteLength <= limit)
        const bytes = data.slice()
        const digest = await checksum(bytes)
        const remote = origin?.remote
        if (remote) check(!!profile && digest === remote.digest)
        const batch = origin?.browserFingerprints
        if (batch)
          check(
            !!remote?.latest &&
              batch.length > 0 &&
              batch.length <= 3 &&
              batch.every((key) => sha256.test(key)),
          )
        const source = decode({ bytes, digest }, mode)
        const { record, approach } = await verifiedTransfer(
          source.header,
          source.record,
          openWorld,
          signal,
          true,
        )
        // A cached header only proves the archive was readable. Check the
        // displaced flight itself before letting it take the backup slot.
        const local = await observe(open, mode, signal)
        const prior = await current(mode, signal, { read: true, source: local })
        if (prior.mark !== state.revision || prior.header.revision !== state.revision) conflict()
        // Only file imports can be a no-op. A previous import may have
        // rewritten the device revision. Compare the whole flight, then
        // recheck the row and counter after the asynchronous verification.
        if (
          !origin &&
          prior.row !== absent &&
          (equalBytes(bytes, prior.row.bytes) ||
            (source.header.seed === prior.header.seed &&
              Object.is(source.header.time, prior.header.time) &&
              equalBytes(await serialize(prior.header, record, signal), prior.row.bytes)))
        )
          return confirmSelection(prior, local, signal)
        const outgoing =
          prior.record &&
          (await verifiedTransfer(prior.header, prior.record, openWorld, signal, false))
        if (origin?.retryDigest !== undefined) check(!remote && digest === origin.retryDigest)
        const history = !remote || approach ? await backupHistory(mode, digest, signal) : undefined
        const retry = !!origin?.retryDigest || (!remote && history?.retry === true)
        const backup = await displacement(
          mode,
          prior.mark,
          prior.row,
          local,
          outgoing?.separate ? 'separate' : true,
          retry,
          signal,
          digest,
        )
        // Revisions are device-local. Never copy the remote high-water mark.
        const saved = describe(record, state.revision + 1)
        check(saved.mode === mode && saved.seed === source.header.seed)
        const encoded = await serialize(saved, record, signal)
        const next = { bytes: encoded, digest: await checksum(encoded) }
        // Portable files carry no play date. Give the import its own local
        // commit ID so resume can distinguish it from an undated legacy slot.
        const savedAt = origin?.savedAt
        const details = saveDetails(record, savedAt, approach)
        const keep = approach
          ? ((await earlierBackup(mode, digest, signal, history)) ?? next)
          : undefined
        await access(
          open,
          mode,
          signal,
          {
            previous: prior.row,
            mark: prior.mark,
            next,
            revision: saved.revision,
            ...(!origin && { commitId: crypto.randomUUID() }),
            history: {
              ...(keep && { checkpoint: keep.digest }),
              ...(details.unchecked && { unchecked: true }),
              ...(retry && { retry: true }),
            },
            ...(savedAt && { savedAt }),
          },
          {
            ...(remote && { key: baseKey(mode) }),
            ...(backup?.checkBackup && { backup: backupKey(mode) }),
            ...(backup?.original && { original: backup.original }),
            protectRecovery: !!batch,
            apply(store, _previous, extra, copy, previousBackup) {
              backup?.apply(store, copy, previousBackup)
              if (keep) store.put(keep, checkpointKey(mode))
              if (remote) acceptRemote(store, mode, extra, state, remote.head)
              if (batch) store.put(batch, browserKey(mode))
              if (profile && !remote?.latest) queueSave(store, next, saved, details)
            },
          },
        )
        writes++
        const selected = rememberWrite(saved, next.digest, details, false, keep?.digest)
        if (backup?.separate) keptSeparate.add(selected)
        return selected
      })
    },
  }
  return { control, live, transfer }
}

export const createFlightArchive = (): RecoverableArchive => archive().control
export const createVerifiedArchive = (): VerifiedArchive => archive().live
export function createPlayerArchive(profile?: PlayerProfile) {
  const { live, transfer } = archive(profile)
  return { live, transfer }
}
