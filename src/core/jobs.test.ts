import { afterEach, expect, it, vi } from 'vitest'
import type { Job } from './contracts'
import { createJobs } from './index'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function job(id: number, options: Partial<Job> = {}): Job {
  return {
    id,
    seed: 0xffffffff,
    key: 'sample',
    domain: 'terrain',
    params: new Float64Array([id]),
    ...options,
  }
}

class Endpoint {
  onmessage!: (event: { data: unknown }) => void
  onerror!: (event: { message: string; preventDefault(): void }) => void
  onmessageerror!: () => void
  terminate = vi.fn()
  sent: Job[] = []
  postMessage(input: Job, transfer: Transferable[]) {
    expect(transfer).toEqual([input.params.buffer])
    this.sent.push(structuredClone(input, { transfer }))
    expect(input.params.byteLength).toBe(0)
  }
  reply(id: number, result: Float64Array = new Float64Array([id])) {
    this.onmessage({ data: { id, result } })
  }
}

function fixture() {
  const workers: Endpoint[] = []
  const pool = createJobs(() => {
    const worker = new Endpoint()
    workers.push(worker)
    return worker as unknown as Worker
  })
  return { pool, workers }
}

const aborted = { name: 'AbortError' }

it('isolates domain FIFOs and snapshots queued fields and views before transfer', async () => {
  const { pool, workers } = fixture()
  const params = new Float64Array([0, 12, -0, 34]).subarray(1, 3)
  const input = { ...job(2), params }
  const jobs = [pool.submit(job(1)), pool.submit(input), pool.submit(job(3, { domain: 'stars' }))]
  input.key = 'changed'
  params.fill(9)
  expect(pool.stats()).toMatchObject({ running: 2, queued: 1 })
  workers[1]!.reply(3)
  workers[0]!.reply(1)
  expect(workers[0]!.sent[1]).toEqual(job(2, { params: new Float64Array([12, -0]) }))
  workers[0]!.reply(2)
  expect((await Promise.all(jobs)).map((view) => view[0])).toEqual([1, 2, 3])
  expect([...params]).toEqual([9, 9])
  expect(pool.stats()).toMatchObject({ completed: 3, running: 0, queued: 0 })
  pool.dispose()
})

it('reserves aliases across domains through cancellation until writer acknowledgement', async () => {
  const { pool, workers } = fixture()
  const shared = new SharedArrayBuffer(16)
  const alias = job(2, { shared: structuredClone(shared), domain: 'stars' })
  const abort = new AbortController()
  const task = pool.submit(job(1, { shared }), abort.signal)
  await expect(pool.submit(alias)).rejects.toThrow('busy')
  abort.abort()
  await expect(task).rejects.toMatchObject(aborted)
  await expect(pool.submit(alias)).rejects.toThrow('busy')
  const header = new Int32Array(shared, 0, 2)
  expect(Atomics.load(header, 0)).toBe(0)
  Atomics.store(header, 0, 1)
  workers[0]!.reply(1, new Float64Array(shared, 8))
  await expect(pool.submit(alias)).rejects.toThrow('reset')
  Atomics.store(header, 0, 0)
  const second = pool.submit(alias)
  const result = new Float64Array(workers[1]!.sent[0]!.shared!, 8)
  result[0] = 42
  Atomics.store(header, 0, 1)
  workers[1]!.reply(2, result)
  const received = await second
  expect(received.buffer).toBe(alias.shared)
  expect(received[0]).toBe(42)
  expect(pool.stats()).toMatchObject({ completed: 1, cancelled: 1 })
  pool.dispose()
})

it('removes queued requests immediately and never posts aborted work', async () => {
  const { pool, workers } = fixture()
  const abort = new AbortController()
  const shared = new SharedArrayBuffer(16)
  const first = pool.submit(job(0))
  const queued = pool.submit(job(1, { shared }), abort.signal)
  await expect(pool.submit(job(2, { shared }))).rejects.toThrow('busy')
  abort.abort()
  await expect(queued).rejects.toMatchObject(aborted)
  await expect(pool.submit(job(3), abort.signal)).rejects.toMatchObject(aborted)
  const retry = pool.submit(job(4, { shared }))
  workers[0]!.reply(0)
  await first
  expect(workers[0]!.sent.map(({ id }) => id)).toEqual([0, 4])
  workers[0]!.reply(4, new Float64Array(shared, 8))
  await expect(retry).rejects.toThrow('ready')
  expect([...new Int32Array(shared)]).toEqual([0, 0, 0, 0])
  pool.dispose()
})

it.each(['error', 'messageerror', 'wrong ID', 'wrong view', 'stalled abort'])(
  'replaces failed workers and ignores stale callbacks after %s',
  async (fault) => {
    vi.useFakeTimers()
    const { pool, workers } = fixture()
    const controller = new AbortController()
    const first = pool.submit(job(1), controller.signal)
    const second = pool.submit(job(2))
    const worker = workers[0]!
    const stale = worker.onmessage
    if (fault === 'error') worker.onerror({ message: 'error', preventDefault() {} })
    if (fault === 'messageerror') worker.onmessageerror()
    if (fault === 'wrong ID') worker.reply(0)
    if (fault === 'wrong view') worker.onmessage({ data: { id: 1, result: new Float32Array(2) } })
    if (fault === 'stalled abort') {
      controller.abort()
      vi.advanceTimersByTime(1000)
    }
    await expect(first).rejects.toThrow()
    expect(worker.terminate).toHaveBeenCalledOnce()
    stale({ data: { id: 2, result: new Float64Array([0]) } })
    workers[1]!.reply(2)
    expect((await second)[0]).toBe(2)
    pool.dispose()
  },
)

it('recovers from creation, posting and handler errors and works without SAB', async () => {
  vi.stubGlobal('SharedArrayBuffer', undefined)
  const worker = new Endpoint()
  const factory = vi.fn(() => worker as unknown as Worker)
  factory.mockImplementationOnce(() => {
    throw new Error('creation')
  })
  factory.mockImplementationOnce(
    () =>
      ({
        terminate() {},
        postMessage() {
          throw new Error('posting')
        },
      }) as unknown as Worker,
  )
  const pool = createJobs(factory)
  await expect(pool.submit(job(0))).rejects.toThrow('creation')
  await expect(pool.submit(job(1))).rejects.toThrow('posting')
  const failed = pool.submit(job(2))
  worker.onmessage({ data: { id: 2, error: 'handler' } })
  await expect(failed).rejects.toThrow('handler')
  const ok = pool.submit(job(3))
  worker.reply(3)
  expect((await ok)[0]).toBe(3)
  expect(factory).toHaveBeenCalledTimes(3)
  expect(pool.stats().failed).toBe(3)
  pool.dispose()
})

it('bounds both domains, drains and detaches listeners on idempotent disposal', async () => {
  vi.useFakeTimers()
  const { pool, workers } = fixture()
  const pending = []
  const abort = new AbortController()
  const remove = vi.spyOn(abort.signal, 'removeEventListener')
  for (const domain of ['stars', 'terrain'] as const) {
    for (let id = 0; id <= 32; id++)
      pending.push(pool.submit(job(id, { domain }), id === 1 ? abort.signal : undefined))
    await expect(pool.submit(job(33, { domain }))).rejects.toThrow('full')
  }
  expect(pool.stats()).toMatchObject({ running: 2, queued: 64, overflow: 2 })
  pool.dispose()
  pool.dispose()
  for (const task of pending) await expect(task).rejects.toMatchObject(aborted)
  expect(remove).toHaveBeenCalledTimes(2)
  for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  expect(pool.stats()).toMatchObject({ running: 0, queued: 0, cancelled: 66 })
  await expect(pool.submit(job(99))).rejects.toMatchObject(aborted)
})

it('rejects incorrect headers and seeds before starting workers', async () => {
  const { pool, workers } = fixture()
  for (const size of [4, 9, 12]) {
    await expect(pool.submit(job(1, { shared: new SharedArrayBuffer(size) }))).rejects.toThrow(
      RangeError,
    )
  }
  for (const seed of [NaN, -1, 0.5, 2 ** 32])
    await expect(pool.submit(job(1, { seed }))).rejects.toThrow(RangeError)
  expect(workers).toHaveLength(0)
  pool.dispose()
})
