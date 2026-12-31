import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { ConnectionError } from '../src/core/stall'
import { connect, type Live, type Publication } from '../tools/flight/flying-return'
import { visualEntry } from '../tools/flight/ready-receiver/entry'
import { coast } from '../tools/flight/return-coast/terrain'

// Only the network matters here. The flight owner has its own tests.
vi.mock('../tools/flight/flying-return/owner', () => ({
  own: () => ({ current: () => true }),
}))
vi.mock('../tools/flight/orbital-descent/receiver.mjs', () => ({ pair: vi.fn() }))

const origin = 'https://flight.test'
const parts = 8
type Plan = 'steady' | 'silent' | 'stops'
let plan: (path: string) => Plan
let gap = 0
let cancelled: string[]

// Eight parts per file, one every `gap` milliseconds of fake time.
function serve() {
  const queue: (() => void)[] = []
  const request = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const { pathname } = new URL(input, origin)
    const signal = init?.signal
    const mode = plan(pathname)
    if (mode === 'silent')
      return new Promise<Response>((_, reject) =>
        signal!.addEventListener('abort', () => {
          cancelled.push(pathname)
          reject(new DOMException('Aborted', 'AbortError'))
        }),
      )
    const file = readFileSync('public' + pathname)
    const size = Math.ceil(file.length / parts)
    let sent = 0
    let ended = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        signal?.addEventListener('abort', () => {
          if (ended) return
          ended = true
          cancelled.push(pathname)
          controller.error(new DOMException('Aborted', 'AbortError'))
        })
        const step = () => {
          if (ended) return
          if (mode === 'stops' && sent === parts / 2) return
          controller.enqueue(new Uint8Array(file.subarray(sent * size, ++sent * size)))
          if (sent === parts) {
            ended = true
            controller.close()
          } else queue.push(step)
        }
        queue.push(step)
      },
      cancel() {
        if (ended) return
        ended = true
        cancelled.push(pathname)
      },
    })
    const response = new Response(body)
    return Object.defineProperty(response, 'url', { value: origin + pathname })
  })
  vi.stubGlobal('fetch', request)
  // One shared link delivers one part at a time, in the order requested.
  const link = setInterval(() => queue.shift()?.(), gap)
  return { request, stop: () => clearInterval(link) }
}

async function pass(ms: number) {
  for (let t = 0; t < ms; t += 1000) await vi.advanceTimersByTimeAsync(1000)
}

// The star hold imports this for real, outside the fake clock.
beforeAll(() => import('../src/universe/catalogue').then(() => {}))
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('location', { origin })
  cancelled = []
  plan = () => 'steady'
  gap = 5000
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function assets() {
  const root = connect({} as Live, 8192)
  const request = new AbortController()
  const owner = new AbortController()
  const outcome = vi.fn()
  const job = root.checkAssets({} as Publication, request.signal, owner.signal).then(
    () => outcome('ready'),
    (error: unknown) => outcome(error),
  )
  return { request, outcome, job }
}

it('waits for return maps that arrive slowly over one shared connection', async () => {
  const { stop } = serve()
  const { outcome, job } = assets()
  // Four files of eight parts take 160 seconds. Each file waits 15 to 20
  // seconds between its own parts.
  await pass(150_000)
  expect(outcome).not.toHaveBeenCalled()
  await pass(20_000)
  await job
  stop()
  expect(outcome).toHaveBeenCalledExactlyOnceWith('ready')
  expect(cancelled).toEqual([])
  expect(vi.getTimerCount()).toBe(0)
})

it('does not expire files that a server sends one after another', async () => {
  const { stop } = serve()
  // Nothing but the day map moves for its first 40 seconds.
  const steps: string[] = []
  const send = vi.mocked(fetch).getMockImplementation()!
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const path = new URL(input as string | URL, origin).pathname
    steps.push(path)
    if (!path.includes('day')) {
      await new Promise((resolve) => setTimeout(resolve, 41_000))
      init?.signal?.throwIfAborted()
    }
    return send(input, init)
  })
  const { outcome, job } = assets()
  // The last part arrives at 160 seconds. Checking its hash takes real time,
  // so stop before the fake clock reaches the 20 second limit after it.
  await pass(170_000)
  await job
  stop()
  expect(steps).toHaveLength(4)
  expect(outcome).toHaveBeenCalledExactlyOnceWith('ready')
})

it.each(['silent', 'stops'] as const)(
  'blames the connection and releases every file when one is %s',
  async (mode) => {
    gap = 100
    plan = (path) => (path.includes('day') ? mode : 'steady')
    const { stop } = serve()
    const { outcome, job } = assets()
    // The other files finish in four seconds. Allow 20 more in silence.
    await pass(19_000)
    expect(outcome).not.toHaveBeenCalled()
    await pass(6_000)
    await job
    stop()
    expect(outcome).toHaveBeenCalledExactlyOnceWith(expect.any(ConnectionError))
    expect(cancelled).toEqual(['/worlds/earth/day-8192.webp'])
    expect(vi.getTimerCount()).toBe(0)
  },
)

it('cancels every map at once', async () => {
  const { stop } = serve()
  const { request, outcome, job } = assets()
  await pass(12_000)
  request.abort()
  await vi.advanceTimersByTimeAsync(0)
  await job
  stop()
  expect(outcome).toHaveBeenCalledOnce()
  expect(new Set(cancelled).size).toBe(4)
  expect(vi.getTimerCount()).toBe(0)
})

it('accepts slow terrain and reports a stalled one as a connection problem', async () => {
  const { stop } = serve()
  const live = new AbortController().signal
  const slow = coast().prepare({}, live, live)
  await pass(41_000)
  await expect(slow).resolves.toBeInstanceOf(ReadableStream)
  stop()
  plan = () => 'stops'
  const again = serve()
  const stalled = expect(coast().prepare({}, live, live)).rejects.toBeInstanceOf(ConnectionError)
  await pass(50_000)
  await stalled
  again.stop()
  expect(vi.getTimerCount()).toBe(0)
})

function entry() {
  const progress: (() => void)[] = []
  const finish: (() => void)[] = []
  const signals: AbortSignal[] = []
  let settle!: { resolve: (entry: { mountReturn: () => void }) => void; reject: () => void }
  const load = vi.fn(
    () =>
      new Promise<{ mountReturn: () => void }>((resolve, reject) => {
        settle = { resolve, reject: () => reject(Error('import')) }
      }),
  )
  const view = visualEntry(load, (signal, arrived) => {
    signals.push(signal)
    progress.push(arrived)
    return new Promise((resolve) => finish.push(resolve))
  })
  return { view, load, progress, finish, signals, settle: () => settle }
}

it('waits for a slow landing library, then keeps it for a retry', async () => {
  const { view, load, progress, finish, signals, settle } = entry()
  const cancel = new AbortController()
  const first = view.check(cancel.signal)
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(20_000)
    progress[0]!()
  }
  finish[0]!()
  // A browser that kept no copy needs about as long again for the import.
  await vi.advanceTimersByTimeAsync(110_000)
  expect(load).toHaveBeenCalledOnce()
  expect(signals[0]!.aborted).toBe(false)
  cancel.abort()
  await expect(first).resolves.toBe(false)
  const second = view.check(new AbortController().signal)
  settle().resolve({ mountReturn: vi.fn() })
  await expect(second).resolves.toBe(true)
  expect(progress).toHaveLength(1)
  expect(load).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('starts a stalled or cancelled library again on the next attempt', async () => {
  const { view, load, signals, finish, settle } = entry()
  const stalled = expect(view.check(new AbortController().signal)).rejects.toBeInstanceOf(
    ConnectionError,
  )
  await vi.advanceTimersByTimeAsync(25_000)
  await stalled
  expect(signals[0]!.aborted).toBe(true)
  const cancel = new AbortController()
  const cancelledCheck = view.check(cancel.signal)
  cancel.abort()
  // The next request must not wait for the cancelled one to unwind.
  const last = view.check(new AbortController().signal)
  await expect(cancelledCheck).resolves.toBe(false)
  expect(signals[1]!.aborted).toBe(true)
  expect(signals).toHaveLength(3)
  finish[2]!()
  await vi.advanceTimersByTimeAsync(0)
  settle().resolve({ mountReturn: vi.fn() })
  await expect(last).resolves.toBe(true)
  expect(load).toHaveBeenCalledOnce()
  expect(view.failed()).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it('offers a fresh page once the browser has held a silent import twice', async () => {
  const { view, finish } = entry()
  const check = () => view.check(new AbortController().signal)
  const first = expect(check()).rejects.toBeInstanceOf(ConnectionError)
  finish[0]!()
  await vi.advanceTimersByTimeAsync(25_000)
  await first
  expect(view.failed()).toBe(false)
  const second = check()
  await vi.advanceTimersByTimeAsync(25_000)
  await expect(second).resolves.toBe(false)
  expect(view.failed()).toBe(true)
})
