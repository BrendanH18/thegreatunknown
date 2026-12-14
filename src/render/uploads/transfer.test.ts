import { expect, test, vi } from 'vitest'
import type { WebGPURenderer } from 'three/webgpu'
import { createResidency } from '../../core/runtime/residency'
import { transfers, type Source } from './transfer'

test('guards backend, packed format, revocation, asynchronous error and loss', async () => {
  const ledger = createResidency('low', 1, 1)
  let lose!: () => void
  const lost = new Promise<void>((resolve) => {
    lose = resolve
  })
  const writeTexture = vi.fn()
  const popErrorScope = vi.fn().mockResolvedValue(null)
  const backend = {
    isWebGPUBackend: true,
    device: {
      limits: { maxTextureDimension2D: 8192 },
      lost,
      queue: { writeTexture },
      pushErrorScope: vi.fn(),
      popErrorScope,
    },
    get: () => ({ texture: { format: 'r8unorm', mipLevelCount: 1 } }),
  }
  expect(() => transfers({ backend: {} } as WebGPURenderer, ledger)).toThrow(/backend/)
  const jobs = transfers({ backend, initTexture: vi.fn() } as unknown as WebGPURenderer, ledger)
  const src: Source = { width: 1, height: 1, format: 'r8', levels: [new Uint8Array(1)] }
  for (const change of [{ width: 8193 }, { format: 'bc1' }, { levels: [] }, { width: 2 }])
    expect(() => jobs.request('a', [{ ...src, ...change } as Source])).toThrow()
  expect(ledger.stats().total).toBe(0)
  jobs.request('a', [src])
  await jobs.flush()
  expect(writeTexture).not.toHaveBeenCalled()
  ledger.beginFrame(1)
  await jobs.flush()
  const old = jobs.get('a')
  expect(old).toHaveLength(1)
  jobs.request('a', [src])
  const stale = jobs.flush()
  jobs.request('a', [src])
  await stale
  expect(jobs.get('a')).toBe(old)
  popErrorScope.mockResolvedValueOnce({ message: 'invalid write' })
  await expect(jobs.flush()).rejects.toThrow('invalid write')
  expect(jobs.get('a')).toBe(old)
  expect(ledger.stats()).toMatchObject({ total: 1, frameUpload: 3, reserved: 0 })
  lose()
  await lost
  expect(ledger.stats().total).toBe(0)
  expect(() => jobs.request('a', [src])).toThrow('Disposed')
})
