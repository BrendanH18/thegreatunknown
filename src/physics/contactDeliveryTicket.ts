import { createContactWorker } from '../core/contactWorker'
import type { Ship } from '../core/contracts'
import { patchBytes } from '../planet/ground/contact'
import { requestSite, verify } from './contactDeliveryMesh'
import { startWarmup } from './contactWarmRuntime'
import { surfaceAdmission, type Owner, type Expected } from './surfaceSessionAdmission'
import { surfaceOrbit } from './surfaceSessionOrbit'

type Status = 'ready' | 'cancelled' | 'failed'
type Stage = {
  admission: ReturnType<typeof surfaceAdmission>
  flight: ReturnType<typeof surfaceOrbit>
  signal: AbortSignal
}
export interface ContactTicket {
  done: Promise<Status>
  cancel(): void
  stats(): ReturnType<ReturnType<typeof createContactWorker>['stats']> & {
    state: Status | 'building' | 'taken'
    reason: string
    stagedBytes: number
    warmup?: ReturnType<ReturnType<typeof startWarmup>['stats']>
  }
}

interface Job {
  ticket: ContactTicket
  owner: Owner
  generation: number
  published: Ship
  signal: AbortSignal
  current(owner: Owner, expected: Expected): void
  take(owner: Owner, expected: Expected): Stage
  opening: boolean
}

// One pending or staged approach. A different owner cannot supersede it.
let active: Job | undefined
const generations = new WeakMap<Owner, number>()

/** Lead time starts at the measured C1806 endpoint. The caller can keep
 * drawing this owner, but cannot step it or acquire another session. */
export function prepareContact(
  owner: Owner,
  expected: Expected,
  signal: AbortSignal,
): ContactTicket {
  return prepareDelivery(owner, expected, signal, false)
}

export function prepareDelivery(
  owner: Owner,
  expected: Expected,
  signal: AbortSignal,
  warm: boolean,
): ContactTicket {
  if (!(signal instanceof AbortSignal)) throw Error('Missing contact cancellation')
  signal.throwIfAborted()
  if (active && active.owner !== owner) throw Error('Contact capacity reserved')
  if (active && owner.generation !== active.generation) active.ticket.cancel()
  const admission = surfaceAdmission(owner, expected)
  const { generation, epoch, ship, site, engineLevel } = admission
  const published = owner.ship
  if (generation <= (generations.get(owner) ?? 0)) throw Error('Stale contact lease')
  active?.ticket.cancel()
  generations.set(owner, generation)
  const worker = createContactWorker()
  const request = worker.request(requestSite(generation))
  const warmup = warm ? startWarmup() : undefined
  let state: Status | 'building' | 'taken' = 'building',
    reason = ''
  let flight: Stage['flight'] | undefined
  function detach() {
    signal.removeEventListener('abort', cancel)
    if (active === job) active = undefined
    worker.dispose()
  }
  function cancel() {
    if (state !== 'building' && state !== 'ready') return
    state = 'cancelled'
    warmup?.cancel()
    request.cancel()
    flight?.dispose()
    flight = undefined
    detach()
  }
  function current(live: Owner, other: Expected) {
    signal.throwIfAborted()
    if (
      active !== job ||
      !admission.unchanged(owner, expected) ||
      !admission.unchanged(live, other)
    )
      throw Error('Stale contact preparation')
  }
  async function stage(): Promise<Status> {
    try {
      const result = await request.done
      current(owner, expected)
      if (result !== 'ready') throw Error('Contact worker ' + result)
      const key = requestSite(generation)
      const patch = request.take(key)
      if (!patch) throw Error('Missing worker mesh')
      worker.dispose()
      const checked = await verify(patch)
      current(owner, expected)
      // Keep complete C1204 exclusion, rotating site and coverage checks.
      // Only the session can start the first sweep or solve a contact tick.
      flight = surfaceOrbit(ship, epoch, site, engineLevel, checked)
      if (warmup) {
        await warmup.prepare(flight, ship, () => current(owner, expected))
        current(owner, expected)
      }
      state = 'ready'
      return state
    } catch (error) {
      if (state === 'cancelled') return state
      flight?.dispose()
      flight = undefined
      reason = error instanceof Error ? error.message : 'Contact preparation failed'
      state = 'failed'
      detach()
      return state
    }
  }
  function take(live: Owner, other: Expected) {
    try {
      current(live, other)
      if (!flight || state !== 'ready') throw Error('Contact not ready')
      const value = { admission, flight, signal }
      state = 'taken'
      flight = undefined
      detach()
      return value
    } catch (error) {
      cancel()
      throw error
    }
  }
  function stats() {
    return {
      ...worker.stats(),
      state,
      reason,
      stagedBytes: flight ? 2 * patchBytes - flight.patch.excluded.byteLength : 0,
      ...(warmup && { warmup: warmup.stats() }),
    }
  }
  const ticket = Object.freeze({ done: stage(), cancel, stats })
  const job: Job = { ticket, owner, generation, published, signal, current, take, opening: false }
  active = job
  signal.addEventListener('abort', cancel, { once: true })
  return ticket
}

export function takeDelivery(owner: Owner, expected: Expected, ticket?: ContactTicket) {
  const job = active
  if (ticket === undefined) {
    if (job?.owner === owner || job?.published === owner.ship) throw Error('Pending contact owner')
    return
  }
  if (!job || job.owner !== owner || job.ticket !== ticket) throw Error('Unknown contact ticket')
  return job.take(owner, expected)
}

export async function readyContact(owner: Owner, expected: Expected, signal: AbortSignal) {
  signal.throwIfAborted()
  const ticket = active?.owner === owner ? active.ticket : prepareContact(owner, expected, signal)
  const job = active!
  if (job.signal !== signal || job.opening) throw Error('Different or pending contact request')
  try {
    job.current(owner, expected)
  } catch (error) {
    ticket.cancel()
    throw error
  }
  job.opening = true
  if ((await ticket.done) !== 'ready')
    throw Error(ticket.stats().reason || 'Cancelled contact preparation')
  return ticket
}
