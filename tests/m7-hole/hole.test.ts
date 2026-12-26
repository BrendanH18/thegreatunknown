import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { createRandom } from '../../src/core'
import { targets, type ObservationContext } from '../../src/observatory/contracts'
import { framing, open } from '../../src/observatory/hole'
import { discTransfer } from '../../src/observatory/holeTransfer'
import { createVoyage } from '../../src/universe'
import { limit } from '../../src/universe/deflection'
import { createObservationIndex } from '../../src/universe/observationIndex'
import { starsJob } from '../../src/universe/stars.worker'

afterEach(() => vi.unstubAllGlobals())

test('pan and magnification stay inside the finite-distance transfer on every corner', () => {
  const frame = framing(0.00017)
  for (const aspect of [390 / 844, 1, 16 / 9, 64, 1 / 64]) {
    const aim = { x: 0, y: 0, zoom: 1, seconds: 0, alternate: false }
    const initial = frame(aspect, aim).span
    for (const zoom of [1, 2, 4]) {
      const { x, y, span, grade, seconds } = frame(aspect, {
        x: 1,
        y: -1,
        zoom,
        alternate: true,
        seconds: 12,
      })
      expect(grade).toBe('deep')
      expect(seconds).toBeCloseTo(24 * 0.00017, 9)
      expect(x).toBeGreaterThan(0)
      expect(y).toBeLessThan(0)
      expect(span).toBeCloseTo(initial / zoom, 10)
      const corner = Math.hypot(Math.abs(x) + (span * aspect) / 2, Math.abs(y) + span / 2)
      expect(corner).toBeLessThan(limit * Math.sqrt(1 - 1 / 200000))
    }
    expect(frame(aspect, aim)).toMatchObject({ x: 0, y: 0, grade: 'illustration', span: initial })
  }
})

test('missing, truncated, trailing and corrupt optional data select the analytic model', async () => {
  const signal = new AbortController().signal
  const load = vi.fn()
  vi.stubGlobal('fetch', load)
  const lens = new Uint8Array(readFileSync('public/lens.bin'))
  for (const [body, status] of [
    [lens, 404],
    [lens.subarray(1), 200],
    [new Uint8Array([...lens, 0]), 200],
    [new Uint8Array(lens.length), 200],
  ] as const) {
    load.mockResolvedValueOnce(new Response(body, { status }))
    await expect(discTransfer(signal)).resolves.toBeUndefined()
  }
  expect(load).toHaveBeenCalledTimes(4)
  expect(load).toHaveBeenCalledWith(
    '/lens.bin',
    expect.objectContaining({ redirect: 'error', mode: 'same-origin' }),
  )
})

test('a cancelled read is never allowed to install even the procedural fallback', async () => {
  const owner = new AbortController()
  const load = vi.fn(async (_url: string, init: RequestInit) => {
    const signal = init.signal!
    return new Response(
      new ReadableStream({
        start(stream) {
          stream.enqueue(new Uint8Array(32))
          signal.addEventListener('abort', () => stream.error(signal.reason))
        },
      }),
    )
  })
  vi.stubGlobal('fetch', load)
  const opening = discTransfer(owner.signal)
  await Promise.resolve()
  owner.abort()
  await expect(opening).rejects.toMatchObject({ name: 'AbortError' })
  await expect(discTransfer(owner.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(load).toHaveBeenCalledTimes(1)
})

test('only the exact safe Sandbox station reaches optics, and v1 verification stays mandatory', async () => {
  const life = new AbortController()
  const { signal } = life
  const voyage = await createVoyage(
    'sandbox',
    0,
    createRandom(0),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    signal,
  )
  const index = createObservationIndex(voyage, 0, signal)
  const load = vi.fn(async (url: string) =>
    url === '/v1.r32f'
      ? new Response(new Uint8Array(2113536))
      : new Response(null, { status: 404 }),
  )
  vi.stubGlobal('fetch', load)
  try {
    const target = targets[0]
    const page = await index.page({ kind: 'exact', id: target.id }, null, signal)
    const proof = await index.select(page.rows[0]!, 0, signal)
    if (proof.display !== 'telescope') throw Error('Expected the release telescope')
    const context: ObservationContext = {
      target,
      voyage,
      signal,
      proof,
      renderer: {} as ObservationContext['renderer'],
      settings: { preset: 'low', palette: 'standard', reducedMotion: true },
      check: () => {
        if (!index.isCurrent(proof)) throw Error('Stale selection')
      },
    }
    await expect(open({ ...context, target: targets[2] })).rejects.toThrow(/station/)
    const refused = { ...proof, route: { ...proof.route, arrival: null } }
    await expect(open({ ...context, proof: refused })).rejects.toThrow(/station/)
    expect(load).not.toHaveBeenCalled()
    await expect(open(context)).rejects.toThrow(/Incorrect C1303 transfer/)
    expect(index.isCurrent(proof)).toBe(true)
    life.abort()
    await expect(open(context)).rejects.toThrow(/Stale selection/)
  } finally {
    life.abort()
    index.dispose()
    voyage.dispose()
  }
})
