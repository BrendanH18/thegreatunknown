import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ConnectionError, stallLimit } from './stall'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('counts silence, not total time, and stops for good once cleared', () => {
  const limit = stallLimit(1000)
  for (let i = 0; i < 20; i++) {
    vi.advanceTimersByTime(999)
    limit.touch()
  }
  expect(limit.signal.aborted).toBe(false)
  limit.clear()
  limit.touch()
  expect(vi.getTimerCount()).toBe(0)

  const silent = stallLimit(1000)
  vi.advanceTimersByTime(1000)
  expect(silent.signal.reason).toBeInstanceOf(ConnectionError)
  silent.touch()
  expect(vi.getTimerCount()).toBe(0)
})

it('names a lost connection without hiding other failures', () => {
  const limit = stallLimit(1000)
  const other = Error('HTTP 503')
  expect(limit.reason(other)).toBe(other)
  expect(limit.reason(new TypeError('Failed to fetch'))).toBeInstanceOf(ConnectionError)
  vi.advanceTimersByTime(1000)
  expect(limit.reason(new DOMException('', 'AbortError'))).toBeInstanceOf(ConnectionError)
})
