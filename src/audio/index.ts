import type { CockpitAudio, Random } from '../core/contracts'
import { createMix } from './mix'
import type { Cooldowns } from './indicators'

export function createAudio(
  random: Random,
  recovery: 'automatic' | 'gesture' = 'automatic',
): CockpitAudio {
  let ctx: AudioContext | undefined
  let mix: ReturnType<typeof createMix> | undefined
  let disposed = false
  let failed = false
  let unlocked = false
  let attempt = 0
  let interruptions = 0
  let needsGesture = false
  // Deadlines belong to this audio clock, even when its graph is rebuilt.
  const cooldowns: Cooldowns = new Map()

  function hide() {
    if (document.hidden) mix?.mute()
  }

  function release() {
    needsGesture = false
    cooldowns.clear()
    mix?.dispose()
    mix = undefined
    if (ctx) {
      if (unlocked) {
        document.removeEventListener('visibilitychange', hide)
        ctx.removeEventListener('statechange', stateChanged)
      }
      if (ctx.state !== 'closed') void ctx.close().catch(() => {})
      ctx = undefined
    }
    unlocked = false
  }

  function stateChanged() {
    if (ctx?.state === 'closed') return release()
    // A suspended (including Safari interrupted) clock cannot run a fade.
    // Drop its scheduled graph. Only the next visible frame can rebuild it.
    if (ctx?.state !== 'running') {
      // The clock can restart between two polls by the flight gate. Keep
      // the graph disconnected until its explicit Resume gesture arrives.
      if (unlocked && recovery === 'gesture') needsGesture = true
      if (mix) interruptions++
      mix?.dispose()
      mix = undefined
    }
  }

  return {
    async unlock() {
      if (disposed || (ctx?.state === 'running' && !needsGesture)) return
      // Called directly from the root's gesture handler. Keep construction
      // and resume in that stack even on engines without userActivation.
      if (typeof AudioContext === 'undefined' || navigator.userActivation?.isActive === false)
        return
      // The gesture can precede a queued suspension notification.
      if (ctx) stateChanged()
      needsGesture = false
      const id = ++attempt
      let current = ctx
      try {
        current ??= new AudioContext({ latencyHint: 'interactive' })
        ctx = current
        await current.resume()
        if (current !== ctx || unlocked) return
        current.addEventListener('statechange', stateChanged)
        document.addEventListener('visibilitychange', hide)
        unlocked = true
        failed = false
      } catch {
        // A stale rejection must never tear down a later successful retry.
        if (current === ctx && id === attempt && (!unlocked || current?.state !== 'running')) {
          failed = true
          release()
        }
      }
    },
    update(session) {
      if (!unlocked || !ctx || document.hidden || needsGesture) return
      if (ctx.state !== 'running') return stateChanged()
      if (!mix) {
        try {
          mix = createMix(ctx, random, 1, cooldowns)
        } catch {
          failed = true
          return release()
        }
      }
      mix.update(session)
    },
    cue(event) {
      if (ctx?.state === 'running' && !document.hidden) mix?.cue(event)
    },
    stats: () => ({
      state: disposed
        ? 'disposed'
        : needsGesture
          ? 'interrupted'
          : (ctx?.state ?? (failed ? 'failed' : 'locked')),
      interruptions,
      ...mix?.stats(),
    }),
    dispose() {
      disposed = true
      release()
    },
  }
}
