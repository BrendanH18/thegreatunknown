import { afterEach, expect, it, vi } from 'vitest'
import { surfaceModule } from './surfaceModule'

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  'https://example.invalid/assets/landingView-abcd1234.js',
  '/assets/rapier-abcd1234.js',
  '/assets/landingView-abcd1234.js?next=unknown',
  '/assets/landingView-../../main.js',
])('ignores a mismatched recovery URL %s', async (content) => {
  const load = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValue('ready')
  const lookup = vi.fn(() => ({ content }))
  vi.stubGlobal('document', { querySelector: lookup })
  const open = surfaceModule('landingView', load)
  const pending = open()
  expect(open()).toBe(pending)
  await expect(pending).rejects.toThrow('Offline')
  expect(lookup).not.toHaveBeenCalled()
  await expect(open()).resolves.toBe('ready')
  await expect(open()).resolves.toBe('ready')
  expect(load).toHaveBeenCalledTimes(2)
  expect(lookup).toHaveBeenCalledOnce()
})
