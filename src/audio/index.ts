import type { CockpitAudio, Random } from '../core/contracts'
import { createMix } from './mix'

export function createAudio(random: Random): CockpitAudio {
  let ctx: AudioContext | undefined
  let mix: ReturnType<typeof createMix> | undefined
  let disposed = false
  let failed = false

  function hide() {
    if (document.hidden) mix?.mute()
  }

  function release() {
    if (mix) {
      document.removeEventListener('visibilitychange', hide)
      mix.dispose()
      mix = undefined
    }
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {})
    ctx = undefined
  }

  return {
    async unlock() {
      if (disposed || ctx?.state === 'running') return
      // Called directly from the root's gesture handler. Keep construction
      // and resume in that stack even on engines without userActivation.
      if (typeof AudioContext === 'undefined' || navigator.userActivation?.isActive === false)
        return
      if (ctx?.state === 'closed') release()
      let current = ctx
      try {
        current ??= new AudioContext({ latencyHint: 'interactive' })
        ctx = current
        await current.resume()
        if (current !== ctx || mix) return
        mix = createMix(current, random)
        document.addEventListener('visibilitychange', hide)
        failed = false
      } catch {
        // Audio is optional. A fresh gesture can retry a denied resume.
        if (current === ctx) {
          failed = true
          release()
        }
      }
    },
    update(session) {
      if (mix && !document.hidden) mix.update(session)
    },
    cue(event) {
      if (ctx?.state === 'running') mix?.cue(event)
    },
    stats: () => ({
      state: disposed ? 'disposed' : (ctx?.state ?? (failed ? 'failed' : 'locked')),
      ...mix?.stats(),
    }),
    dispose() {
      disposed = true
      release()
    },
  }
}
