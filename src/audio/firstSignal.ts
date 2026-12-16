import type { Session } from '../core/contracts'

// Private scheduling policy for the existing ambience owner. At its first
// actual phrase the bass voice has never sounded, so there is no previous
// envelope to release. Later phrases still need the full retuning guard.
// Called after the gate, foreground check and mixer mute checks, never from
// a gesture. No session, clock, permission or extra voice is retained.
export function firstSignal(
  phrases: number,
  view: Session['view'],
  reduced: boolean,
  paused: boolean,
  volume: number,
) {
  return (
    phrases === 0 &&
    view === 'cockpit' &&
    !reduced &&
    !paused &&
    Number.isFinite(volume) &&
    volume > 0
  )
}

export function noteStart(now: number, delay: number, opening = false) {
  return opening && delay === 0 ? now : now + 0.1 + delay
}
