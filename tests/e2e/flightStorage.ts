import type { Page } from '@playwright/test'
import type { Mode } from '../../src/core/contracts'
import type { Autosave } from '../../src/game/autosave'

// Inspect the actual browser database independently of the flight UI. Keep
// the raw save and account namespace in the page.
export function flightStorage(page: Page, mode: Mode, signedIn = false) {
  return page.evaluate(
    async ({ mode, signedIn }) => {
      const guest = 'thegreatunknown-archive'
      const dbs = await indexedDB.databases()
      const name = dbs.find((db) =>
        signedIn ? db.name?.startsWith(guest + '/') : db.name === guest,
      )?.name
      if (!name) return null
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name)
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      try {
        const tx = db.transaction('slots')
        const get = <T>(key: IDBValidKey) =>
          new Promise<T | undefined>((resolve, reject) => {
            const request = tx.objectStore('slots').get(key)
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
          })
        const [row, revision, stamp, pending, copy] = await Promise.all([
          get<{ digest: string }>(mode),
          get<number>(['revision', mode]),
          get<{ digest: string; savedAt: number }>(['saved-at', mode]),
          get<{ digest: string }>(['pending', mode]),
          get<Autosave>(['autosave', 1]),
        ])
        const record = copy?.record
        const snapshot = record?.voyage.snapshot
        return {
          manual: { digest: row?.digest, revision, stamp, pending: pending?.digest },
          auto:
            copy && record && snapshot
              ? {
                  id: copy.id,
                  savedAt: copy.savedAt,
                  system: snapshot.system.id,
                  mode: snapshot.journal.mode,
                  surveys: snapshot.journal.discoveries.length,
                  frame: snapshot.ship.frameId,
                  landed: snapshot.ship.landed,
                  berth: 'shipLog' in record && record.shipLog.berth?.bodyId,
                  target: snapshot.targetId,
                  fuel: snapshot.ship.fuel,
                }
              : null,
        }
      } finally {
        db.close()
      }
    },
    { mode, signedIn },
  )
}
