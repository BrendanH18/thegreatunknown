import type { Mode } from './contracts'
import { spotKeys } from './spot'

/** Mode is the stable archive key, including the two Exploration origins. */
export interface FlightStart {
  mode: Mode
  seed: number
}

// A normal visit resumes. A requested start reviews its own occupied
// slot. Earth Return already asked for confirmation before the reload.
export type EntryIntent = 'resume' | 'requested' | 'confirmed'

// A preview belongs to the history entry. A jump, service or flight
// switch can replace its scene before the first autosave.
export function flightUrlAfterSpot() {
  if (globalThis.location?.pathname !== '/play' || !location.search) return
  const query = new URLSearchParams(location.search)
  if (!spotKeys.some((key) => query.has(key))) return
  for (const key of spotKeys) query.delete(key)
  return '/play' + (query.size ? '?' + query : '') + location.hash
}

export function leaveSpot() {
  try {
    const url = flightUrlAfterSpot()
    if (url) history.replaceState(history.state, '', url)
  } catch {
    // History can be unavailable during navigation. Still queue the save.
  }
}

// A queued exit checkpoint can still lose the race for the interruption
// slot. Keep the request and let this entry's next launch check the write.
export function rememberStartCommit(commitId: string) {
  try {
    if (window.history?.state?.pendingStart)
      history.replaceState({ ...history.state, startCommit: commitId }, '')
  } catch {
    // A closing document can lose history access. Keep the request.
  }
}

// Only a verified device flight can be continued across repeated refreshes.
// A new start or a load without local proof must forget the previous ID,
// even when the pilot chose the same mode and seed.
export function rememberContinuedStart(
  start: FlightStart,
  commitId: string | undefined,
  checkpoint = false,
) {
  try {
    const entry = { ...history.state, pendingStart: pendingQuery(start).toString() }
    if (commitId)
      entry.startCommit = { continued: commitId, ...(checkpoint && { checkpoint: true }) }
    else delete entry.startCommit
    history.replaceState(entry, '', flightUrlAfterSpot())
  } catch {
    // History is optional. Never change the save to influence resume order.
  }
}

export function readStartCommit():
  { id: string; continued: boolean; checkpoint?: boolean } | undefined {
  try {
    const { pendingStart, startCommit } = window.history?.state ?? {}
    if (!pendingStart) return
    if (typeof startCommit === 'string') return { id: startCommit, continued: false }
    if (typeof startCommit?.continued === 'string')
      return {
        id: startCommit.continued,
        continued: true,
        checkpoint: startCommit.checkpoint === true,
      }
  } catch {
    // Without a local identity, run the usual occupied-slot checks.
  }
}

export function clearStartCommit() {
  try {
    if (window.history?.state?.startCommit === undefined) return
    const entry = { ...history.state }
    delete entry.startCommit
    history.replaceState(entry, '')
  } catch {
    // History can become unavailable during navigation.
  }
}

// Retire this choice without touching unrelated navigation or tutorial
// state. A new choice in Flights has its own request and write identity.
export function clearPendingStart() {
  try {
    if (!window.history?.state?.pendingStart && !window.history?.state?.startCommit) return
    const entry = { ...history.state }
    delete entry.pendingStart
    delete entry.startCommit
    history.replaceState(entry, '')
  } catch {
    // A closing document can lose history access during the first commit.
    // The write still succeeded. A retained request will ask again.
  }
}

export function readSeed(value: string) {
  if (/^[0-9]{1,10}$/.test(value) && Number(value) <= 0xffffffff) return Number(value)
}

export function rerollSeed() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0])
}

// Flights lets the pilot set the galaxy seed in every mode. Keep that
// choice private to this entry when the public link cannot represent it.
export function pendingQuery({ mode, seed }: FlightStart) {
  const query = new URLSearchParams({ mode })
  if (seed !== 1) query.set('galaxy', String(seed))
  return query
}

export function readPendingLaunch(query: URLSearchParams): FlightStart {
  const modes = query.getAll('mode')
  const mode = modes.length === 1 ? modes[0] : undefined
  if (mode !== 'unknown' && mode !== 'sol' && mode !== 'sandbox') return { mode: 'sol', seed: 1 }
  const galaxy = query.size === 2 ? query.get('galaxy') : null
  return { mode, seed: readSeed(galaxy ?? '') ?? 1 }
}

// Public launch and account links accept a galaxy only for a distant start.
// The seed/body pair remains reserved for shared Sandbox locations.
export function launchQuery({ mode, seed }: FlightStart) {
  return pendingQuery({ mode, seed: mode === 'unknown' ? seed : 1 })
}

export function readLaunch(query: URLSearchParams): FlightStart {
  const start = readPendingLaunch(query)
  return start.mode === 'unknown' ? start : { mode: start.mode, seed: 1 }
}
