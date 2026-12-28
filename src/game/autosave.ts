import { isMode, uuid } from '../core/cloudProtocol'
import type { FlightRecord, Mode, SlotHeader } from '../core/contracts'
import { absent, connections, hasKey, recoveryKey, transact } from './archiveStorage'
import { flightEnvelope } from './flightRecord'

const prepareTimeout = 5000

// Native structured cloning preserves signed zero and avoids encoding a large
// journal or waiting for a catalogue worker while the page is going away.
export interface RecoveryContext {
  readonly retry?: true
  readonly approach?: true | 'unchecked'
  readonly launch?: FlightRecord
}

export interface Autosave extends RecoveryContext {
  readonly id: string
  readonly savedAt: number
  /** Absent on older recovery copies. Only promote over the same observed revision. */
  readonly baseRevision?: number
  /** The exact archive write in progress when this copy was captured. */
  readonly pendingCommit?: string
  /** A fresh launch was taking over an occupied mode when the tab closed. */
  readonly replacing?: true
  readonly record: FlightRecord
}

// A closing page can miss the completion event of its own durable write.
// A different tab can reach the same revision, even with the same seed.
export function followsCommit(
  copy: Autosave,
  header: SlotHeader | undefined,
  commitId: (header: SlotHeader) => string | undefined,
) {
  return (
    copy.pendingCommit !== undefined &&
    copy.baseRevision !== undefined &&
    header?.revision === copy.baseRevision + 1 &&
    header.mode === copy.record.voyage.snapshot.journal.mode &&
    commitId(header) === copy.pendingCommit
  )
}

interface Owner {
  id: string
  mode: Mode
}

type Refresh = { key: 'pendingCommit' | 'id'; value: string }

function commit(
  db: IDBDatabase,
  checkpoint: Autosave,
  delayed: boolean,
  insert: boolean,
  refresh?: Refresh,
) {
  return new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction('slots', 'readwrite')
    const store = tx.objectStore('slots')
    let written = false
    let addition: IDBRequest<IDBValidKey> | undefined
    tx.oncomplete = () => resolve(written)
    tx.onabort = () => {
      // WebKit can report the conflict only on the add request.
      if (addition?.error?.name === 'ConstraintError') resolve(false)
      else reject(tx.error ?? new Error('Recovery write aborted'))
    }
    function put() {
      if (insert) addition = store.add(checkpoint, recoveryKey)
      else store.put(checkpoint, recoveryKey)
      tx.commit()
      written = true
    }
    // Queue a warm write synchronously inside the lifecycle event. A cold
    // open or an earlier insert yields before starting the transaction,
    // letting another tab queue a more recent checkpoint first.
    if ((!delayed && !refresh) || insert) return put()
    const request = store.get(recoveryKey)
    request.onsuccess = () => {
      const stored = request.result as Autosave | undefined
      // An exact ID orders a refresh even if the clock went backwards.
      // Only delayed writes without that identity rely on timestamps.
      if (refresh && stored && stored[refresh.key] !== refresh.value) return
      if (!refresh && stored && stored.savedAt > checkpoint.savedAt) return
      try {
        put()
      } catch (error) {
        reject(error)
        tx.abort()
      }
    }
  })
}

export function recoverySlot(
  namespace?: string,
  preserve?: (header: SlotHeader, copy: Autosave, signal: AbortSignal) => Promise<void>,
) {
  const open = connections(namespace)
  let connection: Promise<IDBDatabase | null> | undefined
  let ready: IDBDatabase | undefined
  let waiting: Owner | undefined
  let owned: Promise<Owner | undefined> = Promise.resolve(undefined)
  let reserved: 'existing' | 'unavailable' | undefined
  // After an empty launch check, another tab can still save while the
  // scene loads. Use an atomic add for the first checkpoint only.
  let first: 'empty' | Promise<boolean> | undefined
  let refreshing: Promise<boolean> | undefined
  let disposed = false
  let starting = 0

  function closeWhenIdle() {
    // IndexedDB lets an open transaction finish after close(), but a write
    // waiting for the first insert still needs to start its transaction.
    if (disposed && !starting) void connection?.then((db) => db?.close())
  }

  // An adopted flight warms its connection before the pilot takes over.
  // This lets pagehide queue a final put without waiting for IndexedDB.
  function prepare() {
    return (connection ??= open(true, AbortSignal.timeout(prepareTimeout))
      .then((db) => {
        if (db) {
          ready = db
          db.onversionchange = db.onclose = () => {
            connection = undefined
            ready = undefined
            db.close()
          }
        }
        return db
      })
      .catch(() => {
        connection = undefined
        return null
      }))
  }

  return {
    prepare,
    // A special launch or a retry must not take ownership of an earlier
    // checkpoint. Let a cold write queue its transaction before checking
    // the key, then detach even if both flights use the same mode.
    async protectExisting(signal: AbortSignal) {
      if (waiting) {
        await prepare()
        if (refreshing || (first && first !== 'empty')) await owned
      }
      signal.throwIfAborted()
      owned = Promise.resolve(undefined)
      try {
        // Keep the initial probe short. A retry should allow the same slow
        // storage that can still open in time for a recovery write.
        const timeout = reserved === 'unavailable' ? prepareTimeout : 3000
        const check = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
        const found = await hasKey(open, recoveryKey, check)
        signal.throwIfAborted()
        // Another tab may have retired the copy since the previous retry.
        reserved = found ? 'existing' : undefined
        first = found ? undefined : 'empty'
      } catch {
        signal.throwIfAborted()
        reserved = 'unavailable'
      }
    },
    get reserved() {
      return reserved
    },
    async keepCurrent(header: SlotHeader, copy: Autosave, signal: AbortSignal) {
      if (disposed || !preserve || header.mode !== copy.record.voyage.snapshot.journal.mode)
        throw new Error('Cannot archive this interruption')
      await preserve(header, copy, signal)
      // The transaction removed only the displayed copy. Another tab may
      // already have taken its place, so compete for an empty key again.
      reserved = undefined
      first = 'empty'
      owned = Promise.resolve(undefined)
    },
    async read(signal: AbortSignal): Promise<Autosave | undefined> {
      const value = await transact(open, recoveryKey, signal, {}, (row) => row)
      if (value === absent) return
      const {
        id,
        savedAt,
        record,
        baseRevision,
        pendingCommit,
        replacing,
        retry,
        approach,
        launch,
      } = value as Autosave
      if (!uuid.test(id) || !Number.isSafeInteger(savedAt) || savedAt <= 0 || savedAt >= 8.64e15)
        throw new Error('Invalid recovery slot')
      const captured = flightEnvelope(record)
      const { mode, seed } = captured.voyage.snapshot.journal
      if (!isMode(mode) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
        throw new Error('Invalid recovery flight')
      if (baseRevision !== undefined && (!Number.isSafeInteger(baseRevision) || baseRevision < 0))
        throw new Error('Invalid recovery revision')
      if (replacing !== undefined && replacing !== true) throw new Error('Invalid recovery launch')
      if (retry !== undefined && (retry !== true || !replacing)) throw new Error('Invalid retry')
      if (approach !== undefined && approach !== true && approach !== 'unchecked')
        throw new Error('Invalid approach')
      return {
        id,
        savedAt,
        record: captured,
        ...(baseRevision !== undefined && { baseRevision }),
        ...(typeof pendingCommit === 'string' && uuid.test(pendingCommit) && { pendingCommit }),
        ...(replacing && { replacing }),
        ...(retry && { retry }),
        ...(approach && { approach }),
        ...(approach && launch && { launch: flightEnvelope(launch) }),
      }
    },
    claim(id: string, mode: Mode) {
      reserved = undefined
      first = undefined
      waiting = undefined
      owned = Promise.resolve({ id, mode })
    },
    async write(
      record: FlightRecord,
      baseRevision?: number,
      replacing = false,
      pendingCommit?: string,
      refreshOf?: string,
      context?: RecoveryContext,
    ) {
      if (disposed || reserved) return false
      starting++
      try {
        const checkpoint: Autosave = {
          id: crypto.randomUUID(),
          savedAt: Date.now(),
          record,
          ...(baseRevision !== undefined && { baseRevision }),
          ...(pendingCommit && { pendingCommit }),
          ...(replacing && { replacing }),
          ...context,
        }
        const next = { id: checkpoint.id, mode: record.voyage.snapshot.journal.mode }
        const superseding = !!waiting
        waiting = next
        let delayed = !ready
        const db = ready ?? (await prepare())
        // An overlapping refresh may name an aborted or superseded write.
        // As for a legacy claim, follow the exact copy we actually own
        // once that transaction settles. Ordinary warm writes don't wait.
        const guarded = !!(pendingCommit || refreshOf)
        let refresh: Refresh | undefined
        if (refreshOf && !first && !refreshing && !superseding)
          refresh = { key: 'pendingCommit', value: refreshOf }
        else if (guarded && first !== 'empty') {
          const owner = await owned
          if (owner?.mode === next.mode) refresh = { key: 'id', value: owner.id }
        } else if (first && first !== 'empty') {
          // Back-to-back edits must not mistake our own insert for a conflict.
          delayed = true
          await owned
        }
        if (waiting !== next) return false
        waiting = undefined
        if (reserved) return false
        if (!db) throw new Error('Recovery storage unavailable')
        // A verified write can race the transaction. Follow its outcome without
        // losing the last committed or claimed ID if this replacement fails.
        const previous = owned
        const insert = first === 'empty' || (guarded && !refresh)
        const result = commit(db, checkpoint, delayed, insert, refresh)
        if (insert) first = result
        else if (refresh) refreshing = result
        owned = result.then(
          (written) => {
            if (!written && (first === result || refresh)) reserved = 'existing'
            if (first === result) first = undefined
            if (refreshing === result) refreshing = undefined
            return written ? next : previous
          },
          () => {
            if (first === result) first = 'empty'
            if (refreshing === result) refreshing = undefined
            return previous
          },
        )
        return result
      } finally {
        starting--
        closeWhenIdle()
      }
    },
    // A late archive commit in a different tab must not clear this tab's
    // checkpoint. Compare the exact copy we recovered or wrote.
    async clear(mode: Mode) {
      if (reserved) first = 'empty'
      reserved = undefined
      if (waiting?.mode === mode) waiting = undefined
      const current = owned
      const copy = await current
      if (copy?.mode !== mode) {
        if (owned === current) first = 'empty'
        return
      }
      await transact(
        open,
        recoveryKey,
        AbortSignal.timeout(5000),
        { write: true },
        (row, store) => {
          if ((row as Autosave)?.id === copy.id) store.delete(recoveryKey)
        },
      )
      // A new edit can arrive while we delete the last checkpoint. Until
      // deletion commits it must be able to replace our own copy. Only
      // compete for an empty key again if no newer write took ownership.
      if (owned === current) {
        owned = Promise.resolve(undefined)
        first = 'empty'
      }
    },
    dispose() {
      disposed = true
      closeWhenIdle()
    },
  }
}
