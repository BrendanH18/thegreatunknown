import { expect, it, vi } from 'vitest'
import { createAssets } from './index'

function fixture(capacity = 2) {
  const pending = Array.from({ length: 3 }, () => {
    let resolve!: (value: object) => void
    let reject!: (error: Error) => void
    const promise = new Promise<object>((yes, no) => {
      resolve = yes
      reject = no
    })
    return { resolve, reject, promise }
  })
  let next = 0
  const load = vi.fn((key: string, signal: AbortSignal) => {
    expect(signal.aborted).toBe(false)
    return pending[next++]!.promise
  })
  const free = vi.fn()
  return { maps: createAssets(capacity, load, free), load, free, pending }
}

it('coalesces active and ready requests and releases exactly once on last use', async () => {
  const { maps, load, free, pending } = fixture(1)
  const abort = new AbortController()
  const a = maps.acquire('day', abort.signal)
  const b = maps.acquire('day')
  const c = maps.acquire('day')
  abort.abort()
  await expect(a).rejects.toMatchObject({ name: 'AbortError' })
  expect(load.mock.calls[0]![1].aborted).toBe(false)
  const day = {}
  pending[0]!.resolve(day)
  const leases = await Promise.all([b, c, maps.acquire('day')])
  const last = await maps.acquire('day')
  expect(load).toHaveBeenCalledTimes(1)
  for (const lease of leases) {
    expect(lease.value).toBe(day)
    lease.release()
    lease.release()
    expect(() => lease.value).toThrow(/Expired/)
  }
  expect(free).not.toHaveBeenCalled()
  await expect(maps.acquire('night')).rejects.toThrow(RangeError)
  last.release()
  expect(free).toHaveBeenCalledExactlyOnceWith(day)
  expect(maps.stats()).toMatchObject({ leases: 0, ready: 0, waiting: 0, loading: 0 })
})

it('limits abandoned work and destroys late results without evicting a replacement', async () => {
  const { maps, load, free, pending } = fixture()
  const abort = new AbortController()
  const a = maps.acquire('day', abort.signal)
  abort.abort()
  expect(load.mock.calls[0]![1].aborted).toBe(true)
  await expect(a).rejects.toMatchObject({ name: 'AbortError' })
  await expect(maps.acquire('day', abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
  const replacement = maps.acquire('day')
  await expect(maps.acquire('other')).rejects.toThrow(RangeError)
  pending[0]!.resolve({ stale: true })
  const fresh = { stale: false }
  pending[1]!.resolve(fresh)
  expect((await replacement).value).toBe(fresh)
  expect(free).toHaveBeenCalledExactlyOnceWith({ stale: true })
  expect((await maps.acquire('day')).value).toBe(fresh)
  maps.dispose()
  expect(free).toHaveBeenLastCalledWith(fresh)
})

it('evicts synchronous and asynchronous failures for immediate retry', async () => {
  const { maps, load, pending } = fixture(1)
  load.mockImplementationOnce(() => {
    throw Error('decode')
  })
  await expect(maps.acquire('day')).rejects.toThrow('decode')
  const first = maps.acquire('day')
  const second = maps.acquire('day')
  pending[0]!.reject(Error('missing'))
  await expect(first).rejects.toThrow('missing')
  await expect(second).rejects.toThrow('missing')
  const retry = maps.acquire('day')
  pending[1]!.resolve({})
  const lease = await retry
  lease.release()
  expect(maps.stats()).toMatchObject({ failures: 2, waiting: 0, loading: 0 })
})

it('keeps a replacement live across an old abort rejection and a post-grant abort', async () => {
  const { maps, pending, free } = fixture()
  const old = new AbortController()
  const next = new AbortController()
  const cancelled = maps.acquire('day', old.signal)
  old.abort()
  const replacement = maps.acquire('day', next.signal)
  pending[0]!.reject(Error('aborted'))
  pending[1]!.resolve({ day: true })
  await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
  const lease = await replacement
  next.abort()
  expect(lease.value).toEqual({ day: true })
  expect(maps.stats()).toMatchObject({ ready: 1, loading: 0, failures: 0 })
  lease.release()
  expect(free).toHaveBeenCalledTimes(1)
})

it('revokes live leases, rejects waiters and handles late disposal even if cleanup throws', async () => {
  const { maps, pending, free } = fixture()
  const ready = maps.acquire('day')
  pending[0]!.resolve({})
  const lease = await ready
  const late = maps.acquire('night')
  free.mockImplementationOnce(() => {
    throw Error('device lost')
  })
  maps.dispose()
  maps.dispose()
  expect(() => lease.value).toThrow(/Expired/)
  lease.release()
  await expect(late).rejects.toMatchObject({ name: 'AbortError' })
  await expect(maps.acquire('night')).rejects.toMatchObject({ name: 'AbortError' })
  pending[1]!.resolve({})
  await pending[1]!.promise
  expect(free).toHaveBeenCalledTimes(2)
  expect(maps.stats()).toMatchObject({ leases: 0, waiting: 0, loading: 0, cleanupErrors: 1 })
})

it.each([null, undefined])(
  'rejects %s without retaining capacity or granting leases',
  async (bad) => {
    const { maps, load, free, pending } = fixture(1)
    load.mockResolvedValueOnce(bad as unknown as object)
    const a = maps.acquire('day')
    const b = maps.acquire('day')
    await expect(a).rejects.toThrow(TypeError)
    await expect(b).rejects.toThrow(TypeError)
    expect(maps.stats()).toMatchObject({ ready: 0, loading: 0, waiting: 0, leases: 0, failures: 1 })
    expect(free).not.toHaveBeenCalled()
    const retry = maps.acquire('day')
    pending[0]!.resolve({})
    const lease = await retry
    lease.release()
    expect(free).toHaveBeenCalledTimes(1)
  },
)
