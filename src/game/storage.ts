import type { Save, SaveStore } from '../core/contracts'
import { validateSave } from './validation'

// Only walk the bounded-depth v1 record after validation. The root must
// clone the returned snapshot before applying it to a live flight.
function freeze(value: unknown) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) freeze(child)
  }
}

export function createSaveStore(): SaveStore {
  let disposed = false
  let writes = 0
  let reads = 0

  // One connection per operation. Even a blocked or failed open can be
  // retried on the same store. Only transaction completion promises durability.
  function access(snapshot?: Save) {
    return new Promise<Save | null>((resolve, reject) => {
      if (disposed) throw new Error('Save store closed')
      const open = indexedDB.open('thegreatunknown', 1)
      let blocked = false
      open.onblocked = () => {
        blocked = true
        reject(new Error('Close other game tabs and retry'))
      }
      open.onerror = () => reject(open.error)
      open.onupgradeneeded = () => {
        if (blocked || disposed) open.transaction?.abort()
        else open.result.createObjectStore('flight')
      }
      open.onsuccess = () => {
        const db = open.result
        try {
          if (blocked || disposed) throw new Error('Save store closed')
          const tx = db.transaction('flight', snapshot ? 'readwrite' : 'readonly')
          const store = tx.objectStore('flight')
          const cursor = snapshot ? null : store.openCursor('current')
          if (snapshot) store.put(snapshot, 'current')
          tx.onabort = () => reject(tx.error ?? new Error('Storage aborted'))
          tx.oncomplete = () => {
            if (cursor?.result?.value === null) reject(new Error('Invalid saved flight'))
            else if (cursor?.result) resolve(cursor.result.value)
            else resolve(null)
          }
        } catch (error) {
          reject(error)
        } finally {
          db.close()
        }
      }
    })
  }

  return {
    async save(snapshot) {
      const copy = structuredClone(snapshot)
      validateSave(copy)
      await access(copy)
      writes++
    },
    async load() {
      const copy = await access()
      if (copy !== null) {
        validateSave(copy)
        freeze(copy)
      }
      reads++
      return copy
    },
    stats: () => ({ reads, writes }),
    dispose() {
      disposed = true
    },
  }
}
