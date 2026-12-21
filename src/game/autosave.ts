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

export function recoverySlot(namespace?: string) {
  const open = connections(namespace)
  let connection: Promise<IDBDatabase | null> | undefined
  let ready: IDBDatabase | undefined
  let owned: { id: string; mode: Mode } | undefined
  let reserved: 'existing' | 'unavailable' | undefined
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
    // A direct mode or briefing link bypasses the recovery choice. Check
    // only the key and leave an unseen checkpoint alone until the pilot
    // deliberately saves this flight. Never delay an offline launch for long.
    async protectExisting(signal: AbortSignal) {
      try {
        const check = AbortSignal.any([signal, AbortSignal.timeout(3000)])
        await scanKeys(open, IDBKeyRange.only(recoveryKey), check, () => {
          reserved = 'existing'
          return false
        })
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
      owned = { id, mode }
    },
    async write(record: FlightRecord) {
      if (disposed || reserved) return
      const checkpoint: Autosave = { id: crypto.randomUUID(), savedAt: Date.now(), record }
      owned = { id: checkpoint.id, mode: record.voyage.snapshot.journal.mode }
      // On a warm connection issue the put and commit synchronously
      // inside the lifecycle event, before yielding to the browser.
      const db = ready ?? (await prepare())
      if (owned?.id !== checkpoint.id) return
      if (!db) throw new Error('Recovery storage unavailable')
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('slots', 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        tx.objectStore('slots').put(checkpoint, recoveryKey)
        tx.commit()
      })
    },
    // A late manual save in a different tab must not clear this tab's
    // checkpoint. Compare the exact copy we recovered or wrote.
    async clear(mode: Mode) {
      reserved = undefined
      if (owned?.mode !== mode) return
      const { id } = owned
      owned = undefined
      await transact(
        open,
        recoveryKey,
        AbortSignal.timeout(5000),
        { write: true },
        (row, store) => {
          if ((row as Autosave)?.id === id) store.delete(recoveryKey)
        },
      )
    },
    dispose() {
      disposed = true
      void connection?.then((db) => db?.close())
    },
  }
}
