import type { Journal } from '../core/contracts'
import { nameKey } from '../game/validation'
import type { Marker } from './systemPlot'

/** Index only this system, even when the journal spans thousands of worlds. */
export function nameMarkers(
  byId: ReadonlyMap<string, Marker>,
  discoveries: Journal['discoveries'],
) {
  const aliases = new Map<string, string>()
  for (const { bodyId, name } of discoveries) if (byId.has(bodyId)) aliases.set(bodyId, name)
  const names = new Map([[nameKey('Ship'), 1]])
  const catalogues = new Map<string, number>()
  for (const m of byId.values()) {
    const catalogue = nameKey(m.catalogueName)
    const key = nameKey(aliases.get(m.id) ?? m.catalogueName)
    catalogues.set(catalogue, (catalogues.get(catalogue) ?? 0) + 1)
    names.set(key, (names.get(key) ?? 0) + 1)
  }
  for (const m of byId.values()) {
    const { id, catalogueName, parent } = m
    const name = aliases.get(id) ?? catalogueName
    // Keep the catalogue reference in the list even when a unique alias
    // can stand alone on the chart. Two identical catalogue names need IDs.
    const duplicate = names.get(nameKey(name))! > 1
    const sameCatalogue = duplicate && catalogues.get(nameKey(catalogueName))! > 1
    m.label = sameCatalogue
      ? `${name} (${id})`
      : name === catalogueName
        ? name
        : `${name} (${catalogueName})`
    m.name = duplicate ? m.label : name
    // Do not split a Unicode letter when shortening a label for the canvas.
    const letters = [...m.name]
    m.caption =
      letters.length > 18
        ? letters.slice(0, 13).join('') + '…' + letters.slice(-4).join('')
        : m.name
    m.compact = letters.slice(0, 4).join('') + '…' + letters.slice(-2).join('')
    // Only the first three fields are direct matches. A parent or a role
    // can reveal a body but must never outrank its own name.
    const role = m.star ? (parent ? 'companion' : 'primary') : ''
    m.search = [id, catalogueName, name, m.label, role].map(nameKey)
    if (parent) m.search.push(nameKey(parent.catalogueName), nameKey(aliases.get(parent.id) ?? ''))
  }
}

/** An exact address wins over a journal alias, a parent or a partial match. */
export function systemMatches(markers: readonly Marker[], input: string) {
  const term = nameKey(input.trim())
  if (!term) return markers
  const rank = (m: Marker) => {
    const index = m.search.indexOf(term)
    return index >= 0 && index < 3 ? index : 3
  }
  return markers
    .filter((m) => m.search.some((value) => value.includes(term)))
    .sort((a, b) => rank(a) - rank(b))
}
