import type { Coordinates, Journal } from './contracts'
import { targets, type Key } from '../observatory/contracts'

export interface FlightSpot {
  seed: number
  body: string
  site?: Coordinates
}
export type Spot = FlightSpot | { observatory: Key }
export type OpeningSpot = Spot | { rejected: true }
export const spotKeys = ['seed', 'body', 'lat', 'lon', 'observatory'] as const

// An Unknown home has an assisted set of planets distinct from the normal
// disk at the same star. In Sandbox the arrival and its first primary record
// that choice permanently. The universe still verifies the actual home.
export function starterLayout(journal: Journal) {
  return journal.mode === 'sandbox' && journal.visited[1]?.includes('/start/') === true
}

function degrees(value: string | null, limit: number) {
  if (!value || !/^-?(?:0|[1-9]\d{0,2})(?:\.\d{1,12})?$/.test(value)) return
  const n = Number(value)
  if (Math.abs(n) <= limit) return n
}

/** Parse only self-contained /play links. Resolve IDs against the actual seed later. */
export function parseSpot(path: string, search: string): Spot | undefined {
  if (path !== '/play' || search.length > 256 || !search.startsWith('?')) return
  const query = new URLSearchParams(search)
  if (query.size !== search.split('&').length || new Set(query.keys()).size !== query.size) return
  if (query.size === 1) {
    const key = query.get('observatory')
    const target = targets.find((entry) => entry.key === key)
    if (target) return { observatory: target.key }
    return
  }
  const raw = query.get('seed')
  const body = query.get('body')
  if (
    !raw ||
    !/^(?:0|[1-9]\d{0,9})$/.test(raw) ||
    Number(raw) > 0xffffffff ||
    !body ||
    !/^[a-z0-9,/-]{1,42}$/.test(body)
  )
    return
  const seed = Number(raw)
  if (query.size === 2) return { seed, body }
  if (query.size !== 4) return
  const latitude = degrees(query.get('lat'), 90)
  const longitude = degrees(query.get('lon'), 180)
  if (latitude !== undefined && longitude !== undefined)
    return { seed, body, site: { latitude, longitude } }
}

// A campaign tag still invalidates a location. Offer a separate, explicit
// navigation only when removing known tags leaves a complete valid link.
// The destination still goes through the normal world and terrain checks.
const tags = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
  'msclkid',
  'igshid',
  'twclid',
  'gbraid',
  'wbraid',
  '_gl',
  'mc_cid',
  'mc_eid',
  'mibextid',
])
export function untaggedSpot(path: string, search: string) {
  // An identifier added by the sender can be longer than the location.
  // Give the discarded tags their own allowance for this explicit retry.
  if (path !== '/play' || search.length > 512 || !search.startsWith('?')) return
  const query = new URLSearchParams(search)
  if (query.size !== search.split('&').length || new Set(query.keys()).size !== query.size) return
  const removed = new URLSearchParams()
  for (const tag of tags) {
    const value = query.get(tag)
    if (value === null) continue
    removed.set(tag, value)
    query.delete(tag)
  }
  if (!removed.size || removed.toString().length > 256) return
  const clean = '?' + query
  if (parseSpot(path, clean)) return '/play' + clean
}

// Fixed-point degrees keep metre-scale sites precise without exponent syntax.
function decimal(value: number) {
  return value.toFixed(10).replace(/\.?0+$/, '')
}

export function spotLink(origin: string, { seed, body, site }: FlightSpot) {
  const url = new URL('/play', origin)
  url.searchParams.set('seed', String(seed))
  url.searchParams.set('body', body)
  if (site) {
    url.searchParams.set('lat', decimal(site.latitude))
    url.searchParams.set('lon', decimal(site.longitude))
  }
  return url.href
}
