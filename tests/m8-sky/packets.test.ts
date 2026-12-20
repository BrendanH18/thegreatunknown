import { expect, it } from 'vitest'
import type { Job, JobPool } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { createCells, decode } from '../../src/universe/cells'
import { checksum } from '../../src/universe/skyBatchWire'
import { header, pack, packetLimit, unpack, width } from '../../src/universe/skyPackets'
import { solarSystem } from '../../src/universe/sol'
import { capacity, stride } from '../../src/universe/starSchema'
import { starsJob } from '../../src/universe/stars.worker'

const random = () => createRandom(1)
const sun = solarSystem().star
const seed = random().fork('stars/1').uint32()

function cells(submit: JobPool['submit']) {
  return createCells(random(), { submit, dispose() {}, stats: () => ({}) }, sun)
}

// Find populated, unmixed cells with the original single-cell generator.
function populated() {
  const axes: [number, number, number][] = []
  for (let x = 11; x < 40 && axes.length < width; x++) {
    const point: [number, number, number] = [x, -2, 3]
    const params = new Float64Array(point)
    const rows = starsJob({ id: 1, domain: 'stars', seed, key: point.join(','), params })
    if (rows.length) axes.push(point)
  }
  expect(axes).toHaveLength(width)
  return axes
}

it('preserves the HYG mask and rejects a shortened visible count even with a new checksum', () => {
  // Two of three candidates survive in the first cell, none in the second.
  const addresses = [
    { key: '9,-4,1', x: 9, y: -4, z: 1, count: 3, mixed: true },
    { key: '9,1,1', x: 9, y: 1, z: 1, count: 1, mixed: true },
  ]
  const job = pack(1, seed, addresses)
  const data = starsJob(job)
  const rows = unpack(job, addresses, data, decode)
  expect(rows.map((stars) => stars.length)).toEqual([2, 0])
  data[header + 3]!--
  data[2] = checksum(data.subarray(header))
  expect(() => unpack(job, addresses, data, decode)).toThrow('Invalid sky padding')
})

it('withdraws a cancelled packet before the microtask submits it', async () => {
  const sky = cells(async (job) => starsJob(job))
  try {
    const sample = new AbortController()
    const task = Promise.all(populated().map((point) => sky.sampleCell(...point, sample.signal)))
    sample.abort()
    await expect(task).rejects.toMatchObject({ name: 'AbortError' })
    expect(sky.stats()).toMatchObject({ pending: 0, packets: 0, cached: 0, abandoned: width })
  } finally {
    sky.dispose()
  }
})

it('validates the complete packet before caching even the first cell, then permits retry', async () => {
  const points = populated()
  let corrupt: ((data: Float64Array) => Float64Array) | undefined
  let sample: Job | undefined
  const sky = cells(async (job) => {
    sample = job
    const data = starsJob(job)
    return corrupt ? corrupt(data) : data
  })
  const read = () => {
    const signal = new AbortController().signal
    return points.map((axes) => sky.sampleCell(...axes, signal))
  }
  try {
    for (const damage of [
      (rows: Float64Array) => rows.slice(0, -stride),
      (rows: Float64Array) => {
        rows[0]!++
        return rows
      },
      (rows: Float64Array) => {
        rows[1]!++
        return rows
      },
      (rows: Float64Array) => {
        rows[2]!++
        return rows
      },
      (rows: Float64Array) => {
        rows[header + 4]!++
        rows[2] = checksum(rows.subarray(header))
        return rows
      },
      (rows: Float64Array) => {
        rows[rows.length - 3] = -1 // invalid mass in the final group
        rows[2] = checksum(rows.subarray(header))
        return rows
      },
    ]) {
      corrupt = damage
      const failures = await Promise.allSettled(read())
      expect(failures.every((r) => r.status === 'rejected')).toBe(true)
      expect(sky.stats()).toMatchObject({ pending: 0, cached: 0 })
    }
    corrupt = undefined
    const groups = await Promise.all(read())
    expect(sky.stats()).toMatchObject({ cached: width, pending: 0, packets: 7 })
    expect(sky.stats().packetPeakBytes).toBeLessThanOrEqual(capacity * stride * 8)
    const control = cells(async (job) => starsJob(job))
    try {
      for (const [index, axes] of points.entries()) {
        expect(groups[index]).toEqual(await control.cell(...axes))
        expect(Object.isFrozen(groups[index])).toBe(true)
        expect(await sky.cell(...axes)).toBe(groups[index])
      }
    } finally {
      control.dispose()
    }
    const job = sample!
    expect(job.params.length).toBe(4 * width)
    const shared = new SharedArrayBuffer(8 + capacity * stride * 8)
    for (const patch of [
      { id: 0 },
      { seed: -1 },
      { shared },
      { domain: 'terrain' as const },
      { key: job.key + '/1,2,3' },
      { params: job.params.slice(1) },
      { params: job.params.with(0, 0.5) },
      { params: job.params.with(3, packetLimit + 1) },
      { params: job.params.with(3, job.params[3]! + 1) },
    ])
      expect(() => starsJob({ ...job, ...patch })).toThrow()
    expect(new Int32Array(shared)[0]).toBe(0)
  } finally {
    sky.dispose()
  }
})

it('preserves a joined atlas read while discarding siblings and protecting a same-key retry', async () => {
  const points = populated()
  let release!: () => void, started!: () => void
  const stall = new Promise<void>((resolve) => {
    release = resolve
  })
  const ready = new Promise<void>((resolve) => {
    started = resolve
  })
  let owner: AbortSignal | undefined
  const sky = cells(async (job, signal) => {
    if (!owner) {
      owner = signal!
      started()
      await stall
    }
    return starsJob(job)
  })
  try {
    const sample = new AbortController()
    const old = Promise.allSettled(points.map((point) => sky.sampleCell(...point, sample.signal)))
    await ready
    const joined = sky.cell(...points[0]!)
    sample.abort()
    expect(owner!.aborted).toBe(false)
    expect(sky.stats()).toMatchObject({ joins: 1, pending: 1, abandoned: width - 1 })
    const retry = await sky.sampleCell(...points[1]!, new AbortController().signal)
    expect(sky.trim()).toBe(false)
    expect(await sky.cell(...points[1]!)).toBe(retry)
    release()
    const results = await old
    expect(results[0]).toEqual({ status: 'fulfilled', value: await joined })
    for (const row of results.slice(1)) {
      expect(row).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } })
    }
    expect(await sky.cell(...points[1]!)).toBe(retry)
    expect(sky.stats()).toMatchObject({ pending: 0, cached: 2, packets: 2 })
    expect(sky.trim()).toBe(true)
    expect(sky.stats().cached).toBe(0)
  } finally {
    release()
    sky.dispose()
  }
})
