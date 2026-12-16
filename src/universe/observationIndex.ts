import type { Voyage } from '../core/contracts'
import { createAtlasCells } from './atlasCells'
import { createExceptionalRoutes } from './exceptionalRoutes'
import { examples, observationSources, type ObservationRow } from './observationIndexSources'
import { cellKey, sideMetres } from './starSchema'

export type { ObservationRow }
export type ObservationQuery =
  | { kind: 'examples' }
  | { kind: 'cell'; cell: ObservationRow['cell'] }
  | { kind: 'exact'; id: string }
export type ObservationCursor = Readonly<{ offset: number }>
type Sources = ReturnType<typeof observationSources>
export type Observation = Awaited<ReturnType<Sources['verify']>>
const pageSize = 12
const exampleSize = 4
export const observationGuide = Object.freeze({
  axes: 'Sol-relative J2000 ecliptic, right-handed. Station states use parallel axes relative to frameId.',
  units:
    'm, m/s, s from J2000 TDB, kg, K, rad, W/m². Telescope span and aim in Schwarzschild radii.',
  cellMetres: sideMetres,
  pageSize,
  exampleSize,
  limits:
    'One signed 10 ly cell or one sample of example addresses. No survey completeness, travel or credit.',
})

// Voyage cell reads cannot be withdrawn. Across close/reopen, keep just
// one draining operation and the latest waiting callback for this Voyage.
interface Lane {
  busy: boolean
  scheduled?: boolean
  next?: () => void
  close?: () => void
}
const lanes = new WeakMap<Voyage, Lane>()
function wake(lane: Lane) {
  if (lane.busy || lane.scheduled || !lane.next) return
  lane.scheduled = true
  queueMicrotask(() => {
    lane.scheduled = false
    lane.next?.()
  })
}
const obsolete = () => new DOMException('Observation retired', 'AbortError')

export function createObservationIndex(voyage: Voyage, seed: number, lifetime: AbortSignal) {
  lifetime.throwIfAborted()
  const { authority } = voyage
  if (
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    authority.seed !== seed ||
    authority.generatorVersion !== 1 ||
    authority.homeId !== voyage.home.id ||
    voyage.stats().disposed
  )
    throw RangeError('Expected the current v1 Voyage')
  const lane: Lane = lanes.get(voyage) ?? { busy: false }
  lane.close?.()
  lanes.set(voyage, lane)
  const routes = createExceptionalRoutes(voyage, seed)
  const atlas = createAtlasCells(voyage, voyage.home.id, [])
  const sources = observationSources(voyage, atlas, routes)
  const ids = examples(routes, seed, authority.mode)
  let current: AbortController | undefined
  let rows: readonly ObservationRow[] = []
  let listedBy: AbortSignal | undefined
  let proof: Observation | undefined
  let selectedBy: AbortSignal | undefined
  let continuation:
    | { cursor: ObservationCursor; key: string; group?: Awaited<ReturnType<Sources['read']>> }
    | undefined
  let disposed = false,
    revision = 0,
    pages = 0,
    selections = 0,
    cancelled = 0
  const alive = () => !disposed && !lifetime.aborted && !voyage.stats().disposed
  function retire() {
    proof = undefined
    selectedBy = undefined
    current?.abort()
  }
  function dispose() {
    if (disposed) return
    disposed = true
    lifetime.removeEventListener('abort', dispose)
    if (lane.close === dispose) delete lane.close
    retire()
    rows = []
    listedBy = undefined
    continuation = undefined
    atlas.dispose()
    routes.dispose()
  }
  lane.close = dispose
  lifetime.addEventListener('abort', dispose, { once: true })

  function run<T>(
    work: (signal: AbortSignal) => Promise<T>,
    publish: (data: T) => void,
    caller?: AbortSignal,
  ) {
    return new Promise<T>((resolve, reject) => {
      if (!alive()) throw obsolete()
      retire()
      caller?.throwIfAborted()
      const request = (current = new AbortController())
      const signal = caller ? AbortSignal.any([caller, request.signal]) : request.signal
      revision++
      function release() {
        signal.removeEventListener('abort', cancel)
        if (current === request) current = undefined
        if (lane.next === start) delete lane.next
      }
      function cancel() {
        cancelled++
        release()
        reject(signal.reason)
      }
      async function start() {
        if (lane.busy || lane.next !== start) return
        delete lane.next
        lane.busy = true
        try {
          const data = await work(signal)
          signal.throwIfAborted()
          if (!alive() || current !== request) throw obsolete()
          publish(data)
          resolve(data)
        } catch (e) {
          reject(e)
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

  async function page(
    query: ObservationQuery,
    cursor?: ObservationCursor | null,
    signal?: AbortSignal,
  ) {
    const prior = listedBy?.aborted ? undefined : continuation
    listedBy = undefined
    rows = []
    continuation = undefined
    retire()
    const kind = query.kind
    if (kind === 'cell' && (!Array.isArray(query.cell) || query.cell.length !== 3))
      throw RangeError('Expected three cell axes')
    const cell =
      kind === 'cell'
        ? Object.freeze([query.cell[0], query.cell[1], query.cell[2]] as const)
        : undefined
    const exact = kind === 'exact' ? query.id : undefined
    const key = cell ? cellKey(...cell) : kind
    if (cursor != null && (cursor !== prior?.cursor || key !== prior.key))
      throw RangeError('Stale observation cursor')
    const offset = cursor?.offset ?? 0
    let group = cursor ? prior?.group : undefined
    return run(
      async (s) => {
        let entries: ObservationRow[] = []
        let total: number,
          inspected = 0,
          stars = 0
        if (cell) {
          group ??= await sources.read(cell, s)
          entries = group.rows.slice(offset, offset + pageSize)
          stars = group.stars
          total = group.rows.length
          inspected = entries.length
        } else {
          const keys =
            kind === 'examples'
              ? ids
              : kind === 'exact' && exact !== undefined
                ? [exact]
                : undefined
          if (!keys) throw RangeError('Invalid observation query')
          total = keys.length
          for (const id of keys.slice(offset, offset + exampleSize)) {
            s.throwIfAborted()
            const target = await sources.exact(id, s)
            if (target) entries.push(target)
            inspected++
          }
        }
        const next =
          offset + inspected < total ? Object.freeze({ offset: offset + inspected }) : null
        const coverage = Object.freeze({
          kind,
          cell,
          offset,
          inspected,
          total,
          stars: cell ? stars : null,
          survey: authority.mode === 'sandbox',
        })
        return Object.freeze({ rows: Object.freeze(entries), next, coverage })
      },
      (result) => {
        rows = result.rows
        listedBy = signal
        if (result.next) continuation = { key, cursor: result.next, ...(group ? { group } : {}) }
        pages++
      },
      signal,
    )
  }
  function select(row: ObservationRow, time: number, signal?: AbortSignal) {
    // A list can be withdrawn while its selection is waiting on a cell.
    const owner = listedBy && signal ? AbortSignal.any([listedBy, signal]) : (listedBy ?? signal)
    return run(
      async (s) => {
        if (!rows.includes(row)) throw RangeError('Expected a row from this page')
        if (!(Number.isFinite(time) && time + 1 / 60 > time && time - 1 / 60 < time))
          throw RangeError('Invalid observation epoch')
        return sources.verify(row, time, s)
      },
      (data) => {
        proof = data
        selectedBy = owner
        selections++
      },
      owner,
    )
  }
  return Object.freeze({
    page,
    select,
    dispose,
    isCurrent: (value: Observation) =>
      !!value && value === proof && alive() && !listedBy?.aborted && !selectedBy?.aborted,
    stats: () => ({
      disposed,
      revision,
      pages,
      selections,
      cancelled,
      pending: !!current,
      reading: lane.busy,
      queued: !!lane.next,
      rows: rows.length,
      buffered: continuation?.group?.rows.length ?? 0,
    }),
  })
}
