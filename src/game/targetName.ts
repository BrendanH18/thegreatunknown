import type { Body, Flight } from '../core/contracts'
import { nameKey } from './validation'

export const targetKey = (name: string) => nameKey(name.replace(/ +/g, ' '))

// A saved alias can match an unsurveyed neighbour, even after the automatic
// naming rule changes. Lead with the chart name so compact HUDs keep it visible.
export function aliasLabel(catalogue: string, alias: string, taken: (key: string) => boolean) {
  if (alias === catalogue) return alias
  const key = targetKey(alias)
  return key === 'NO TARGET' || key === 'CANCEL' || taken(key)
    ? `${catalogue} (alias ${alias})`
    : alias
}

export function targetName(body: Body, alias: string, sources: Flight['sources']) {
  return aliasLabel(body.name, alias, (key) =>
    sources.some((s) => s.body.id !== body.id && targetKey(s.body.name) === key),
  )
}
