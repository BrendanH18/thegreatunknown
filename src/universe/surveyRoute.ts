import type { Body, Voyage } from '../core/contracts'
import { createAtlasCells } from './atlasCells'
import { createObservationIndex } from './observationIndex'
import { sideMetres } from './starSchema'

interface Address {
  readonly id: string
  readonly bodyId: string
  readonly ocean: boolean
}

const ran = { id: 'hyg/16496', bodyId: 'hyg/16496/disk/p0', ocean: false }

// These are search keys, never generated objects or navigation authority.
// A seed can reuse an address with a completely different planetary system.
function stops(v: Voyage, seed: number): readonly Address[] {
  const { mode, homeId } = v.authority
  if (mode === 'sandbox' && seed === 0 && homeId === 'sun')
    return [
      { id: homeId, bodyId: 'earth', ocean: false },
      { id: 'gen/1/42,-1,-2/0', bodyId: 'gen/1/42,-1,-2/0/disk/p1', ocean: true },
      ran,
    ]
  if (mode === 'unknown' && seed === 42 && homeId === 'gen/1/10,-1,1/0')
    return [
      { id: homeId, bodyId: homeId + '/start/p0', ocean: false },
      { id: 'gen/1/14,0,2/0', bodyId: 'gen/1/14,0,2/0/disk/p1', ocean: true },
      ran,
    ]
  throw RangeError('No surveyed loop for this start')
}

export type SurveyStop = Readonly<{
  mode: Voyage['authority']['mode']
  seed: number
  generatorVersion: 1
  id: string
  name: string
  cell: readonly [number, number, number]
  bodyId: string
  bodyName: string
  kind: Body['kind']
  finding: string | null
}>

/** Dedicated planning session. Own the observation panel slot and borrow
 * the Voyage. Always use the flight's own chart, quote and insertion to fly. */
export function createSurveyRoute(v: Voyage, seed: number, lifetime: AbortSignal) {
  lifetime.throwIfAborted()
  const { authority: a } = v
  if (a.seed !== seed || a.generatorVersion !== 1 || a.homeId !== v.home.id || v.stats().disposed)
    throw RangeError('Expected the current v1 Voyage')
  const keys = stops(v, seed)
  const atlas = createAtlasCells(v, v.home.id, [])
  const index = a.mode === 'sandbox' ? createObservationIndex(v, seed, lifetime) : undefined
  let current: AbortController | undefined
  let rows: readonly SurveyStop[] = []
  let owner: AbortSignal | undefined
  let disposed = false,
    requests = 0,
    checks = 0

  function dispose() {
    if (disposed) return
    disposed = true
    lifetime.removeEventListener('abort', dispose)
    current?.abort()
    rows = []
    index?.dispose()
    atlas.dispose()
  }
  lifetime.addEventListener('abort', dispose, { once: true })
  function alive() {
    return !index?.stats().disposed && !disposed && !lifetime.aborted && !v.stats().disposed
  }
  function isCurrent(row: SurveyStop) {
    return alive() && !owner?.aborted && rows.includes(row)
  }
  async function run<T>(work: (signal: AbortSignal) => Promise<T>, caller?: AbortSignal) {
    current?.abort()
    const request = (current = new AbortController())
    const signal = caller ? AbortSignal.any([request.signal, caller]) : request.signal
    try {
      requests++
      signal.throwIfAborted()
      if (!alive()) throw new DOMException('Route closed', 'AbortError')
      const result = await work(signal)
      signal.throwIfAborted()
      if (!alive() || request !== current) throw new DOMException('Route retired', 'AbortError')
      return result
    } finally {
      if (current === request) current = undefined
    }
  }

  async function inspect({ id, bodyId, ocean }: Address, signal: AbortSignal): Promise<SurveyStop> {
    const d = await atlas.select(id, signal)
    if (!d?.available || d.star.id !== id) throw RangeError('Unavailable survey system')
    const star = await a.star(id, signal)
    if (star?.id !== id || star.name !== d.star.name) throw RangeError('Unverified survey star')
    const { x, y, z } = star.position
    const cell = Object.freeze([
      Math.floor(x / sideMetres),
      Math.floor(y / sideMetres),
      Math.floor(z / sideMetres),
    ] as const)
    const page = await atlas.page({ kind: 'cell', centre: cell }, signal)
    if (!page.stars.some((s) => s.id === id && s.name === d.star.name))
      throw RangeError('Missing atlas entry')
    const [identity] = await a.bodies([bodyId], signal)
    const body = await v.body(bodyId, signal)
    if (
      identity?.id !== bodyId ||
      identity.systemId !== id ||
      body?.id !== bodyId ||
      body.parentId !== id ||
      (ocean && body.kind !== 'ocean')
    )
      throw RangeError('Missing survey body')
    let finding: string | null = null
    // Only annotate a body already resolved by ordinary flight authorities.
    if (ocean && index) {
      const {
        rows: [row],
      } = await index.page({ kind: 'exact', id: bodyId }, undefined, signal)
      if (row?.kind !== 'ocean' || row.sourceId !== bodyId)
        throw RangeError('Missing ocean evidence')
      const proof = await index.select(row, 0, signal)
      if (
        !index.isCurrent(proof) ||
        proof.status !== 'generated' ||
        proof.finding.starId !== id ||
        proof.finding.bodyId !== bodyId ||
        proof.finding.kind !== 'ocean' ||
        proof.finding.origin !== 'generated'
      )
        throw RangeError('Unverified ocean')
      finding = row.label
    }
    signal.throwIfAborted()
    checks++
    return Object.freeze({
      mode: a.mode,
      seed,
      generatorVersion: 1,
      id,
      name: id === 'sun' ? 'Sol' : star.name,
      cell,
      bodyId,
      bodyName: body.name,
      kind: body.kind,
      finding,
    })
  }

  function plan(caller?: AbortSignal) {
    rows = []
    owner = caller
    return run(async (signal) => {
      const home = await inspect(keys[0]!, signal)
      const target = await inspect(keys[1]!, signal)
      const catalogue = await inspect(keys[2]!, signal)
      signal.throwIfAborted()
      rows = Object.freeze([home, target, catalogue, target, home])
      return rows
    }, caller)
  }
  async function recheck(row: SurveyStop, caller?: AbortSignal) {
    if (!isCurrent(row)) throw RangeError('Stale survey stop')
    const key = keys.find((k) => k.id === row.id)!
    const signal = owner && caller ? AbortSignal.any([owner, caller]) : (owner ?? caller)
    return run(async (s) => {
      const fresh = await inspect(key, s)
      if (
        !isCurrent(row) ||
        fresh.name !== row.name ||
        fresh.bodyName !== row.bodyName ||
        fresh.kind !== row.kind ||
        fresh.finding !== row.finding ||
        fresh.cell.some((x, i) => x !== row.cell[i])
      )
        throw RangeError('Changed survey evidence')
      return row
    }, signal)
  }
  return {
    plan,
    recheck,
    isCurrent,
    dispose,
    stats: () => ({ requests, checks, pending: !!current, disposed }),
  }
}
