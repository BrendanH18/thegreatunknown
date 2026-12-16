import type { CockpitAudio } from '../core/contracts'

export type Phase =
  'fresh' | 'silent' | 'starting' | 'enabled' | 'retry' | 'interrupted' | 'muted' | 'disposed'

// C609 catches device failures internally. Its promise settles the attempt,
// stats report whether it succeeded. Neither is evidence of audible output.
export function createGate(
  create: () => CockpitAudio,
  foreground: () => boolean,
  changed: (phase: Phase, paused: boolean) => void,
) {
  let phase: Phase = 'fresh'
  let audio: CockpitAudio | undefined
  let paused = false
  let checkIn = 0
  let attempts = 0

  function show(next: Phase) {
    phase = next
    changed(phase, paused)
  }

  function stop(next: Phase) {
    if (phase === 'disposed') return
    const previous = audio
    audio = undefined
    previous?.dispose()
    show(next)
  }

  function background() {
    if (audio) stop('interrupted')
  }

  function check() {
    if (!foreground()) return background()
    const state = audio?.stats().state
    if (state === 'running') {
      if (phase === 'starting') show('enabled')
    } else if (state === 'suspended' || state === 'interrupted') {
      // Keep the suspended device for the next explicit resume. Suppress
      // updates even if the platform later restarts the clock on its own.
      show('interrupted')
    } else stop('retry')
  }

  async function enable() {
    if (
      phase === 'disposed' ||
      phase === 'starting' ||
      phase === 'enabled' ||
      phase === 'muted' ||
      !foreground()
    )
      return
    const id = ++attempts
    show('starting')
    try {
      audio ??= create()
      await audio.unlock()
      if (id === attempts && phaseIsStarting()) check()
    } catch {
      if (id === attempts && phaseIsStarting()) stop('retry')
    }
  }

  // A cancelled attempt may finish after a replacement or after disposal.
  function phaseIsStarting() {
    return phase === 'starting'
  }

  const output: CockpitAudio = {
    // A legacy root calling unlock on flight input cannot grant consent.
    async unlock() {},
    update(session, seconds) {
      if (phase === 'disposed') return
      const oldPause = paused
      paused = session.flight.paused
      if (session.settings.volume <= 0) {
        if (phase !== 'muted') stop('muted')
        return
      }
      if (phase === 'muted') show('silent')
      if (phase !== 'enabled' || !audio) return
      if (!foreground()) return background()
      audio.update(session, seconds)
      // Avoid allocating C609's nested debug snapshots on every frame.
      if ((checkIn -= seconds) <= 0) {
        checkIn = 0.1
        check()
      }
      if (phase === 'enabled' && paused !== oldPause) changed(phase, paused)
    },
    cue(event) {
      if (phase === 'enabled' && !paused && foreground()) audio?.cue(event)
    },
    stats: () => ({ ...audio?.stats(), gate: phase, attempts }),
    dispose: () => stop('disposed'),
  }
  return { output, enable, silence: () => stop('silent'), background }
}
