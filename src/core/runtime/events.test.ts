import { expect, it, vi } from 'vitest'
import { createEvents } from './index'

const node = { time: 1, prograde: 2, normal: 0, radial: 0 }

it('deduplicates subscriptions and protects a replacement from stale unsubscribe', () => {
  const bus = createEvents()
  const listener = vi.fn()
  const off = bus.burn.on(listener)
  expect(bus.burn.on(listener)).toBe(off)
  bus.burn.emit(node)
  off()
  bus.burn.on(listener)
  off()
  bus.burn.emit(node)
  expect(listener).toHaveBeenCalledTimes(2)
  expect(bus.stats()).toMatchObject({ listeners: 1, emitted: 2 })
})

it('removes immediately, even during nesting, and defers additions to the next emit', () => {
  const bus = createEvents()
  const trace: string[] = []
  const self = bus.burn.on(({ time }) => {
    trace.push('a' + time)
    self()
    bus.burn.on(({ time }) => trace.push('c' + time))
    bus.burn.emit({ ...node, time: 2 })
  })
  bus.burn.on(({ time }) => {
    trace.push('b' + time)
    if (time === 2) removeLast()
  })
  const removeLast = bus.burn.on(() => trace.push('last'))
  bus.burn.emit(node)
  bus.burn.emit({ ...node, time: 3 })
  expect(trace).toEqual(['a1', 'b2', 'c2', 'b1', 'b3', 'c3'])
})

it('reports all listener failures after delivery, then permits another emit', () => {
  const bus = createEvents()
  const a = bus.burn.on(() => {
    throw Error('a')
  })
  const b = bus.burn.on(() => {
    throw Error('b')
  })
  const listener = vi.fn()
  bus.burn.on(listener)
  expect(() => bus.burn.emit(node)).toThrow(
    expect.objectContaining({ name: 'AggregateError', errors: [Error('a'), Error('b')] }),
  )
  a()
  b()
  bus.burn.emit(node)
  expect(listener).toHaveBeenCalledTimes(2)
  expect(bus.stats().failures).toBe(2)
})

it('stops a delivery on disposal and keeps distinct borrowed payload types', () => {
  const bus = createEvents()
  bus.discovery.on(bus.dispose)
  const later = vi.fn()
  const off = bus.discovery.on(later)
  bus.discovery.emit({ bodyId: 'moon', name: 'Moon', time: 0, first: true })
  off()
  bus.dispose()
  expect(later).not.toHaveBeenCalled()
  expect(() => bus.burn.on(later)).toThrow(/disposed/)
  expect(bus.stats().listeners).toBe(0)
  // @ts-expect-error A planned burn is not a contact.
  bus.contact.emit(node)
})
