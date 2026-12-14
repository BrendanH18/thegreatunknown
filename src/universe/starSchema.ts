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
