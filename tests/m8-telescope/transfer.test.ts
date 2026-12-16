import { afterEach, expect, test, vi } from 'vitest'
import { readExact } from '../../src/core/images/encoded'
import { discTransfer, rayTransfer } from '../../src/observatory/holeTransfer'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function stalled() {
  const cancel = vi.fn()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(16))
    },
    cancel,
  })
  return { stream, cancel }
}

test('a cancelled reader releases its lock even while waiting for EOF at exact length', async () => {
  const { stream, cancel } = stalled()
  const owner = new AbortController()
  const remove = vi.spyOn(owner.signal, 'removeEventListener')
  const reading = readExact(stream, 16, owner.signal)
  await Promise.resolve()
  expect(stream.locked).toBe(true)
  owner.abort()
  await expect(reading).rejects.toBe(owner.signal.reason)
  expect(cancel).toHaveBeenCalledExactlyOnceWith(owner.signal.reason)
  expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
  expect(stream.locked).toBe(false)
})

test('a pre-cancelled read discards the body and a completed one drops its listener', async () => {
  const { stream, cancel } = stalled()
  const owner = new AbortController()
  const remove = vi.spyOn(owner.signal, 'removeEventListener')
  const body = new Response(new Uint8Array([42])).body!
  await expect(readExact(body, 1, owner.signal)).resolves.toEqual(new Uint8Array([42]))
  expect(body.locked).toBe(false)
  expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
  owner.abort()
  await expect(readExact(stream, 16, owner.signal)).rejects.toBe(owner.signal.reason)
  expect(cancel).toHaveBeenCalledOnce()
  expect(stream.locked).toBe(false)
})

test('a pending fetch expires, a retry succeeds and the late original is discarded', async () => {
  vi.useFakeTimers()
  const owner = new AbortController()
  let release!: (response: Response) => void
  const held = new Promise<Response>((resolve) => {
    release = resolve
  })
  const fetch = vi.fn<typeof globalThis.fetch>(() => held)
  vi.stubGlobal('fetch', fetch)
  const failure = expect(rayTransfer(owner.signal)).rejects.toMatchObject({ name: 'TimeoutError' })
  const request = fetch.mock.calls[0]![1]!.signal!
  await vi.advanceTimersByTimeAsync(15000)
  await failure
  expect(request.aborted).toBe(true)
  expect(owner.signal.aborted).toBe(false)
  fetch.mockResolvedValueOnce(new Response(new Uint8Array(2113536)))
  await expect(rayTransfer(owner.signal)).resolves.toHaveLength(2048 * 258)
  const { stream, cancel } = stalled()
  release(new Response(stream))
  await Promise.resolve()
  expect(cancel).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

test('body deadlines cancel the source, with fallback only for optional colour', async () => {
  vi.useFakeTimers()
  const lifetime = new AbortController().signal
  for (const required of [true, false]) {
    const { stream, cancel } = stalled()
    vi.stubGlobal('fetch', async () => new Response(stream))
    const result = required
      ? expect(rayTransfer(lifetime)).rejects.toMatchObject({ name: 'TimeoutError' })
      : expect(discTransfer(lifetime)).resolves.toBeUndefined()
    await Promise.resolve()
    expect(stream.locked).toBe(true)
    await vi.advanceTimersByTimeAsync(required ? 15000 : 8000)
    await result
    expect(cancel).toHaveBeenCalledOnce()
    expect(stream.locked).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  }
})

test('Close aborts a pending acquisition immediately and clears its deadline', async () => {
  vi.useFakeTimers()
  const owner = new AbortController()
  const fetch = vi.fn<typeof globalThis.fetch>(() => new Promise<Response>(() => {}))
  vi.stubGlobal('fetch', fetch)
  const pending = rayTransfer(owner.signal)
  owner.abort()
  await expect(pending).rejects.toBe(owner.signal.reason)
  expect(fetch.mock.calls[0]![1]!.signal!.aborted).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
