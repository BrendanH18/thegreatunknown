import { setImmediate } from 'node:timers/promises'
import { afterEach, expect, it, vi } from 'vitest'
import type { Job } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { createBatchedVoyage } from '../../src/universe/skyBatch'
import { generate, width, type Reply, type Request } from '../../src/universe/skyBatchWire'
import { sideMetres } from '../../src/universe/starSchema'
import { starsJob } from '../../src/universe/stars.worker'

afterEach(() => {
  vi.unstubAllGlobals()
})

// Two disjoint, dense fields in the bulge, well outside the local catalogue.
const opening = { x: -147 * sideMetres, y: -2658 * sideMetres, z: -259 * sideMetres }
const target = { ...opening, x: -137 * sideMetres }

async function open() {
  const starts: { worker: SkyWorker; jobs: Job[]; reply(): void }[] = []
  class SkyWorker {
    onmessage: ((event: { data: Reply }) => void) | null = null
    terminate = vi.fn()
    starting = true

    postMessage(request: Request) {
      // Hold only the first post. Keep its callback even when stop detaches
      // it, so a queued event can race the replacement worker or disposal.
      const receive = this.onmessage!
      const reply = () => receive({ data: generate(request, starsJob) })
      if (this.starting) {
        this.starting = false
        starts.push({ worker: this, jobs: request.jobs, reply })
      } else queueMicrotask(reply)
    }
  }
  vi.stubGlobal('Worker', SkyWorker)
  const submit = vi.fn(async (job: Job) => starsJob(job))
  const pool = { submit, stats: () => ({}), dispose() {} }
  const voyage = await createBatchedVoyage(
    'sandbox',
    1,
    createRandom(1),
    pool,
    new AbortController().signal,
  )
  return { voyage, starts, submit }
}

it('stops the starting sky worker on retarget and preserves only the joined atlas read', async () => {
  const { voyage, starts, submit } = await open()
  try {
    const first = voyage.sample(opening, 'sun')
    await setImmediate()
    expect(starts).toHaveLength(1)
    const old = starts[0]!
    expect(old.jobs).toHaveLength(width)
    const job = old.jobs[0]!
    const [x, y, z] = job.params
    const joined = voyage.cell(x!, y!, z!)
    const next = voyage.sample(target, 'sun')
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect(old.worker.terminate).toHaveBeenCalledOnce()
    expect(old.worker.onmessage).toBeNull()
    const stars = await joined
    expect(stars[0]!.id).toMatch(`gen/1/${job.key}/`)
    expect(submit).toHaveBeenCalledOnce()
    expect(submit.mock.calls[0]![0].key).toBe(job.key)

    await setImmediate()
    expect(starts).toHaveLength(2)
    const current = starts[1]!
    expect(current.worker).not.toBe(old.worker)
    old.reply()
    expect(voyage.stats()).toMatchObject({
      batchDiscarded: width,
      batchPromoted: 1,
      batchStale: 1,
      batchReplies: 0,
      batchPending: width,
      selected: 0,
      cached: 1,
    })
    current.reply()
    const field = await next
    expect(field).toHaveLength(16_384)
    expect(Math.abs(field[0]!.position.x - target.x)).toBeLessThan(sideMetres)
    expect(voyage.stats()).toMatchObject({ batchFailed: 0, pending: 0, selected: field.length })
    expect(current.worker.terminate).not.toHaveBeenCalled()
  } finally {
    voyage.dispose()
  }
  expect(starts[1]!.worker.terminate).toHaveBeenCalledOnce()
})

it('terminates a sky worker disposed before its first reply and ignores late delivery', async () => {
  const { voyage, starts, submit } = await open()
  const pending = voyage.sample(opening, 'sun')
  await setImmediate()
  voyage.dispose()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(starts).toHaveLength(1)
  const old = starts[0]!
  expect(old.worker.terminate).toHaveBeenCalledOnce()
  expect(old.worker.onmessage).toBeNull()
  old.reply()
  await setImmediate()
  expect(submit).not.toHaveBeenCalled()
  expect(voyage.stats()).toMatchObject({
    disposed: true,
    batchWorker: false,
    batchPending: 0,
    batchReplies: 0,
    batchStale: 1,
    pending: 0,
    cached: 0,
    selected: 0,
  })
})
