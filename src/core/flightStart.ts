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

// Continue refers to an already verified device flight. Unlike a queued
// exit, it can be checked again on every refresh of this entry. A legacy
// or imported save with no local write ID will need another choice.
export function rememberContinuedStart(start: FlightStart, commitId: string | undefined) {
  try {
    history.replaceState(
      {
        ...history.state,
        pendingStart: launchQuery(start).toString(),
        ...(commitId && { startCommit: { continued: commitId } }),
      },
      '',
    )
  } catch {
    // History is optional. Never change the save to influence resume order.
  }
}

export function readStartCommit(): { id: string; continued: boolean } | undefined {
  try {
    const { pendingStart, startCommit } = window.history?.state ?? {}
    if (!pendingStart) return
    if (typeof startCommit === 'string') return { id: startCommit, continued: false }
    if (typeof startCommit?.continued === 'string')
      return { id: startCommit.continued, continued: true }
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
