import { canonical } from '../../universe/starSchema'
import { normalize, type Mark } from './geometry'

// The voyage projects away private HYG fields. Use only the familiar names
// from catalogue.byName, keyed by the verified component IDs in this sample.
const aliases = new Map([
  ['hyg/71456', ['Alpha Centauri A', 'Alpha Centauri']],
  ['hyg/71453', ['Alpha Centauri B', 'Alpha Centauri']],
  ['hyg/118441', ['Sirius B']],
])

export function matchedAlias(id: string, term: string) {
  if (!term) return
  const names = aliases.get(id)
  const label = names?.[0]
  if (names && label?.toLowerCase().includes(term))
    return { label, exact: names.some((a) => a.toLowerCase() === term) }
}

interface StarSearch {
  matches: Mark[]
  term: string
  action: 'first' | 'exact' | 'ambiguous' | 'reveal' | 'prefix' | 'unlisted'
}

// Partition the already ordered sample. Partial matches and ties retain
// 3D range order, or the route's own survey / binary ranking.
export function searchStars(
  points: readonly Mark[],
  input: string,
  inScope: (point: Mark) => boolean,
  exclude?: Mark,
): StarSearch {
  const term = normalize(input)
  const exact: Mark[] = []
  const partial: Mark[] = []
  let address: Mark | undefined
  let hidden = false
  for (const point of points) {
    if (point === exclude) continue
    const id = point.star.id
    if (term === id) {
      address = point
      continue
    }
    const alias = matchedAlias(id, term)
    if (!alias && !point.search.includes(term)) continue
    if (point.normalizedName === term || alias?.exact) {
      if (inScope(point)) exact.push(point)
      else hidden = true
    } else if (inScope(point)) partial.push(point)
  }
  // A canonical address takes precedence even over an identically named
  // star. A complete ID absent from this sample may still be a prefix.
  if (address) {
    hidden = !inScope(address)
    if (!hidden) exact.unshift(address)
  }
  const matches = exact.length ? exact.concat(partial) : partial
  let action: StarSearch['action'] = 'first'
  if (hidden) action = 'reveal'
  else if (!address && canonical(term))
    action = matches.some(({ star }) => star.id.startsWith(term) && canonical(star.id))
      ? 'prefix'
      : 'unlisted'
  else if (!address && exact.length > 1) action = 'ambiguous'
  else if (exact.length) action = 'exact'
  return { matches, term, action }
}
