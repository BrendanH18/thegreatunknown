import { coast } from '../return-coast/terrain'
import { holdCatalogue } from '../../universe/return-catalogue/hold'
import { pair } from '../orbital-descent/receiver.mjs'
import { check } from '../earth-support/rig'
import { own, type Live, type Publication } from './owner'

export { createOrbit, eligible, type Live, type Publication } from './owner'

// Resource requests belong to the paused orbit until a successful handoff.
// Forecasts run the same owner in isolation, with no display or network.
export function connect(live: Live) {
  const stars = holdCatalogue()
  const terrain = coast()
  const root = own(live, () => {
    terrain.dispose()
    stars.dispose()
  })
  type Ticket = Parameters<typeof root.claim>[0]
  return Object.freeze({
    ...root,
    async checkStars(x: Publication, request: AbortSignal, owner: AbortSignal) {
      check(root.current(x), 'Stale star request')
      await stars.prepare(x, request, owner)
      check(root.current(x), 'Changed star request')
    },
    sealStars(ticket: Ticket, x: Publication, request: AbortSignal, owner: AbortSignal) {
      check(
        root.prepared(ticket) && ticket.publication === x && root.current(x),
        'Expired star offer',
      )
      stars.seal(x, request, owner)
    },
    terrain(x: Publication, attempt: AbortSignal, owner: AbortSignal) {
      check(root.current(x), 'Unavailable terrain hold')
      return terrain.prepare(x, attempt, owner)
    },
    claim(ticket: Ticket, x: Publication) {
      const { source, ...grant } = root.claim(ticket, x)
      try {
        const session = Object.freeze({
          ...grant,
          loadCoast: terrain.claim(x),
          readStars: stars.claim(x),
        })
        pair(source, session)
        return session
      } catch (error) {
        grant.dispose()
        throw error
      }
    },
  })
}
