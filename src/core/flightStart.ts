import type { Mode } from './contracts'

/** Mode is the stable archive key, including the two Exploration origins. */
export interface FlightStart {
  mode: Mode
  seed: number
}

// A normal visit resumes. A requested start reviews its own occupied
// slot. Earth Return already asked for confirmation before the reload.
export type EntryIntent = 'resume' | 'requested' | 'confirmed'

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

export function takeStartCommit() {
  try {
    if (window.history?.state?.startCommit === undefined) return
    const { startCommit, ...entry } = history.state
    history.replaceState(entry, '')
    if (entry.pendingStart && typeof startCommit === 'string') return startCommit
  } catch {
    // Without a one-use identity, run the usual occupied-slot checks.
  }
}

// A verified save, a loaded flight or a switch in Flights supersedes the
// original request. Keep unrelated navigation and tutorial state intact.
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

// A pilot leaves the account page to start a flight. Keep the galaxy choice
// distinct from the seed/body pair reserved for shared Sandbox locations.
export function launchQuery({ mode, seed }: FlightStart) {
  const query = new URLSearchParams({ mode })
  if (mode === 'unknown' && seed !== 1) query.set('galaxy', String(seed))
  return query
}

export function readLaunch(query: URLSearchParams): FlightStart {
  const modes = query.getAll('mode')
  const mode = modes.length === 1 ? modes[0] : undefined
  if (mode !== 'unknown') return { mode: mode === 'sandbox' ? mode : 'sol', seed: 1 }
  const galaxy = query.size === 2 ? query.get('galaxy') : null
  return { mode, seed: readSeed(galaxy ?? '') ?? 1 }
}
