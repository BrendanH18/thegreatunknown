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

// Only exact campaign keys may be ignored on arrival. Never turn a game
// option into a tag, even for the explicit retry with an unfamiliar key.
const tags = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'utm_source_platform',
  'utm_creative_format',
  'utm_marketing_tactic',
  'fbclid',
  'gclid',
  'msclkid',
  'igshid',
  'igsh',
  'igsi',
  'ref',
  'twclid',
  'ttclid',
  'li_fat_id',
  'rdt_cid',
  'gbraid',
  'wbraid',
  '_gl',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  '_bhlid',
  'mibextid',
])
const options = new Set([
  'mode',
  'intro',
  'galaxy',
  'sound',
  'graphics',
  'selftest',
  'signup',
  'manage',
  'welcome',
])
const locationKeys = new Set<string>(spotKeys)

export function untaggedSpot(path: string, search: string, action: 'open' | 'retry' = 'open') {
  if (path !== '/play' || search.length > 512 || !search.startsWith('?')) return
  const query = new URLSearchParams(search)
  const fields = search.slice(1).split('&')
  const keys = [...query.keys()]
  if (query.size !== fields.length || new Set(keys).size !== query.size) return
  let known = false
  let unknown = false
  for (const key of keys) {
    if (locationKeys.has(key)) continue
    if (!key || options.has(key)) return
    if (tags.has(key)) known = true
    else unknown = true
  }
  // Tags are discarded, so only the whole query and the location have a limit.
  // A click ID and a few campaign names can pass 256 characters together.
  if (action === 'retry' ? !unknown : unknown || !known) return
  // Preserve the original encoding so a long location cannot shrink below
  // the parser's limit simply by adding a tag.
  const clean = '?' + fields.filter((_, i) => locationKeys.has(keys[i]!)).join('&')
  const spot = parseSpot(path, clean)
  if (spot) return { spot, url: '/play' + clean }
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
