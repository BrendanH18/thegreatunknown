import { isMode, uuid } from '../core/cloudProtocol'
import type { FlightRecord, Mode } from '../core/contracts'
import { absent, connections, scanKeys, transact } from './archiveStorage'
import { flightEnvelope } from './flightRecord'

// This key is never a mode, revision, backup or pending upload. Native
// structured cloning preserves signed zero and avoids encoding a large
// journal or waiting for a catalogue worker while the page is going away.
const recoveryKey = ['autosave', 1]
export interface Autosave {
  readonly id: string
  readonly savedAt: number
  readonly record: FlightRecord
}

interface Owner {
  id: string
  mode: Mode
}

function commit(db: IDBDatabase, checkpoint: Autosave, cold: boolean, insert: boolean) {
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
    // Queue a warm write synchronously inside the lifecycle event. Only a
    // cold open yields before starting the transaction, letting another
    // tab queue a more recent checkpoint first.
    if (!cold || insert) return put()
    const request = store.get(recoveryKey)
    request.onsuccess = () => {
      const stored = request.result as Autosave | undefined
      if (stored && stored.savedAt > checkpoint.savedAt) return
      try {
        put()
      } catch (error) {
        reject(error)
        tx.abort()
      }
    }
  })
}

export function recoverySlot(namespace?: string) {
  const open = connections(namespace)
  let connection: Promise<IDBDatabase | null> | undefined
  let ready: IDBDatabase | undefined
  let waiting: Owner | undefined
  let owned: Promise<Owner | undefined> = Promise.resolve(undefined)
  let reserved: 'existing' | 'unavailable' | undefined
  // After an empty launch check, another tab can still save while the
  // scene loads. Use an atomic add for the first checkpoint only.
  let first: 'empty' | Promise<boolean> | undefined
  let disposed = false

  // Open at the first edit. A warmed connection lets the browser commit a
  // final put on pagehide without a round trip to open the database first.
  function prepare() {
    return (connection ??= open(true, AbortSignal.timeout(5000))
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
        if (first && first !== 'empty') await owned
      }
      signal.throwIfAborted()
      owned = Promise.resolve(undefined)
      try {
        const check = AbortSignal.any([signal, AbortSignal.timeout(3000)])
        let found = false
        await scanKeys(open, IDBKeyRange.only(recoveryKey), check, () => {
          found = true
          return false
        })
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
    async read(signal: AbortSignal): Promise<Autosave | undefined> {
      const value = await transact(open, recoveryKey, signal, {}, (row) => row)
      if (value === absent) return
      const { id, savedAt, record } = value as Autosave
      if (!uuid.test(id) || !Number.isSafeInteger(savedAt) || savedAt <= 0 || savedAt >= 8.64e15)
        throw new Error('Invalid recovery slot')
      const captured = flightEnvelope(record)
      const { mode, seed } = captured.voyage.snapshot.journal
      if (!isMode(mode) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
        throw new Error('Invalid recovery flight')
      return { id, savedAt, record: captured }
    },
    claim(id: string, mode: Mode) {
      reserved = undefined
      first = undefined
      waiting = undefined
      owned = Promise.resolve({ id, mode })
    },
    async write(record: FlightRecord) {
      if (disposed || reserved) return false
      const checkpoint: Autosave = { id: crypto.randomUUID(), savedAt: Date.now(), record }
      const next = { id: checkpoint.id, mode: record.voyage.snapshot.journal.mode }
      waiting = next
      const cold = !ready
      const db = ready ?? (await prepare())
      // Back-to-back edits must not mistake our own insert for a conflict.
      if (first && first !== 'empty') await owned
      if (waiting !== next) return false
      waiting = undefined
      if (reserved) return false
      if (!db) throw new Error('Recovery storage unavailable')
      // A manual save can race the transaction. Follow its outcome without
      // losing the last committed or claimed ID if this replacement fails.
      const previous = owned
      const result = commit(db, checkpoint, cold, first === 'empty')
      if (first === 'empty') first = result
      owned = result.then(
        (written) => {
          if (first === result) {
            first = undefined
            if (!written) reserved = 'existing'
          }
          return written ? next : previous
        },
        () => {
          if (first === result) first = 'empty'
          return previous
        },
      )
      return result
    },
    // A late manual save in a different tab must not clear this tab's
    // checkpoint. Compare the exact copy we recovered or wrote.
    async clear(mode: Mode) {
      reserved = undefined
      first = undefined
      if (waiting?.mode === mode) waiting = undefined
      const current = owned
      const copy = await current
      if (copy?.mode !== mode) return
      await transact(
        open,
        recoveryKey,
        AbortSignal.timeout(5000),
        { write: true },
        (row, store) => {
          if ((row as Autosave)?.id === copy.id) store.delete(recoveryKey)
        },
      )
      if (owned === current) owned = Promise.resolve(undefined)
    },
    dispose() {
      disposed = true
      void connection?.then((db) => db?.close())
    },
  }
}
