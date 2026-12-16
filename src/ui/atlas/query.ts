import type { AtlasQuery } from '../../core/contracts'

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
  if (id.length > 30) return
  if (id !== 'sun' && !/^hyg\/[1-9]\d{0,5}$/.test(id)) {
    const parts = /^gen\/1\/([^/]+)\/(0|[1-9]\d{0,2})$/.exec(id)
    if (!parts || Number(parts[2]) >= 640) return
    const cell = cellQuery(parts[1]!.split(','))
    if (cell?.kind !== 'cell' || cell.centre.join(',') !== parts[1]) return
  }
  return { kind: 'exact', id }
}

export function address(query: AtlasQuery) {
  switch (query.kind) {
    case 'local':
      return 'Local stars'
    case 'binaries':
      return 'Binary stars'
    case 'surveys':
      return 'Survey targets'
    case 'regions':
      return 'Regions'
    case 'nearby':
      return 'Nearby'
    case 'visits':
      return 'Visits'
    case 'cell':
      return 'Cell ' + query.centre.join(', ')
    case 'exact':
      return 'ID ' + query.id
  }
}
