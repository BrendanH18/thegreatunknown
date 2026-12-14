import { expect, it, vi } from 'vitest'
import { brake, seed, trim } from './correction'

const marker = { seconds: 64184, km: 6779, horizon: true, lunarLeg: true, moonOnly: false }
const start = seed.time - 10000

it('accepts the first viable edit and never fires on stale or incomplete markers', () => {
  const read = vi
    .fn()
    .mockReturnValueOnce({ ...marker, seconds: 30 })
    .mockReturnValueOnce({ ...marker, lunarLeg: false })
    .mockReturnValueOnce({ ...marker, horizon: false })
    .mockReturnValue(marker)
  expect(trim(start, 2500, read)).toEqual({ node: { ...seed, normal: 753 }, probes: 4 })
  expect(read).toHaveBeenCalledTimes(4)
})

it('caps an unreachable search and stops before probing on insufficient lead or reserve', () => {
  const read = vi.fn(() => ({ ...marker, km: 12000 }))
  expect(trim(start, 1799, read).abort).toBe('correction reserve')
  expect(trim(seed.time - 119, 2500, read).abort).toBe('missed correction')
  expect(read).not.toHaveBeenCalled()
  expect(trim(start, 2500, read)).toEqual({ abort: 'no corridor', probes: 25 })
  expect(read).toHaveBeenCalledTimes(25)
})

it('derives a retrograde burn from rounded readings and preserves a steering margin', () => {
  const reference = 21312903
  expect(brake(reference, 736, marker, 64505, 955).node).toEqual({
    prograde: -636,
    normal: 0,
    radial: 0,
    time: 21377087,
  })
  expect(brake(reference, 735, marker, 64505, 955).abort).toBe('brake reserve')
  expect(brake(reference, 3000, marker, 64505, 1900).abort).toBe('outside brake envelope')
  for (const patch of [
    { seconds: 60 },
    { km: 1737 },
    { km: 10000 },
    { horizon: false },
    { lunarLeg: false },
    { km: NaN },
  ])
    expect(brake(reference, 3000, { ...marker, ...patch }, 64505, 955).abort).toBe('unsafe arrival')
})
