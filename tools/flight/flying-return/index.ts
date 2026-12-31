import type { EarthLayer } from '../../../src/core/contracts'
import type { Width } from '../../../src/render/uploads/earthLoansBudget'
import { encodedMap } from '../../../src/core/images/encoded'
import { stallLimit } from '../../../src/core/stall'
import { preparedEarth, type EarthBake } from '../../../src/planet/earthBake'
import { coast } from '../return-coast/terrain'
import { holdCatalogue } from '../../universe/return-catalogue/hold'
import { pair } from '../orbital-descent/receiver.mjs'
import { check } from '../earth-support/rig'
import { own, type Live, type Publication } from './owner'

export { eligible, type Live, type Publication } from './owner'

// Resource requests belong to the paused orbit until a successful handoff.
// Forecasts run the same owner in isolation, with no display or network.
export function connect(live: Live, mapWidth: Width) {
  check(mapWidth === 4096 || mapWidth === 8192, 'Unsupported return maps')
  const stars = holdCatalogue()
  const layers = [`day-${mapWidth}`, `lights-${mapWidth}`, 'cloud'] as const
  const maps = new Map<EarthLayer, Uint8Array<ArrayBuffer>>()
  const lifetime = new AbortController()
  let detail: EarthBake | undefined
  function clearMaps() {
    lifetime.abort()
    maps.clear()
    detail = undefined
  }
  function takeMap(layer: EarthLayer) {
    const bytes = maps.get(layer)
    if (!bytes) throw Error('Unavailable return map')
    maps.delete(layer)
    return bytes
  }
  const loadMaps = Object.assign(takeMap, {
    takeDetail() {
      const packet = detail
      detail = undefined
      return packet
    },
  })
  const terrain = coast()
  const root = own(live, () => {
    clearMaps()
    terrain.dispose()
    stars.dispose()
  })
  type Ticket = Parameters<typeof root.claim>[0]
  return Object.freeze({
    ...root,
    // Only this root can seal and claim its ticket. Keep the width fixed
    // through preflight and hand the same value to the one-use session.
    mapWidth,
    async checkAssets(x: Publication, request: AbortSignal, owner: AbortSignal) {
      check(root.current(x), 'Stale return request')
      request.throwIfAborted()
      request.addEventListener('abort', clearMaps, { once: true })
      // The maps and stars share one connection. Bytes for any of them show
      // that it works, even while a server sends the files one at a time.
      const limit = stallLimit(20000)
      const signal = AbortSignal.any([request, owner, lifetime.signal, limit.signal])
      try {
        await Promise.all([
          stars.prepare(x, request, owner, limit),
          ...layers.map(async (layer) => {
            const bytes = await encodedMap(layer, undefined, signal, limit.touch)
            signal.throwIfAborted()
            maps.set(layer, bytes)
          }),
        ])
        signal.throwIfAborted()
        check(root.current(x), 'Changed return request')
      } catch (error) {
        clearMaps()
        throw limit.reason(error)
      } finally {
        limit.clear()
      }
    },
    sealAssets(ticket: Ticket, x: Publication, request: AbortSignal, owner: AbortSignal) {
      check(
        root.prepared(ticket) && ticket.publication === x && root.current(x),
        'Expired star offer',
      )
      check(!lifetime.signal.aborted && layers.every((layer) => maps.has(layer)), 'Incomplete maps')
      stars.seal(x, request, owner)
      detail = preparedEarth(live.ship)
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
          mapWidth,
          loadMaps,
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
