import type { Page } from '@playwright/test'
import type { FlightRecord, Mode } from '../../src/core/contracts'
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
        const [row, revision, stamp, pending, copy, backup] = await Promise.all([
          get<{ digest: string; bytes: Uint8Array }>(mode),
          get<number>(['revision', mode]),
          get<{ digest: string; savedAt: number }>(['saved-at', mode]),
          get<{ digest: string }>(['pending', mode]),
          get<Autosave>(['autosave', 1]),
          get<{ digest: string }>(['before-transfer', mode]),
        ])
        function summary(record: FlightRecord) {
          const snapshot = record.voyage.snapshot
          return {
            version: record.version,
            system: snapshot.system.id,
            mode: snapshot.journal.mode,
            surveys: snapshot.journal.discoveries.length,
            samples: snapshot.journal.sampled.length,
            frame: snapshot.ship.frameId,
            landed: snapshot.ship.landed,
            berth: 'shipLog' in record && record.shipLog.berth?.bodyId,
            target: snapshot.targetId,
            fuel: snapshot.ship.fuel,
          }
        }
        const flight =
          row && (JSON.parse(new TextDecoder().decode(row.bytes)).record as FlightRecord)
        return {
          backup: backup?.digest,
          slot: {
            digest: row?.digest,
            revision,
            stamp,
            pending: pending?.digest,
            ...(flight && summary(flight)),
          },
          auto: copy ? { id: copy.id, savedAt: copy.savedAt, ...summary(copy.record) } : null,
        }
      } finally {
        db.close()
      }
    },
    { mode, signedIn },
  )
}
