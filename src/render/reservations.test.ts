import { expect, test } from 'vitest'
import { limits } from '../core/runtime/residency'
import { createReservations } from './reservations'
import { backingSize, targetSamples } from './admission'

function book(ledger: ReturnType<typeof createReservations>, preset: keyof typeof limits) {
  const result = ledger.reserve(preset)
  if (!result.ok) throw Error(result.reason)
  const t = result.ticket
  t.bind()
  return t
}
test.each(['low', 'medium', 'high', 'ultra'] as const)(
  'combined %s ceilings survive resize, adoption, rollback and asynchronous retirement',
  async (preset) => {
    const ledger = createReservations(),
      source = book(ledger, preset)
    const { geometry, texture, target, total } = limits[preset]
    source.measure(source.texture, source.geometry, source.target)
    source.presented(true)
    expect(source.adopt().ok).toBe(true)
    const candidate = book(ledger, preset)
    expect(source.writable()).toBe(false)
    expect(candidate.preview).toBe(true)
    expect(ledger.stats().charged).toEqual({ geometry, texture, target, total })
    expect(ledger.reserve(preset)).toMatchObject({
      ok: false,
      reason: expect.any(String),
      alternative: expect.any(String),
    })
    expect(() => candidate.bind()).toThrow()
    candidate.cancel()
    expect(ledger.stats().devices).toBe(2)
    expect(() => candidate.measure(candidate.texture + 1, 0, 0)).toThrow()
    expect(() => candidate.measure(0, candidate.geometry + 1, 0)).toThrow()
    expect(() => candidate.resized(candidate.target + 1)).toThrow()
    candidate.presented(true)
    candidate.resized(candidate.target)
    expect(candidate.adopt().ok).toBe(false)
    candidate.retire(Promise.resolve())
    expect(ledger.stats().charged.total).toEqual(total)
    await candidate.done
    expect(source.writable()).toBe(true)
    expect(candidate.adopt().ok).toBe(false)
    const retry = book(ledger, preset)
    retry.measure(retry.texture, retry.geometry, retry.target)
    retry.presented(true)
    expect(retry.adopt().ok).toBe(true)
    expect(retry.adopt().ok).toBe(false)
    expect(retry.promote().ok).toBe(false)
    let finish!: () => void
    source.retire(
      new Promise((r) => {
        finish = r
      }),
    )
    expect(ledger.stats().retiring).toBe(1)
    expect(retry.promote().ok).toBe(false)
    expect(ledger.reserve(preset).ok).toBe(false)
    finish()
    await source.done
    expect(retry.promote().ok).toBe(true)
    expect(retry.preview).toBe(false)
    retry.retire(Promise.resolve())
    await retry.done
    expect(ledger.stats()).toMatchObject({
      devices: 0,
      charged: { total: 0 },
      measured: { total: 0 },
      peak: { total },
    })
  },
)
test.each([
  ['high', 'low'],
  ['low', 'high'],
] as const)('keep %s charges until %s promotion', async (a, b) => {
  const ledger = createReservations()
  const active = book(ledger, a)
  active.presented(true)
  active.adopt()
  const next = book(ledger, b)
  expect(next.upload).toBe(limits.low.upload)
  expect(ledger.stats().charged.total).toBe(limits[a].total)
  next.presented(true)
  expect(next.adopt().ok).toBe(true)
  active.retire(Promise.resolve())
  await active.done
  expect(next.promote().ok).toBe(true)
  expect(next.upload).toBe(limits[b].upload)
  expect(ledger.stats().charged.total).toBeLessThan(limits[b].total)
})
test('abandoned tickets and frozen sources cannot allocate or adopt', async () => {
  const root = createReservations(),
    result = root.reserve('low')
  if (!result.ok) throw Error(result.reason)
  result.ticket.cancel()
  await result.ticket.done
  expect(() => result.ticket.bind()).toThrow()
  const source = book(root, 'low')
  expect(root.reserve('low').ok).toBe(false)
  source.presented(true)
  source.adopt()
  book(root, 'high')
  expect(() => source.resized(100)).toThrow()
  expect(source.adopt().ok).toBe(false)
})
test('oversized and rotated output fits with room for a second canvas', () => {
  const t = book(createReservations(), 'low')
  for (const [w, h] of [
    [5000, 5000],
    [800, 4500],
    [4500, 800],
    [1920, 1080],
  ] as const) {
    const s = backingSize(w, h, 1, 8192, t.preset, t.target)
    const samples = targetSamples(t.preset, s.width, s.height, 4, t.target)
    const cost = (16 + samples * 12) * s.width * s.height + 512 * 512 * 8
    t.resized(cost)
    expect(cost).toBeLessThanOrEqual(t.target)
    if (w === 1920) expect(s.width).toBe(1920)
  }
})
test('holds High through an in-place downgrade and denies a second device until the compact world fits', () => {
  const ledger = createReservations()
  const t = book(ledger, 'high')
  t.measure(229000000, 4000000, 60000000)
  t.presented(true)
  t.adopt()
  t.configure('low')
  expect(t.upload).toBe(limits.low.upload)
  expect(t.target).toBeLessThan(limits.low.target)
  t.measure(290805082, 5000000, 12000000)
  expect(ledger.reserve('low')).toMatchObject({
    ok: false,
    reason: expect.stringContaining('preset'),
  })
  t.measure(67108867, 3000000, 12000000)
  expect(ledger.reserve('low').ok).toBe(true)
  expect(ledger.stats().charged.total).toBe(limits.low.total)
})
test('a prepared preview cannot commit after its source is lost', async () => {
  const ledger = createReservations()
  const old = book(ledger, 'high')
  old.presented(true)
  old.adopt()
  const preview = book(ledger, 'high')
  preview.presented(true)
  old.retire(Promise.resolve())
  await old.done
  expect(preview.adopt().ok).toBe(false)
  expect(preview.promote().ok).toBe(false)
})
test('failed disposal retains the full reservation and reports a failed fence', async () => {
  const root = createReservations()
  const t = book(root, 'low')
  t.retire(Promise.reject(new Error('lost fence')))
  await expect(t.done).rejects.toThrow('retirement')
  expect(root.reserve('low').ok).toBe(false)
  expect(root.stats().retiring).toBe(1)
})
