import { expect, it, vi } from 'vitest'
import { advanceHiddenEarth } from './earthStream'

const pending = () => ({ mapTransferBusy: false, mapDecodedBytes: 4096 })

it('leaves unsettled and empty map queues alone', () => {
  const draw = vi.fn()
  const pumpHiddenEarth = vi.fn(() => true)
  for (const stats of [
    () => ({ ...pending(), mapTransferBusy: true }),
    () => ({ ...pending(), mapDecodedBytes: 0 }),
  ]) {
    advanceHiddenEarth({ stats, pumpHiddenEarth }, true, draw)
    advanceHiddenEarth({ stats, pumpHiddenEarth }, false, draw)
  }
  expect(pumpHiddenEarth).not.toHaveBeenCalled()
  expect(draw).not.toHaveBeenCalled()
})

it('preserves a single draw for ordinary renderers, replacements and declines', () => {
  const draw = vi.fn()
  const pumpHiddenEarth = vi.fn(() => false)
  const gpu = { stats: pending, pumpHiddenEarth }
  advanceHiddenEarth({ stats: pending }, true, draw)
  advanceHiddenEarth(gpu, false, draw)
  expect(pumpHiddenEarth).not.toHaveBeenCalled()
  expect(draw).toHaveBeenCalledTimes(2)
  advanceHiddenEarth(gpu, true, draw)
  expect(pumpHiddenEarth).toHaveBeenCalledTimes(1)
  expect(draw).toHaveBeenCalledTimes(3)
})

it('never redraws a consumed slice or retries a failed write as a draw', () => {
  const draw = vi.fn()
  const pumpHiddenEarth = vi.fn(() => true)
  const gpu = { stats: pending, pumpHiddenEarth }
  advanceHiddenEarth(gpu, true, draw)
  expect(pumpHiddenEarth).toHaveBeenCalledTimes(1)
  pumpHiddenEarth.mockImplementationOnce(() => {
    throw new Error('device lost')
  })
  expect(() => advanceHiddenEarth(gpu, true, draw)).toThrow('device lost')
  expect(pumpHiddenEarth).toHaveBeenCalledTimes(2)
  expect(draw).not.toHaveBeenCalled()
})
