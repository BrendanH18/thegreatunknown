import type { Mode, SlotHeader } from '../core/contracts'
import { sha256, uuid } from '../core/cloudProtocol'
import type { SaveDetails } from './saveDetails'
import { absent, conflict, type connections, isRow, transact, type Row } from './archiveStorage'

const pendingKey = (mode: Mode) => ['pending', mode]
const sendingKey = (mode: Mode) => ['uploading', mode]
export const baseKey = (mode: Mode) => ['base', mode]
export const backupKey = (mode: Mode) => ['before-transfer', mode]
export const browserKey = (mode: Mode) => ['browser-transfer', 1, mode]

interface Pending extends SaveDetails {
  digest: string
  request: string
  revision: number
  seed: number | null
  time: number | null
}

export interface SyncState {
  revision: number
  base: string | null
  pending: Pending | null
}

type UploadMarker = SyncState & { previous?: SyncState }

function base(value: unknown) {
  if (value === absent) return null
  if (typeof value !== 'string' || !uuid.test(value)) conflict()
  return value
}

// The marker and the verified slot commit together. No duplicate copy of
// the flight, session token or network dependency on the local save path.
export function queueSave(
  store: IDBObjectStore,
  row: Row,
  { mode, revision, seed, time }: SlotHeader,
  details: SaveDetails = { savedAt: Date.now() },
) {
  // Restoring an undated backup queues the same undated flight for upload.
  const pending: Pending = {
    ...details,
    digest: row.digest,
    request: crypto.randomUUID(),
    revision,
    seed,
    time,
  }
  store.put(pending, pendingKey(mode))
}

export function acceptRemote(
  store: IDBObjectStore,
  mode: Mode,
  previous: unknown,
  observed: SyncState,
  id: string,
) {
  if (base(previous) !== observed.base || !uuid.test(id)) conflict()
  store.put(id, baseKey(mode))
  store.delete(pendingKey(mode))
  // Restoring the current parent can race an already dispatched PUT.
  // Even a second restore can precede its receipt on the same parent.
  if (observed.base !== id) store.delete(sendingKey(mode))
}

function decode(previous: unknown, mark: number, head: unknown): SyncState {
  const pending = previous === absent ? null : (previous as Pending)
  if (
    previous !== absent &&
    (!pending ||
      !uuid.test(pending.request) ||
      (pending.savedAt !== undefined && !Number.isFinite(pending.savedAt)) ||
      !Number.isSafeInteger(pending.seed) ||
      !Number.isFinite(pending.time) ||
      !sha256.test(pending.digest) ||
      pending.revision !== mark ||
      !mark)
  )
    conflict()
  return { revision: mark, pending, base: base(head) }
}

export function syncLog(open: ReturnType<typeof connections>) {
  return {
    async state(mode: Mode, signal: AbortSignal): Promise<SyncState> {
      const state = await transact(
        open,
        pendingKey(mode),
        signal,
        { track: mode, copy: baseKey(mode) },
        (pending, _, mark, head) => decode(pending, mark, head),
      )
      return state === absent ? { revision: 0, base: null, pending: null } : state
    },
    async read(mode: Mode, entry: Pending, signal: AbortSignal) {
      const row = await transact(
        open,
        mode,
        signal,
        { track: mode, copy: pendingKey(mode) },
        (value, _, mark, queued) => {
          if (
            mark !== entry.revision ||
            (queued as Pending)?.request !== entry.request ||
            !isRow(value) ||
            value.digest !== entry.digest
          )
            conflict()
          return value
        },
      )
      if (row === absent) conflict()
      return row
    },
    // A second PUT can start while the first is still committing after
    // a disconnect. Keep both candidates, without retaining flight bytes.
    async sending(mode: Mode, observed: SyncState, signal: AbortSignal) {
      const started = await transact(
        open,
        pendingKey(mode),
        signal,
        { write: true, track: mode, copy: baseKey(mode), original: sendingKey(mode) },
        (pending, store, mark, head, original) => {
          const now = decode(pending, mark, head)
          if (
            !now.pending ||
            now.pending.request !== observed.pending?.request ||
            now.base !== observed.base
          )
            conflict()
          const last = original as SyncState
          if (last?.base === now.base && last.pending) {
            if (last.pending.request === now.pending.request) return true
            // Copy just the prior attempt, never a chain of older markers.
            const { revision, base, pending } = last
            store.put({ ...now, previous: { revision, base, pending } }, sendingKey(mode))
          } else store.put(now, sendingKey(mode))
          return true
        },
      )
      if (started === absent) conflict()
    },
    async sent(mode: Mode, current: SyncState, digest: string, signal: AbortSignal) {
      const sent = await transact(open, sendingKey(mode), signal, {}, (entry) => {
        const latest = entry as UploadMarker
        return latest?.pending?.digest === digest ? latest : latest?.previous
      })
      // Matching bytes identify a candidate. Only the server can confirm
      // the request ID when another device imports the same file.
      if (
        sent !== absent &&
        sent?.base === current.base &&
        sent.pending?.digest === digest &&
        uuid.test(sent.pending.request) &&
        sent.pending.revision === sent.revision &&
        Number.isSafeInteger(sent.revision) &&
        sent.revision > 0 &&
        sent.revision < current.revision
      )
        return sent
    },
    async refused(mode: Mode, request: string, signal: AbortSignal) {
      // Another tab can start a new PUT during the check. Discard only
      // the exact attempt the server refused, preserving its neighbour.
      const key = sendingKey(mode)
      await transact(open, key, signal, { write: true }, (entry, store) => {
        const marker = entry as UploadMarker
        if (marker?.pending?.request === request) {
          if (marker.previous) store.put(marker.previous, key)
          else store.delete(key)
        } else if (marker?.previous?.pending?.request === request) {
          delete marker.previous
          store.put(marker, key)
        }
      })
    },
    async acknowledge(mode: Mode, observed: SyncState, id: string, signal: AbortSignal) {
      const result = await transact(
        open,
        pendingKey(mode),
        signal,
        { write: true, track: mode, copy: baseKey(mode) },
        (pending, store, mark, head) => {
          const now = decode(pending, mark, head)
          if (
            now.base === id &&
            (!now.pending || now.pending.request !== observed.pending?.request)
          )
            return now
          if (now.base !== observed.base || !now.pending || !uuid.test(id)) conflict()
          // A second local save may have committed during the upload. Advance
          // its parent, but leave the new request queued for the next pass.
          store.put(id, baseKey(mode))
          store.delete(sendingKey(mode))
          if (now.pending.request === observed.pending?.request) {
            store.delete(pendingKey(mode))
            now.pending = null
          } else if (mark <= observed.revision) conflict()
          return { ...now, base: id }
        },
      )
      if (result === absent) conflict()
      return result
    },
    async retryAgainst(mode: Mode, observed: SyncState, id: string | null, signal: AbortSignal) {
      const result = await transact(
        open,
        pendingKey(mode),
        signal,
        { write: true, track: mode, copy: baseKey(mode) },
        (pending, store, mark, head) => {
          const now = decode(pending, mark, head)
          if (
            !now.pending ||
            now.pending.request !== observed.pending?.request ||
            now.base !== observed.base ||
            (id === null ? !now.base : !uuid.test(id))
          )
            conflict()
          store.delete(sendingKey(mode))
          if (id === null) store.delete(baseKey(mode))
          else store.put(id, baseKey(mode))
          store.put({ ...now.pending, request: crypto.randomUUID() }, pendingKey(mode))
          return true
        },
      )
      if (result === absent) conflict()
    },
  }
}
