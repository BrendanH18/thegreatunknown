import { expect, it, vi } from 'vitest'
import { solarSystem } from '../../universe'
import { createSkyQueue, tableBytes } from './queue'
import { diffuseTable, directTable, profile, rowDiffuse } from './tables'

const body = (id = 'earth') => ({ ...solarSystem().bodies.find((b) => b.id === id)! })
for (const id of ['earth', 'mars', 'titan'])
  it(id + ' reuses chord data without changing either diffuse pass', () => {
    const p = profile(body(id)),
      direct = directTable(p)
    const first = diffuseTable(p, direct)
    const optimized = rowDiffuse(p, direct)
    expect(optimized.every((v, i) => Object.is(v, first[i]))).toBe(true)
    const final = diffuseTable(p, direct, first)
    expect(rowDiffuse(p, direct, optimized).every((v, i) => Object.is(v, final[i]))).toBe(true)
  })

function fake() {
  const workers: Worker[] = []
  const queue = createSkyQueue(() => {
    const worker = { terminate: vi.fn(), postMessage: vi.fn() } as unknown as Worker
    workers.push(worker)
    return worker
  })
  const last = () => workers.at(-1)!
  const reply = (id = 'earth') =>
    new MessageEvent('message', {
      data: {
        key: JSON.stringify(profile(body(id))),
        direct: new Uint16Array(192 * 96 * 4).fill(1, 0, 1),
        diffuse: new Uint16Array(64 * 32 * 4).fill(1, 0, 1),
      },
    })
  const deliver = (event = reply()) => last().onmessage!(event)
  const load = (warm = async () => {}) => queue.replace(body(), undefined, warm)
  return { workers, queue, last, reply, deliver, load }
}

it('rejects late messages and profile changes before staging', async () => {
  const { queue, load, last, reply, deliver } = fake()
  const first = load()
  const worker = last(),
    late = worker.onmessage!
  const next = load()
  late.call(worker, reply())
  expect(worker.terminate).toHaveBeenCalledOnce()
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  deliver(reply('mars'))
  await expect(next).rejects.toThrow(/Invalid/)
  const changed = body()
  const job = queue.replace(changed, undefined, async () => {})
  changed.radius++
  deliver()
  await expect(job).rejects.toThrow(/Stale/)
  expect(queue.current()).toBeUndefined()
  await queue.dispose()
})

it('reserves at most two pairs until the last hidden compile drains', async () => {
  const { workers, queue, load, deliver, last } = fake()
  const first = load()
  deliver()
  const active = await first
  let resume!: () => void
  const held = new Promise<void>((resolve) => {
    resume = resolve
  })
  let entered!: () => void
  const ready = new Promise<void>((resolve) => {
    entered = resolve
  })
  const second = load(async () => {
    entered()
    await held
  })
  deliver()
  await ready
  expect(queue.stats().bytes).toBe(tableBytes * 2)
  const third = load(),
    fourth = load()
  expect(workers.length).toBe(2)
  expect(queue.current()).toBe(active)
  await expect(third).rejects.toMatchObject({ name: 'AbortError' })
  resume()
  await expect(second).rejects.toMatchObject({ name: 'AbortError' })
  expect(workers.length).toBe(3)
  deliver()
  expect(await fourth).toBe(queue.current())
  expect(active.stats().textureBytes).toBe(0)
  const final = load()
  const worker = last()
  await queue.dispose()
  await expect(final).rejects.toMatchObject({ name: 'AbortError' })
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(queue.stats()).toMatchObject({
    bytes: 0,
    peakBytes: 2 * tableBytes,
    staged: false,
    working: false,
  })
  await expect(load()).rejects.toThrow(/closed/)
})

it('drains cancelled staging even if its replacement also gets cancelled', async () => {
  const { queue, load, deliver, workers } = fake()
  let resume!: () => void
  const held = new Promise<void>((resolve) => {
    resume = resolve
  })
  let entered!: () => void
  const ready = new Promise<void>((resolve) => {
    entered = resolve
  })
  const pending = load(async () => {
    entered()
    await held
  })
  deliver()
  await ready
  const controller = new AbortController()
  const waiting = queue.replace(body(), undefined, async () => {}, controller.signal)
  controller.abort()
  await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
  const closed = queue.dispose()
  expect(queue.stats()).toMatchObject({ bytes: tableBytes, staged: true, closed: true })
  expect(workers).toHaveLength(1)
  resume()
  await closed
  expect(queue.stats()).toMatchObject({ bytes: 0, staged: false })
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})

it('retains the live object on build, transport and warm failure', async () => {
  const { queue, load, last, deliver, reply } = fake()
  const first = load()
  deliver()
  const active = await first
  const failed = load()
  last().onerror!({ preventDefault() {}, message: 'failed' } as ErrorEvent)
  await expect(failed).rejects.toThrow('failed')
  const unreadable = load()
  last().onmessageerror!(reply())
  await expect(unreadable).rejects.toThrow(/Unreadable/)
  const bad = load(),
    packet = reply()
  packet.data.direct[8] = 0x7e00
  deliver(packet)
  await expect(bad).rejects.toThrow(/Invalid/)
  const warm = load(async () => {
    throw Error('upload')
  })
  deliver()
  await expect(warm).rejects.toThrow('upload')
  expect(queue.current()).toBe(active)
  expect(queue.stats().bytes).toBe(tableBytes)
  await queue.dispose()
  await queue.dispose()
  expect(active.stats().textureBytes).toBe(0)
})

it('times out a lost worker and handles a blocked constructor', async () => {
  const { queue, load, last } = fake()
  vi.useFakeTimers()
  try {
    const task = load()
    vi.advanceTimersByTime(10000)
    await expect(task).rejects.toThrow(/timeout/)
    expect(last().terminate).toHaveBeenCalledOnce()
    await queue.dispose()
  } finally {
    vi.useRealTimers()
  }
  const blocked = createSkyQueue(() => {
    throw Error('blocked')
  })
  await expect(blocked.replace(body(), undefined, async () => {})).rejects.toThrow('blocked')
  expect(blocked.stats().working).toBe(false)
})
