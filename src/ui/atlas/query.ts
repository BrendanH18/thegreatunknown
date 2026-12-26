import type { AtlasQuery } from '../../core/contracts'
import { canonical } from '../../universe/starSchema'

export function validAxis(input: string) {
  const n = Number(input)
  return /^[+-]?\d+$/.test(input.trim()) && n >= -32768 && n <= 32767
}

export function cellQuery(axes: string[]): AtlasQuery | undefined {
  if (axes.length !== 3 || !axes.every(validAxis)) return
  const centre = axes.map(Number) as [number, number, number]
  return { kind: 'cell', centre, page: 0 }
}

// Syntax only. The active voyage determines existence and travel eligibility.
export function exactQuery(input: string): AtlasQuery | undefined {
  const id = input.trim()
  if (canonical(id)) return { kind: 'exact', id }
}
