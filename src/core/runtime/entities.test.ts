import { expect, it, vi } from 'vitest'
import { createEntities } from './index'

function fixture(capacity = 4) {
  const make = vi.fn(() => ({ x: 0, velocity: { x: 0 } }))
  const reset = vi.fn((row: ReturnType<typeof make>) => {
    row.x = row.velocity.x = 0
  })
  return { store: createEntities(capacity, make, reset), make, reset }
}

it('rejects invalid capacity, bounds the pool and invalidates stale handles on reuse', () => {
  for (const n of [-1, 0, 1.2, Infinity, NaN]) expect(() => fixture(n)).toThrow(RangeError)
  const { store, make, reset } = fixture(2)
  const first = store.spawn()!
  const second = store.spawn()!
  const row = store.get(first)!
  row.velocity.x = 7
  store.get(second)!.x = 11
  expect(store.spawn()).toBeUndefined()
  expect(store.remove(first)).toBe(true)
  for (let i = 0; i < 100; i++) {
    const id = store.spawn()!
    expect(store.get(first)).toBeUndefined()
    expect(store.remove(first)).toBe(false)
    expect(store.get(id)).toBe(row)
    expect(row.velocity.x).toBe(0)
    row.velocity.x = 9
    store.remove(id)
  }
  expect(store.get(second)?.x).toBe(11)
  expect(make).toHaveBeenCalledTimes(2)
  store.dispose()
  store.dispose()
  expect(reset).toHaveBeenCalledTimes(102)
  expect(store.get(second)).toBeUndefined()
  expect(() => store.spawn()).toThrow(/disposed/)
  expect(store.stats()).toMatchObject({ size: 0, overflow: 1, disposed: true })
})

it('visits the swapped tail immediately, exactly once, and preserves surviving handles', () => {
  const { store } = fixture()
  const ids = Array.from({ length: 4 }, (_, i) => {
    const id = store.spawn()!
    store.get(id)!.x = i
    return id
  })
  const order: number[] = []
  store.each((row, id) => {
    order.push(row.x)
    expect(store.get(id)).toBe(row)
    if (row.x % 2) return 'remove'
    row.x += 10
  })
  expect(order).toEqual([0, 1, 3, 2])
  expect(ids.map((id) => store.get(id)?.x)).toEqual([10, undefined, 12, undefined])
  store.each(() => 'remove')
  expect(store.stats().size).toBe(0)
})

it('rejects structural changes in passes and unlocks after exceptions', () => {
  const { store } = fixture()
  const id = store.spawn()!
  for (const fn of [
    store.spawn,
    () => store.remove(id),
    store.dispose,
    () => store.each(() => {}),
  ]) {
    expect(() =>
      store.each(() => {
        fn()
      }),
    ).toThrow(/Structural/)
  }
  expect(store.remove(id)).toBe(true)
})

it('retires a failed reset without losing a free slot and drains despite cleanup errors', () => {
  const { store, reset } = fixture(3)
  const id = store.spawn()!
  const survivor = store.spawn()!
  reset.mockImplementation(() => {
    throw Error('reset failed')
  })
  expect(() => store.remove(id)).toThrow('reset failed')
  expect(store.get(id)).toBeUndefined()
  expect(store.get(survivor)).toBeDefined()
  expect(store.spawn()).toBeDefined()
  expect(store.spawn()).toBeUndefined()
  expect(() => store.dispose()).toThrow(AggregateError)
  expect(reset).toHaveBeenCalledTimes(3)
  expect(store.stats()).toMatchObject({ size: 0, retired: 3 })
})
