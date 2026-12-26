import { expect, test, vi } from 'vitest'
import { patchBytes, preparePatch } from '../planet/ground/contact'
import { createContactWorker } from './contactWorker'
import { snapshot, type Command, type ContactSite, type Reply } from './contactWorkerProtocol'

const site: ContactSite = {
  body: 'trial',
  generation: 1,
  kind: 'ice',
  radius: 1e6,
  seed: 0xffffffff,
  axis: { x: 0, y: 0, z: -1 },
}

function fake() {
  const messages: Command[] = []
  const instance = {
    postMessage: (c: Command) => messages.push(c),
    terminate: vi.fn(),
    onmessage: null as ((e: { data: Reply }) => void) | null,
    onmessageerror: null as ((e: Event) => void) | null,
  }
  return {
    start: () => instance as unknown as Worker,
    instance,
    messages,
    emit: (data: Reply) => instance.onmessage?.({ data }),
  }
}
function built() {
  const job = preparePatch(site.kind, site.radius, site.seed, site.axis)
  let patch
  do patch = job.advance(128)
  while (!patch)
  return patch
}

test('strict scalar domain before allocation including finite numeric axes', () => {
  const start = vi.fn(() => {
    throw Error()
  })
  const q = createContactWorker(start)
  for (const invalid of [
    { body: '' },
    { body: ' ' },
    { body: 'a'.repeat(129) },
    { kind: 'gas' },
    { generation: 0 },
    { generation: 1.2 },
    { generation: Number.MAX_SAFE_INTEGER + 1 },
    { seed: -1 },
    { seed: NaN },
    { seed: 2 ** 32 },
    { seed: 0.25 },
    { radius: '1000000' },
    { radius: 1e6 - 1 },
    { radius: 1e7 + 1 },
    { radius: Infinity },
    ...[NaN, Infinity, '1', null, 0, 1 + 2e-12].map((x) => ({ axis: { x, y: 0, z: 0 } })),
  ])
    expect(() => q.request({ ...site, ...invalid } as ContactSite)).toThrow()
  expect(start).not.toHaveBeenCalled()
  expect(snapshot({ ...site, body: 'a'.repeat(128) }).body).toHaveLength(128)
  expect(snapshot({ ...site, radius: 1e7, axis: { x: 1 + 5e-13, y: 0, z: 0 } }).axis.x).toBe(
    1 + 5e-13,
  )
  q.dispose()
})

test('cancel crossing a transfer waits for detach and admits just the newest request', async () => {
  const { start, emit, messages } = fake()
  const q = createContactWorker(start)
  const patch = built()
  const first = q.request(site)
  emit({ type: 'mesh', site, id: 1, patch, elapsed: 100 })
  expect(first.take(site)).toBeNull()
  const batch = Array.from({ length: 100 }, () => q.request(site))
  expect(await first.done).toBe('cancelled')
  expect(await Promise.all(batch.slice(0, -1).map((t) => t.done))).toEqual(
    Array(99).fill('cancelled'),
  )
  expect(messages.map((m) => m.type)).toEqual(['build', 'cancel'])
  expect(q.stats()).toMatchObject({ queued: true, reservedBytes: patchBytes })
  emit({ type: 'released', id: 1, remainingBytes: 0 })
  expect(messages.at(-1)?.id).toBe(101)
  first.cancel()
  emit({ type: 'failed', id: 1 })
  const newest = structuredClone(patch)
  emit({ type: 'mesh', site, id: 101, patch: newest, elapsed: 12 })
  emit({ type: 'released', id: 101, remainingBytes: 0 })
  const last = batch.at(-1)!
  expect(await last.done).toBe('ready')
  expect(first.take(site)).toBeNull()
  expect(last.take(site)).toBe(newest)
  expect(last.take(site)).toBeNull()
  expect(q.stats()).toMatchObject({ failed: 0, reservedBytes: 0, drained: 1, taken: 1 })
  q.dispose()
})

test('reject mismatched ready site, incomplete buffers, wrong echo and retained transfers', async () => {
  const { start, emit } = fake()
  const q = createContactWorker(start)
  const patch = built()
  let id = 0
  for (const change of [
    { body: 'other' },
    { kind: 'rocky' as const },
    { generation: 2 },
    { radius: 1e7 },
    { seed: 1 },
    { axis: { x: -0, y: 0, z: -1 } },
  ]) {
    const t = q.request(site)
    emit({ type: 'mesh', site, id: ++id, patch, elapsed: 0 })
    emit({ type: 'released', id, remainingBytes: 0 })
    expect(await t.done).toBe('ready')
    expect(t.take({ ...site, ...change })).toBeNull()
    expect(t.take(site)).toBeNull()
  }
  for (const { remainingBytes = 0, ...options } of [
    { site: { ...site, body: 'wrong' } },
    { patch: { ...patch, excluded: new Uint8Array(1) } },
    { patch: { ...patch, vertices: new Float32Array(patch.vertices.length + 1).subarray(1) } },
    { elapsed: NaN },
    { remainingBytes: 1 },
  ]) {
    const t = q.request(site)
    emit({ type: 'mesh', site, id: ++id, patch, elapsed: 0, ...options })
    emit({ type: 'released', id, remainingBytes })
    expect(await t.done).toBe('failed')
    expect(t.take(site)).toBeNull()
  }
  q.dispose()
})

test('a mismatched poll invalidates work, and only the latest request survives a failed drain', async () => {
  const first = fake(),
    second = fake()
  const q = createContactWorker(
    vi.fn().mockImplementationOnce(first.start).mockImplementation(second.start),
  )
  const old = q.request(site)
  const current = { ...site, generation: 2 }
  expect(old.take(current)).toBeNull()
  expect(await old.done).toBe('cancelled')
  const fresh = q.request(current)
  first.emit({ type: 'failed', id: 1 })
  expect(second.messages).toEqual([{ type: 'build', id: 2, site: current }])
  second.emit({ type: 'mesh', site: current, id: 2, patch: built(), elapsed: 100 })
  second.emit({ type: 'released', id: 2, remainingBytes: 0 })
  expect(await fresh.done).toBe('ready')
  expect(old.take(site)).toBeNull()
  second.instance.onmessageerror!(new Event('messageerror'))
  expect(fresh.take(current)).toBeNull()
  expect(q.stats()).toMatchObject({ workers: 2, reservedBytes: 0, failed: 2 })
  q.dispose()
})

test('startup, timeout and detached events release the reservation and permit explicit retry', async () => {
  vi.useFakeTimers()
  const a = fake(),
    b = fake()
  const q = createContactWorker(
    vi
      .fn()
      .mockImplementationOnce(() => {
        throw Error('unavailable')
      })
      .mockImplementationOnce(a.start)
      .mockImplementation(b.start),
  )
  try {
    expect(await q.request(site).done).toBe('failed')
    const stalled = q.request(site)
    const late = a.instance.onmessage!
    vi.advanceTimersByTime(10001)
    expect(await stalled.done).toBe('failed')
    expect(a.instance.terminate).toHaveBeenCalledOnce()
    const next = q.request(site)
    late({ data: { type: 'failed', id: 3 } })
    expect(q.stats().running).toBe(true)
    b.instance.onmessageerror!(new Event('messageerror'))
    expect(await next.done).toBe('failed')
    expect(q.stats()).toMatchObject({ failed: 3, reservedBytes: 0 })
  } finally {
    q.dispose()
    vi.useRealTimers()
  }
})
