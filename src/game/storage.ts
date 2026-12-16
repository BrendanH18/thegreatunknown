import type { Save, SaveStore } from '../core/contracts'
import { saveSteps, validateSave, yieldTask } from './validation'

// Only walk the bounded-depth v1 record after validation. The root must
// clone the returned snapshot before applying it to a live flight.
function* freeze(value: unknown): Generator<void> {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        if (i && i % 1024 === 0) yield
        yield* freeze(value[i])
      }
    } else {
      for (const child of Object.values(value)) yield* freeze(child)
    }
  }
}

// Only snapshots validated and frozen here may skip import validation.
// Object.isFrozen alone would also trust a shallow-frozen external record.
const prepared = new WeakSet<Save>()
export function importSnapshot(input: Save, signal: AbortSignal) {
  if (prepared.has(input)) return input
  validateSave(input)
  return prepareSnapshot(structuredClone(input), signal)
}

// A read owns the detached IndexedDB value. Yield between chunks after
// commit, keeping the queue serialized until the snapshot is immutable.
export async function prepareSnapshot(copy: Save, signal: AbortSignal) {
  signal.throwIfAborted()
  for (const steps of [saveSteps(copy), freeze(copy)]) {
    while (!steps.next().done) {
      await yieldTask()
      signal.throwIfAborted()
    }
  }
  prepared.add(copy)
  return copy
}

function transact(tx: IDBTransaction, snapshot?: Save) {
  return new Promise<Save | null>((resolve, reject) => {
    let previous: Save | null = null
    let failure: unknown
    // A cancelled request can error without a subsequent transaction abort
    // event in WebKit. Never let that strand the rest of the queue.
    tx.onerror = (event) => reject(failure ?? (event.target as IDBRequest).error)
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Storage aborted'))
    tx.oncomplete = () => resolve(previous)
    // An absent cursor is the only empty slot. Read and validate even on
    // replacement so a concurrent or newer client cannot lose an unreadable
    // flight between a separate preflight read and the write.
    const store = tx.objectStore('flight')
    const cursor = store.openCursor('current')
    cursor.onsuccess = () => {
      try {
        if (cursor.result) {
          const saved: Save = cursor.result.value
          // A stored null/undefined must never look like an absent cursor.
          if (snapshot || saved == null) validateSave(saved)
          previous = saved
        }
        if (snapshot) store.put(snapshot, 'current')
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
  })
}

export function createSaveStore(): SaveStore {
  let disposed = false
  let writes = 0
  let reads = 0
  let tail = Promise.resolve()
  let cancel: (() => void) | undefined

  function access(snapshot?: Save) {
    return new Promise<Save | null>((resolve, reject) => {
      if (disposed) throw new Error('Save store closed')
      const open = indexedDB.open('thegreatunknown', 1)
      let blocked = false
      cancel = () => reject(new Error('Save store closed'))
      open.onblocked = () => {
        blocked = true
        reject(new Error('Close other game tabs and retry'))
      }
      open.onerror = () => reject(open.error)
      open.onupgradeneeded = () => {
        if (blocked || disposed) return open.transaction?.abort()
        try {
          open.result.createObjectStore('flight')
        } catch (error) {
          open.transaction?.abort()
          reject(error)
        }
      }
      open.onsuccess = () => {
        const db = open.result
        try {
          if (blocked || disposed) return
          const tx = db.transaction('flight', snapshot ? 'readwrite' : 'readonly')
          cancel = () => {
            try {
              tx.abort()
            } catch {
              // Already committing or finished. Only the terminal event
              // can say whether this write was durable.
            }
          }
          resolve(transact(tx, snapshot))
        } catch (error) {
          reject(error)
        } finally {
          db.close()
        }
      }
    })
  }

  // Serialize through commit, even after a failed open or transaction.
  function enqueue(snapshot?: Save) {
    const result = tail.then(async () => {
      const saved = await access(snapshot)
      if (snapshot || saved === null) return null
      const controller = new AbortController()
      cancel = () => controller.abort(new Error('Save store closed'))
      if (disposed) cancel()
      return prepareSnapshot(saved, controller.signal)
    })
    const clear = () => {
      cancel = undefined
    }
    tail = result.then(clear, clear)
    return result
  }

  return {
    async save(snapshot) {
      if (disposed) throw new Error('Save store closed')
      // Capture borrowed flight state before the first await, even if busy.
      const copy = structuredClone(snapshot)
      validateSave(copy)
      await enqueue(copy)
      writes++
    },
    async load() {
      const copy = await enqueue()
      reads++
      return copy
    },
    stats: () => ({ reads, writes }),
    dispose() {
      disposed = true
      cancel?.()
    },
  }
}
