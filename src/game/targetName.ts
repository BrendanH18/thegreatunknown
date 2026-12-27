import type { Body, Flight } from '../core/contracts'
import { nameKey } from './validation'

// A saved alias can match an unsurveyed neighbour, even after the automatic
// naming rule changes. Lead with the chart name so compact HUDs keep it visible.
export function targetName(body: Body, alias: string, sources: Flight['sources']) {
  if (alias === body.name) return alias
  const key = nameKey(alias.replace(/ +/g, ' '))
  const collision =
    key === 'NO TARGET' ||
    key === 'CANCEL' ||
    sources.some((s) => s.body.id !== body.id && nameKey(s.body.name) === key)
  return collision ? `${body.name} (alias ${alias})` : alias
}
