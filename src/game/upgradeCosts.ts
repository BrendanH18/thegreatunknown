import type { Journal, Upgrade } from '../core/contracts'

export function price(item: Upgrade, level: number) {
  const materials = item === 'scanner' ? 0 : item === 'shield' ? 2 : 1
  const science = item === 'engine' ? 3 : item === 'shield' ? 1 : 2
  return { resources: materials * level, data: science * level }
}

// Before a second survey, a distant start may have no affordable transfer.
// Derive the exchange from the ledger so a saved first purchase qualifies too.
export function driveTrade(j: Journal) {
  if (j.mode !== 'unknown' || j.upgrades.jump || j.discoveries.length !== 1 || !j.sampled.length)
    return null
  const item = j.upgrades.engine === 1 ? 'engine' : j.upgrades.shield === 1 ? 'shield' : null
  if (!item) return null
  const cost = price('jump', 1)
  if (j.data >= cost.data && j.resources >= cost.resources) return null
  const credit = price(item, 1)
  const data = j.data + credit.data - cost.data
  const resources = j.resources + credit.resources - cost.resources
  if (data < 0 || resources < 0) return null
  return { item, credit, remaining: { data, resources } } as const
}
