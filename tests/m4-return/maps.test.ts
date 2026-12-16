import { expect, test } from 'vitest'
import { returnMapWidth } from '../../src/flight/viewQuality'
import { budget } from '../../tools/flight/return-optics/budget'

test('only certified Earth map tiers are eligible for transfer', () => {
  for (const limit of [undefined, NaN, Infinity, 0, 4095, 4096.5])
    expect(returnMapWidth(limit)).toBeUndefined()
  expect(returnMapWidth(4096)).toBe(4096)
  expect(returnMapWidth(8191)).toBe(4096)
  expect(returnMapWidth(8192)).toBe(8192)
  expect(returnMapWidth(16384)).toBe(8192)
  expect(returnMapWidth(16384, true)).toBe(4096)
  expect(returnMapWidth(4095, true)).toBeUndefined()
})

test('return reservations follow the paired day and lights chains', () => {
  const compact = budget(320, 180, 4096)
  const full = budget(320, 180, 8192)
  expect(compact.cost.encoded).toBe(1122323)
  expect(full.cost.encoded).toBe(3073391)
  expect(full.total - compact.total).toBe(full.cost.packed - compact.cost.packed)
})
