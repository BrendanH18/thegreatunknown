import { createJobs } from '../core'
import { saveModes, type CloudSave } from '../core/cloudProtocol'
import type { FlightRecord, Mode, OpenTransferWorld, SlotHeader } from '../core/contracts'
import { starterLayout } from '../core/spot'
import { checksum, createPlayerArchive, transferHeader } from '../game/archive'
import { serialize } from '../game/archiveCodec'
import {
  ArchiveConflict,
  conflict,
  connections,
  hasKey,
  isRow,
  observe,
  transact,
} from '../game/archiveStorage'
import { browserKey, type SyncState } from '../game/archiveSync'
import { check, fields } from '../game/archiveVerified'
import { followsCommit, recoverySlot, type Autosave } from '../game/autosave'
import { verifyFlight } from '../game/flightRecord'
import { saveDetails, type SaveDetails } from '../game/saveDetails'
import { SessionChanged } from './clerk'
import { RateLimit, StaleSave, type remoteSaves } from './remote'

type Source = { kind: 'recovery' } | { kind: 'slot' | 'backup'; mode: Mode }
interface Flight extends SaveDetails {
  mode: Mode
  seed: number
  source: Source
  digest: string
  fingerprint: string
  checkpoint?: string
  equivalents?: Flight[]
}

function matches(save: CloudSave, flight: Flight) {
  return (
    save.digest === flight.digest ||
    save.digest === flight.fingerprint ||
    flight.equivalents?.some((copy) => copy.digest === save.digest)
  )
}

export interface TransferSlot {
  mode: Mode
  incoming: Flight
  uploads: { flight: Flight; position: number }[]
  history: CloudSave[]
  earlierOnly: boolean
  adopt: boolean
  device?: SaveDetails & { seed: number | null }
  cloud?: CloudSave
  syncedPair?: boolean
}
interface Plan extends TransferSlot {
  state: SyncState
  fingerprints: string[]
  outsideHistory: number
}

type BlockReason = 'guestRecovery' | 'guestChanged' | 'accountRecovery' | 'device' | 'account'

class TransferConflict extends ArchiveConflict {
  constructor(readonly reason: BlockReason) {
    super()
  }
}

export interface TransferReport {
  uploaded: number
  existing: number
  unverified: number
  outsideHistory: number
  skipped: Mode[]
  blocked: Record<BlockReason, Mode[]>
  failed: Mode[]
  preserved: Mode[]
  history: boolean
}

// Keep only descriptions between the scan and confirmation. A browser can
// have seven large records. Reopen and compare each before sending its bytes.
function guestFlights(openWorld: OpenTransferWorld, signal: AbortSignal) {
  const guest = createPlayerArchive()
  const recovery = recoverySlot()
  const open = connections()
  const slots = new Map<Mode, { header: SlotHeader; digest: string; savedAt: number | undefined }>()
  let interruption: Flight | undefined
  let checkedRecovery = false

  // A new interruption can arrive during verification or review. Check
  // both sides again even if we only need an earlier or equivalent file.
  async function checkInterruption(mode: Mode) {
    const copy = await recovery.read(signal)
    const linked =
      copy?.baseRevision !== undefined && copy.record.voyage.snapshot.journal.mode === mode
    if (interruption?.mode !== mode) {
      if (linked) conflict()
      return
    }
    if (!linked || copy.id !== interruption.checkpoint || copy.savedAt !== interruption.savedAt)
      conflict()

    // Use the same parent proof as resume. A different tab can reach the
    // next revision too. Only the commit ID bound to these bytes counts.
    const slot = slots.get(mode)
    if (!slot) {
      if (await hasKey(open, mode, signal)) conflict()
      return
    }
    const { value, mark, savedAt, commitId } = await observe(open, mode, signal)
    if (
      !isRow(value) ||
      value.digest !== slot.digest ||
      savedAt !== slot.savedAt ||
      mark > slot.header.revision ||
      (copy.baseRevision !== slot.header.revision &&
        !followsCommit(copy, slot.header, () => commitId)) ||
      (await checksum(value.bytes)) !== slot.digest
    )
      conflict()
  }

  async function read(source: Source, remoteDigest?: string) {
    let record: FlightRecord
    let revision = 1
    let savedAt: number | undefined
    let copy: Autosave | undefined
    let slotDigest: string | undefined
    if (source.kind === 'recovery') {
      copy = await recovery.read(signal)
      if (!copy) return
      record = copy.record
      savedAt = copy.savedAt
    } else {
      const { mode } = source
      let data: Uint8Array<ArrayBuffer>
      if (source.kind === 'slot') {
        if (!(await hasKey(open, mode, signal))) return
        const slot = await guest.transfer.source(mode, signal)
        data = slot.bytes
        savedAt = slot.savedAt
        slotDigest = slot.digest
      } else {
        const backup = await guest.transfer.backup(mode, signal)
        if (!backup) return
        data = backup.bytes
        savedAt = backup.savedAt
      }
      // source() has already checked the slot's header, watermark and
      // record. A backup is a standalone file with only a verified digest.
      const backup = source.kind === 'backup' ? transferHeader(data) : undefined
      const value: { header: SlotHeader; record: FlightRecord } = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(data),
      )
      fields(value, ['header', 'record'])
      const header = backup ?? value.header
      record = value.record
      revision = header.revision
      const snapshot = record.voyage.snapshot
      check(
        revision > 0 &&
          mode === header.mode &&
          mode === snapshot.journal.mode &&
          Object.is(header.time, snapshot.time) &&
          Object.is(header.seed, snapshot.journal.seed),
      )
    }
    const {
      time,
      journal: { mode, seed },
    } = record.voyage.snapshot
    const world = await openWorld(mode, seed, signal, starterLayout(record.voyage.snapshot.journal))
    try {
      const verified = await verifyFlight(record, world.authority, signal)
      const start = await world.verifyStart(verified)
      const header = { mode, revision, seed, time }
      const bytes = await serialize(header, verified, signal)
      const digest = await checksum(bytes)
      // A recovery copy has no revision. Match the same flight in a mode
      // slot even when its device-local revision is greater than one.
      const normalized =
        revision === 1 ? bytes : await serialize({ ...header, revision: 1 }, verified, signal)
      const fingerprint = revision === 1 ? digest : await checksum(normalized)
      const flight: Flight = {
        mode,
        seed,
        source,
        digest,
        fingerprint,
        ...saveDetails(verified, savedAt, start?.approach),
        ...(copy && { checkpoint: copy.id }),
      }
      // An earlier import may already have uploaded this as revision one.
      // Adopt that exact head without publishing a second copy.
      const row =
        remoteDigest === fingerprint
          ? { bytes: normalized, digest: fingerprint }
          : { bytes, digest }
      const slot = slotDigest && { header, digest: slotDigest, savedAt }
      return { flight, row, slot, linked: copy?.baseRevision !== undefined }
    } finally {
      world.dispose()
    }
  }

  return {
    async scan(report: TransferReport) {
      const sources: Source[] = []
      for (const mode of saveModes) sources.push({ kind: 'backup', mode }, { kind: 'slot', mode })
      sources.push({ kind: 'recovery' })
      const flights: Flight[] = []
      for (const source of sources) {
        try {
          const item = await read(source)
          if (source.kind === 'recovery') checkedRecovery = true
          if (!item) continue
          const { flight, slot, linked } = item
          if (slot) slots.set(flight.mode, slot)
          if (linked) {
            interruption = flight
            await checkInterruption(flight.mode)
          }
          flights.push(flight)
        } catch (error) {
          signal.throwIfAborted()
          if (
            error instanceof SessionChanged ||
            (error instanceof DOMException && error.name === 'SecurityError')
          )
            throw error
          // A verified interruption with a competing parent needs a
          // decision in the game. Leave this entire mode untouched.
          if (source.kind === 'recovery' && interruption)
            report.blocked.guestRecovery.push(interruption.mode)
          else report.unverified++
        }
      }
      // A backup always trails the restored slot. A linked interruption
      // supersedes it even after a clock correction. Legacy copies still
      // use date order, with recovery winning a tie.
      const order = (flight: Flight) => {
        if (flight.source.kind === 'backup') return -1
        if (flight === interruption) return Infinity
        return flight.savedAt ?? 0
      }
      flights.sort((a, b) => order(a) - order(b))
      const unique = new Map<string, Flight>()
      for (const flight of flights) {
        if (report.blocked.guestRecovery.includes(flight.mode)) continue
        const other = unique.get(flight.fingerprint)
        if (other) {
          // Keep the newest source and date, but recognise an older slot's
          // exact revision if that was the version previously uploaded.
          flight.equivalents = [other, ...(other.equivalents ?? [])]
          unique.delete(flight.fingerprint)
        }
        unique.set(flight.fingerprint, flight)
      }
      return [...unique.values()]
    },
    async reopen(expected: Flight, remoteDigest?: string) {
      expected = expected.equivalents?.find((copy) => copy.digest === remoteDigest) ?? expected
      const item = await read(expected.source, remoteDigest)
      if (
        !item ||
        item.flight.digest !== expected.digest ||
        item.flight.checkpoint !== expected.checkpoint ||
        item.flight.savedAt !== expected.savedAt
      )
        conflict()
      if (checkedRecovery) await checkInterruption(expected.mode)
      return item.row
    },
    dispose() {
      guest.live.dispose()
      recovery.dispose()
    },
  }
}

export async function transferFlights(
  namespace: string,
  remote: ReturnType<typeof remoteSaves>,
  signal: AbortSignal,
  report: TransferReport,
  ui: {
    checkSession(): void
    review(slots: TransferSlot[]): Promise<Set<Mode>>
    progress(mode: Mode): void
    changed(): void
  },
) {
  // The account document has no flight, renderer or active universe.
  const jobs = createJobs(
    () => new Worker(new URL('../workers/stars.worker.ts', import.meta.url), { type: 'module' }),
  )
  const openWorld: OpenTransferWorld = async (mode, seed, caller, starter) => {
    const { transferWorlds } = await import('../flight/transferWorld')
    ui.checkSession()
    return transferWorlds(jobs)(mode, seed, caller, starter)
  }
  const guest = guestFlights(openWorld, signal)
  const account = createPlayerArchive({ namespace, changed: ui.changed })
  const checkpoint = recoverySlot(namespace)
  const { transfer } = account
  const open = connections(namespace)
  async function reportBlock(mode: Mode, error: unknown) {
    if (error instanceof TransferConflict) {
      report.blocked[error.reason].push(mode)
      return
    }
    // A closing tab can create an account interruption between available()
    // and the final guarded write. Recheck only after a refused transaction.
    if (error instanceof ArchiveConflict) {
      const copy = await checkpoint.read(signal).catch(() => undefined)
      signal.throwIfAborted()
      if (copy?.record.voyage.snapshot.journal.mode === mode) {
        report.blocked.accountRecovery.push(mode)
        return
      }
    }
    report.blocked.account.push(mode)
  }

  async function available(mode: Mode, previous?: SyncState) {
    const state = await transfer.log.state(mode, signal)
    if (
      state.pending ||
      (previous && (state.revision !== previous.revision || state.base !== previous.base))
    )
      conflict()
    if ((await checkpoint.read(signal))?.record.voyage.snapshot.journal.mode === mode)
      throw new TransferConflict('accountRecovery')
    ui.checkSession()
    return state
  }

  async function plan(
    mode: Mode,
    flights: Flight[],
    history: CloudSave[],
  ): Promise<Plan | undefined> {
    ui.checkSession()
    const state = await available(mode)
    const head = history[0]
    if (state.base && !head) conflict()
    const last = await transact(open, browserKey(mode), signal, {}, (value) => value)
    const incoming = flights.at(-1)!
    const uploads: Plan['uploads'] = []
    const fingerprints: string[] = []
    // Start with the newest guest flight. Insert other flights *behind*
    // the newest matching version, even if another device has played on.
    // A lost response can never make an older backup the active flight.
    const planned: (CloudSave | undefined)[] = [...history]
    let position = 0
    for (const flight of flights.toReversed()) {
      const index = planned.findIndex((save) => save && matches(save, flight))
      if (index >= 0 || (head && Array.isArray(last) && last.includes(flight.fingerprint))) {
        position = Math.max(position, index >= 0 ? index + 1 : 1)
      } else if (position >= 3) {
        continue
      } else {
        uploads.push({ flight, position })
        planned.splice(position, 0, undefined)
        planned.length = Math.min(3, planned.length)
        position++
      }
      fingerprints.push(flight.fingerprint)
    }
    const earlierOnly = uploads[0]?.position !== 0
    const adopt = !earlierOnly || !!(head && state.base !== head.id && matches(head, incoming))
    const unchanged =
      !adopt &&
      !uploads.length &&
      Array.isArray(last) &&
      fingerprints.length === last.length &&
      fingerprints.every((key) => last.includes(key))
    const prior = unchanged ? undefined : await account.live.assessSlot(mode, openWorld, signal)
    if (
      prior &&
      (prior.kind === 'healthy'
        ? prior.header.revision !== state.revision
        : prior.kind !== 'missing' || state.revision)
    )
      throw new TransferConflict('device')
    const outsideHistory = flights.length - fingerprints.length
    if (!prior) {
      report.existing += fingerprints.length
      report.outsideHistory += outsideHistory
      return
    }
    // A sync receipt can outlive the bytes it acknowledged. Only count the
    // two previews as one choice when the verified file still matches too.
    const syncedPair =
      adopt &&
      prior.kind === 'healthy' &&
      head &&
      state.base === head.id &&
      (await transfer.source(mode, signal)).digest === head.digest
    return {
      mode,
      state,
      history,
      uploads,
      incoming,
      earlierOnly,
      adopt,
      fingerprints,
      outsideHistory,
      ...(syncedPair && { syncedPair }),
      ...(adopt &&
        prior.kind === 'healthy' && {
          device: { ...transfer.details(prior.header), seed: prior.header.seed },
        }),
      ...(head && (!earlierOnly || history.length + uploads.length > 3) && { cloud: head }),
    }
  }

  async function reopenGuest(flight: Flight, digest?: string) {
    try {
      return await guest.reopen(flight, digest)
    } catch (error) {
      if (error instanceof ArchiveConflict) throw new TransferConflict('guestChanged')
      throw error
    }
  }

  async function apply({ mode, state, history, uploads, incoming, adopt, fingerprints }: Plan) {
    ui.checkSession()
    ui.progress(mode)
    // The API compares the full ordered history under the slot lock before
    // adding an earlier version. An intervening autosave prompts a retry.
    for (const { flight, position } of uploads) {
      const row = await reopenGuest(flight)
      await available(mode, state)
      // Earlier versions can change without moving the head. Check the
      // entire reviewed order, including inserts already made by this batch.
      if (history.length) {
        const current = (await remote.list(signal))[mode]
        if (current.length !== history.length || current.some((v, i) => v.id !== history[i]!.id))
          conflict()
      }
      const published = await remote.upload(
        mode,
        row,
        history[0]?.id ?? null,
        crypto.randomUUID(),
        signal,
        flight,
        position ? { history, position } : undefined,
      )
      history.splice(position, 0, published)
      history.length = Math.min(3, history.length)
      report.uploaded++
      if (position) report.history = true
    }
    const head = history[0]
    if (!head || (await remote.list(signal))[mode][0]?.id !== head.id) conflict()
    await available(mode, state)
    if (adopt) {
      const row = await reopenGuest(incoming, head.digest)
      ui.checkSession()
      // The receipt, confirmed head, previous account slot and verified
      // browser flight are all committed in the same IndexedDB transaction.
      const saved = await transfer.replace(mode, state, row.bytes, openWorld, signal, {
        ...(incoming.savedAt && { savedAt: incoming.savedAt }),
        remote: { head: head.id, latest: true, digest: head.digest },
        browserFingerprints: fingerprints,
      })
      if (transfer.keptSeparate(saved)) report.preserved.push(mode)
    } else {
      // A retry may find the whole batch already in cloud history, with
      // the pilot having flown on. Remember it without changing that flight.
      await transact(
        open,
        browserKey(mode),
        signal,
        { write: true, create: true, protectRecovery: mode },
        (_, store) => {
          store.put(fingerprints, browserKey(mode))
        },
      )
    }
    if (fingerprints.length > 1) report.history = true
  }

  try {
    ui.checkSession()
    const flights = await guest.scan(report)
    if (!flights.length) return
    // Authenticate the displayed pilot before opening any account archive.
    const history = await remote.list(signal)
    const plans: Plan[] = []
    for (const mode of saveModes) {
      const group = flights.filter((flight) => flight.mode === mode)
      if (!group.length) continue
      try {
        const next = await plan(mode, group, history[mode])
        if (next) plans.push(next)
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof SessionChanged) throw error
        await reportBlock(mode, error)
      }
    }
    // Only the dialog knows which flight is open. Even an empty slot can
    // displace it, so pass every actual transfer before writing any slot.
    const choices = plans.filter((item) => item.adopt || item.uploads.length)
    ui.checkSession()
    if (choices.length) {
      const selected = await ui.review(choices)
      for (const { mode } of choices) {
        if (!selected.has(mode)) report.skipped.push(mode)
      }
    }
    // Keep older clients' upload order useful too. Current clients resume
    // by the original dates even if a failed mode is transferred later.
    plans.sort((a, b) => (a.incoming.savedAt ?? 0) - (b.incoming.savedAt ?? 0))
    for (const item of plans) {
      if (report.skipped.includes(item.mode)) continue
      report.existing += item.fingerprints.length - item.uploads.length
      report.outsideHistory += item.outsideHistory
      try {
        await apply(item)
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof SessionChanged || error instanceof RateLimit) throw error
        if (error instanceof StaleSave || error instanceof ArchiveConflict)
          await reportBlock(item.mode, error)
        else report.failed.push(item.mode)
      }
    }
  } finally {
    guest.dispose()
    checkpoint.dispose()
    account.live.dispose()
    jobs.dispose()
  }
}
