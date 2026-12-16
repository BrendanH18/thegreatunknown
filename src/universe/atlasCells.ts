import type { AtlasInspection, Star, Vec3, Voyage } from '../core/contracts'
import { address, cellKey, sideMetres } from './starSchema'

type Cell = readonly [number, number, number]
type Query = (
  | { kind: 'cell'; centre: Cell }
  | { kind: 'observer'; position: Readonly<Vec3> }
  | { kind: 'catalogue' | 'visits' | 'regions' }
) & { page?: number }

// Inverse of density.ts at Z=0, floored in ecliptic cells. At R=8200 pc
// the four thin-disc crests are at 22.5° + n × 90° from centre → Sol.
export const regions: readonly [string, Cell][] = [
  ['Bulge', [-147, -2658, -259]],
  ['Arm 1', [494, -316, 862]],
  ['Arm 2', [1017, -3950, 1773]],
  ['Arm 3', [-789, -5000, -1379]],
  ['Arm 4', [-1312, -1367, -2290]],
  ['Outer disc', [1056, -6911, 1839]],
]

function around([x, y, z]: Cell, radius: number) {
  cellKey(x, y, z)
  const cells: Cell[] = []
  for (let a = Math.max(-32768, x - radius); a <= Math.min(32767, x + radius); a++)
    for (let b = Math.max(-32768, y - radius); b <= Math.min(32767, y + radius); b++)
      for (let c = Math.max(-32768, z - radius); c <= Math.min(32767, z + radius); c++)
        cells.push([a, b, c])
  const d = ([a, b, c]: Cell) => (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2
  return cells.sort((a, b) => d(a) - d(b))
}

function anchor(query: Query): Cell | undefined {
  if (query.kind === 'cell') {
    const [x, y, z] = query.centre
    return [x, y, z]
  }
  if (query.kind === 'observer') {
    const { x, y, z } = query.position
    return [Math.floor(x / sideMetres), Math.floor(y / sideMetres), Math.floor(z / sideMetres)]
  }
}

// A committed journal also contains body visits. Retain only possible
// system IDs as bookmarks. Even well-formed IDs still require resolution.
function candidate(id: string) {
  if (typeof id !== 'string' || id.length > 30) return false
  if (id === 'sun' || /^hyg\/[1-9]\d{0,5}$/.test(id)) return true
  if (!id.startsWith('gen/1/')) return false
  try {
    address(id)
    return true
  } catch {
    return false
  }
}

// Voyage.cell has no caller signal. Keep one physical read in flight
// across rapid changes and even chart reopens. Replace the sole waiting
// callback instead of appending promises to a stalled shared load.
interface Lane {
  busy: boolean
  scheduled?: boolean
  next?: () => void
  owner?: AbortController
}
const lanes = new WeakMap<Voyage, Lane>()

function wake(lane: Lane) {
  if (lane.busy || lane.scheduled) return
  lane.scheduled = true
  queueMicrotask(() => {
    lane.scheduled = false
    lane.next?.()
  })
}

/** Private. One chart per Voyage. Recreate on system or journal change. */
export function createAtlasCells(voyage: Voyage, currentId: string, visited: readonly string[]) {
  if (visited.length > 65536) throw new RangeError('Too many visits')
  // Every voyage starts in its own home system. Older journals can name
  // only the starting planet, even after the first jump away from home.
  const systems = new Set([voyage.home.id, ...visited.filter(candidate)])
  let bookmarks = Object.freeze([...systems])
  const lane: Lane = lanes.get(voyage) ?? { busy: false }
  lanes.set(voyage, lane)
  let own: AbortController | undefined
  let disposed = false
  let revision = 0

  function run<T>(work: (signal: AbortSignal) => Promise<T>, caller?: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      if (disposed) throw new DOMException('Chart closed', 'AbortError')
      caller?.throwIfAborted()
      lane.owner?.abort()
      const request = new AbortController()
      lane.owner = own = request
      revision++
      const signal = caller ? AbortSignal.any([caller, request.signal]) : request.signal
      function release() {
        signal.removeEventListener('abort', cancel)
        if (lane.owner === request) delete lane.owner
        if (lane.next === start) delete lane.next
        if (own === request) own = undefined
      }
      function cancel() {
        release()
        reject(signal.reason)
      }
      async function start() {
        delete lane.next
        lane.busy = true
        try {
          const result = await work(signal)
          signal.throwIfAborted()
          resolve(result)
        } catch (error) {
          reject(error)
        } finally {
          release()
          lane.busy = false
          wake(lane)
        }
      }
      signal.addEventListener('abort', cancel, { once: true })
      lane.next = start
      wake(lane)
    })
  }

  function page(query: Query, caller?: AbortSignal) {
    const centre = anchor(query)
    const { kind, page = 0 } = query
    return run(async (signal) => {
      const stars: Star[] = []
      const coverage: { region: string; key: string; count: number }[] = []
      let pages = 1
      function slice<T>(rows: readonly T[], size: number) {
        pages = Math.max(1, Math.ceil(rows.length / size))
        if (!Number.isInteger(page) || page < 0 || page >= pages)
          throw new RangeError('Invalid atlas page')
        return rows.slice(page * size, (page + 1) * size)
      }
      async function append(cell: Cell, region: string) {
        signal.throwIfAborted()
        const group = await voyage.cell(...cell)
        signal.throwIfAborted()
        stars.push(...group)
        coverage.push(Object.freeze({ region, key: cellKey(...cell), count: group.length }))
        return group.length
      }
      const current = await voyage.resolve(currentId)
      signal.throwIfAborted()
      if (!current?.available) throw new RangeError('Invalid current system')
      if (centre) {
        for (const cell of slice(around(centre, 1), 3)) await append(cell, 'Local')
      } else if (kind === 'regions' && page === 0) {
        for (const [name, target] of regions)
          for (const cell of around(target, 2).slice(0, 64)) if (await append(cell, name)) break
      } else if (kind === 'catalogue') {
        const all = await voyage.catalogue()
        signal.throwIfAborted()
        stars.push(...slice(all, 256))
      } else if (kind === 'visits') {
        for (const id of slice(bookmarks, 16)) {
          signal.throwIfAborted()
          const destination = await voyage.resolve(id)
          signal.throwIfAborted()
          if (destination?.available) stars.push(destination.star)
        }
      } else throw new RangeError('Invalid atlas query')
      signal.throwIfAborted()
      return Object.freeze({
        revision,
        kind,
        page,
        pages,
        sample: true,
        home: voyage.home,
        current: current.star,
        bookmarks,
        stars: Object.freeze(stars),
        coverage: Object.freeze(coverage),
      })
    }, caller)
  }

  return {
    page,
    visits: () => bookmarks,
    // Keep a multi-cell survey in this same lane for its entire lifetime.
    survey: (read: (signal: AbortSignal) => Promise<readonly Star[]>, caller: AbortSignal) =>
      run(read, caller),
    inspect(id: string, caller: AbortSignal): Promise<AtlasInspection> {
      return run(async (signal) => {
        // resolve may be sharing a physical load with a later reader.
        // Drain it on cancellation, but never form a stale system.
        const destination = await voyage.resolve(id)
        signal.throwIfAborted()
        if (destination?.star.id !== id) throw new RangeError('Unknown atlas address')
        if (!destination.available) return { destination }
        const system = voyage.system(destination.star)
        if (system.star.id !== id) throw new RangeError('Inconsistent atlas address')
        return { destination, system }
      }, caller)
    },
    select: (id: string, caller?: AbortSignal) => run(() => voyage.resolve(id), caller),
    stats: () => ({
      revision,
      disposed,
      bookmarks: bookmarks.length,
      pending: !!own,
      reading: lane.busy,
      queued: !!lane.next,
    }),
    dispose() {
      disposed = true
      own?.abort()
      bookmarks = Object.freeze([])
    },
  }
}
