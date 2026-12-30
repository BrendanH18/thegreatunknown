import type { Journal } from '../core/contracts'
import { aliasLabel, targetKey } from '../game/targetName'
import type { Marker } from './systemPlot'

function shorten(name: string, start: number, end: number) {
  const letters = [...name]
  return letters.length > start + end + 1
    ? letters.slice(0, start).join('') + '…' + letters.slice(-end).join('')
    : name
}

/** Index only this system, even when the journal spans thousands of worlds. */
export function nameMarkers(
  byId: ReadonlyMap<string, Marker>,
  discoveries: Journal['discoveries'],
) {
  const aliases = new Map<string, string>()
  for (const { bodyId, name } of discoveries) if (byId.has(bodyId)) aliases.set(bodyId, name)
  const catalogues = new Map<string, number>()
  for (const m of byId.values()) {
    const catalogue = targetKey(m.catalogueName)
    catalogues.set(catalogue, (catalogues.get(catalogue) ?? 0) + 1)
  }
  for (const m of byId.values()) {
    const { id, catalogueName, parent } = m
    const name = aliases.get(id) ?? catalogueName
    const catalogue = targetKey(catalogueName)
    const shared = catalogues.get(catalogue)! > 1
    const display = aliasLabel(
      catalogueName,
      name,
      (key) => key === 'SHIP' || (key === catalogue ? shared : catalogues.has(key)),
    )
    const collision = display !== name
    // Keep the catalogue reference in the list even when a unique alias
    // can stand alone on the chart. Two identical catalogue names need IDs.
    const uniqueAlias = name !== catalogueName && !collision
    const showId = shared && !uniqueAlias
    m.name = showId ? `${display} (${id})` : display
    m.label = uniqueAlias ? `${name} (${catalogueName})` : m.name
    // If the qualification won't fit, keep the real world number, never
    // the trailing digits of another world's name. Preserve Unicode letters.
    const brief = collision && !shared ? catalogueName : m.name
    m.caption = [...m.name].length <= 18 ? m.name : shorten(brief, 13, 4)
    m.compact = shorten(showId ? id : brief, 3, 3)
    // Only the first three fields are direct matches. A parent or a role
    // can reveal a body but must never outrank its own name.
    const role = m.star ? (parent ? 'companion' : 'primary') : ''
    m.search = [id, catalogueName, name, m.label, role].map(targetKey)
    if (parent)
      m.search.push(targetKey(parent.catalogueName), targetKey(aliases.get(parent.id) ?? ''))
  }
}

/** An exact address wins over a journal alias, a parent or a partial match. */
export function systemMatches(markers: readonly Marker[], input: string) {
  const term = targetKey(input.trim())
  if (!term) return markers
  const rank = (m: Marker) => {
    const index = m.search.indexOf(term)
    return index >= 0 && index < 3 ? index : 3
  }
  return markers
    .filter((m) => m.search.some((value) => value.includes(term)))
    .sort((a, b) => rank(a) - rank(b))
}
