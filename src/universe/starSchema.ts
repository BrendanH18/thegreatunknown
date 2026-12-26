export const sideMetres = 94_607_304_725_808_000
export const capacity = 640
export const stride = 8
export const classes = [
  'M V',
  'K V',
  'G V',
  'F V',
  'A V',
  'B V',
  'O V',
  'K III',
  'D',
  'NS',
  'Pulsar',
  'BH',
] as const

export function cellKey(x: number, y: number, z: number) {
  for (const axis of [x, y, z]) {
    if (!Number.isInteger(axis) || axis < -32768 || axis > 32767) {
      throw new RangeError('Expected signed 16-bit star cell')
    }
  }
  return [x, y, z].join(',')
}

export function starId(key: string, slot: number) {
  return 'gen/1/' + key + '/' + slot
}

export function address(id: string) {
  if (id.length > 30) throw new RangeError('Invalid generated star ID')
  const [, , key, index] = id.split('/')
  const axes = key?.split(',').map(Number)
  const slot = Number(index)
  if (
    !axes ||
    axes.length !== 3 ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= capacity ||
    id !== starId(cellKey(axes[0]!, axes[1]!, axes[2]!), slot)
  ) {
    throw new RangeError('Invalid generated star ID')
  }
  return axes as [number, number, number]
}

// Only syntax errors become misses. In particular a worker or network
// RangeError must survive even when it occurs during an ID lookup.
export function canonical(id: string) {
  if (typeof id !== 'string' || id.length > 30) return false
  if (id === 'sun' || /^hyg\/[1-9]\d{0,5}$/.test(id)) return true
  if (!id.startsWith('gen/1/')) return false
  try {
    address(id)
    return true
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return false
  }
}
