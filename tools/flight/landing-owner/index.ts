import type { EarthFrame, EarthSequence, OpenEarthSequence } from '../earth-link'
import type { ReleaseSequence, OpenRelease } from '../air-link'
import { claimGate, register, type Session } from '../moving-contact'

function supportsRelease(world: EarthSequence): world is ReleaseSequence {
  return 'transfer' in world && typeof world.transfer === 'function'
}

// Constructed by the original claim site, before handing off the view.
// The orbital renderer can already be gone when the player chooses Land.
export function reserve(session: Session) {
  register(session)
  let bound = false
  return (bits: Uint8Array, open: OpenEarthSequence, display: AbortSignal): OpenRelease => {
    display.throwIfAborted()
    if (bound) throw Error('Return display already bound')
    bound = true
    let spent = false
    return async (mask, owner, shown, mission) => {
      if (spent) throw Error('Landing already requested')
      spent = true
      const signal = AbortSignal.any([display, mission])
      signal.throwIfAborted()
      if (mask !== bits || owner !== session.owner || shown !== session.guide.sample())
        throw Error('Changed landing request')
      // C4406 deliberately exposes only the contact surface. I188 needs
      // the transfer of that same world after a verified exit.
      let local: ReleaseSequence | undefined
      const guarded = await claimGate(session, shown, bits, signal, async (...args) => {
        const world = await open(...args)
        if (!supportsRelease(world)) {
          world.dispose()
          throw Error('Missing release owner')
        }
        local = world
        return world
      })
      let published: EarthFrame | undefined
      let retired = false
      const result: ReleaseSequence = {
        sample() {
          published = guarded.sample()
          return published
        },
        step() {
          published = undefined
          return !retired && guarded.step()
        },
        depart(frame) {
          if (retired || frame !== published) return false
          published = undefined
          return guarded.depart(frame)
        },
        transfer(exit, policy) {
          if (
            retired ||
            signal.aborted ||
            !local ||
            exit !== published ||
            exit.phase !== 'away' ||
            (policy !== 'coast' && policy !== 'ascent') ||
            guarded.sample() !== exit ||
            signal.aborted ||
            session.guide.sample() !== shown
          )
            return
          // I188 alone checks the landing ledger and grants the policy.
          retired = true
          return local.transfer(exit, policy)
        },
        dispose() {
          retired = true
          guarded.dispose()
        },
      }
      return Object.freeze(result)
    }
  }
}
