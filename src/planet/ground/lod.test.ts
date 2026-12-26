import { expect, test } from 'vitest'
import type { Job, JobPool } from '../../core/contracts'
import { createLod, createTerrainQueue, splitLimit } from './lod'
import { floorHeight } from './relief'
import { tileLength } from './tile'

const radius = 6_371_008.4
const au = 149_597_870_700
function view(h: number, x = 1, y = 0, z = 0) {
  const r = Math.hypot(x, y, z)
  x /= r
  y /= r
  z /= r
  const distance = radius + floorHeight('rocky', radius, 341, x, y, z) + h
  return {
    position: { x: x * distance, y: y * distance, z: z * distance },
    direction: { x: -x, y: -y, z: -z },
    velocity: { x: 0, y: 0, z: 0 },
    verticalFov: 60,
    pixelHeight: 1440,
    aspect: 16 / 9,
  }
}

function fixture() {
  const queue: {
    job: Job
    signal?: AbortSignal | undefined
    resolve(data: Float64Array): void
    reject(error: Error): void
  }[] = []
  const pool: JobPool = {
    submit: (job, signal) =>
      new Promise((resolve, reject) => queue.push({ job, signal, resolve, reject })),
    stats: () => ({}),
    dispose() {
      throw Error('borrowed')
    },
  }
  const lod = createLod(pool, 'rocky', radius, 341)
  const tile = new Float64Array(tileLength)
  async function deliver(count: number) {
    for (let i = 0; i < count; i++) {
      if (queue.length !== 1) throw Error('Expected exactly one submission')
      queue.shift()!.resolve(tile)
      await Promise.resolve()
    }
  }
  return { lod, queue, deliver, pool }
}

type Tiles = ReturnType<typeof createLod>['leaves']

// Independent C305 cube coordinates. Cancel equal edges, then insist every
// unmatched long edge pairs with exactly its two halves, including rotations.
function coverage(tiles: Tiles) {
  const edges = new Map<string, number[]>()
  let area = 0
  function edge(a: number[], b: number[]) {
    const key = [a.join(), b.join()].sort().join('/')
    if (!edges.delete(key)) edges.set(key, [...a, ...b])
  }
  for (const { face, col, row, level } of tiles) {
    const w = 2 / 2 ** level
    area += w * w
    const u = w * col - 1,
      v = w * row - 1
    const point = (s: number, t: number) =>
      [
        [1, s, t],
        [-1, -s, t],
        [-s, 1, t],
        [s, -1, t],
        [s, t, 1],
        [s, -t, -1],
      ][face]!
    const a = point(u, v),
      b = point(u + w, v),
      c = point(u + w, v + w),
      d = point(u, v + w)
    edge(a, b)
    edge(b, c)
    edge(c, d)
    edge(d, a)
  }
  expect(area).toBe(24)
  const length = (e: number[]) => Math.hypot(e[0]! - e[3]!, e[1]! - e[4]!, e[2]! - e[5]!)
  for (const [key, e] of [...edges].sort((a, b) => length(b[1]) - length(a[1]))) {
    if (!edges.delete(key)) continue
    const a = e.slice(0, 3),
      b = e.slice(3)
    const mid = a.map((x, i) => (x + b[i]!) / 2)
    edge(a, mid)
    edge(mid, b)
  }
  expect(edges.size).toBe(0)
}

test('all 12 cube joins and 8 corners at 10 m under pressure, back to 1 AU and down', async () => {
  const { lod, deliver } = fixture()
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const z of [-1, 0, 1]) {
        if (x * x + y * y + z * z < 2) continue
        const near = view(10, x || 0.37, y || -0.41, z || 0.23)
        lod.update(near)
        expect(Math.max(...lod.plan.map((t) => t.level))).toBeGreaterThanOrEqual(18)
        await deliver(lod.stats().pending)
        lod.update(near)
        coverage(lod.leaves)
        lod.update({ ...near, verticalFov: 12, pixelHeight: 4320 })
        expect(lod.stats().limited).toBe(true)
        expect(lod.plan.length).toBe(6 + 4 * splitLimit)
        coverage(lod.plan.filter((t) => !t.split))
        coverage(lod.leaves)
        await deliver(lod.stats().pending)
        lod.update(view(au, x, y, z))
        expect(lod.stats()).toMatchObject({ wanted: 6, resident: 6, committed: 6 })
      }
})

test('physical resolution, conservative view rejection and separate split/merge thresholds', () => {
  const { lod } = fixture()
  const near = view(10)
  lod.update({ ...near, pixelHeight: 480 })
  expect(Math.max(...lod.plan.map((t) => t.level))).toBeGreaterThan(16)
  lod.update({ ...view(au), direction: { x: 1, y: 0, z: 0 } })
  expect(lod.plan.some((t) => t.visible)).toBe(false)
  const threshold = (2 * radius * 1440) / (2 * Math.tan(Math.PI / 6) * 16 * 16 * 8)
  for (const [factor, split] of [
    [1.1, false],
    [0.99, true],
    [1.1, true],
    [1.35, false],
  ] as const) {
    lod.update(view(threshold * factor))
    expect(lod.plan[0]!.split).toBe(split)
  }
  expect(() => lod.update({ ...near, aspect: NaN })).toThrow(RangeError)
})

test('visible requests precede motion prefetch, which follows a reversal', () => {
  const { lod } = fixture()
  const near = view(10)
  lod.update(near)
  const current = lod.plan.map((t) => t.id)
  for (const y of [2000, -2000]) {
    lod.update({ ...near, velocity: { x: 0, y, z: 0 } })
    expect(lod.plan.slice(0, current.length).map((t) => t.id)).toEqual(current)
    const extra = lod.plan.slice(current.length).filter((t) => t.level >= 19)
    expect(extra.length).toBeGreaterThan(0)
    expect(extra.every((t) => t.centre.y * y > 0)).toBe(true)
  }
})

test('a held pose admits worker replies and every in-place camera change invalidates it', async () => {
  const { lod, deliver } = fixture()
  const pose = view(10)
  const epoch = () => lod.plan[0]!.epoch
  function hold() {
    // An identical view may still need a second pass for split hysteresis.
    for (let i = 0; i < 4; i++) lod.update(pose)
    const current = epoch()
    lod.update(pose)
    expect(epoch()).toBe(current)
    return current
  }
  let previous = hold()
  await deliver(6)
  lod.update(pose)
  expect(epoch()).toBe(previous)
  expect(lod.leaves).toHaveLength(6)
  await deliver(4)
  lod.update(pose)
  expect(epoch()).toBe(previous)
  expect(lod.leaves).toHaveLength(9)

  for (const change of [
    () => (pose.position.y += 0.01),
    () => (pose.velocity.z = 2000),
    () => (pose.direction.x = 1),
    () => (pose.verticalFov = 54),
    () => (pose.pixelHeight = 1080),
    () => (pose.aspect = 3 / 2),
  ]) {
    change()
    lod.update(pose)
    expect(epoch()).toBeGreaterThan(previous)
    previous = hold()
  }
  pose.direction.x = NaN
  expect(() => lod.update(pose)).toThrow(RangeError)
  lod.dispose()
})

test('atomic quartets, bounded queue, retries, stale replies and release', async () => {
  const { lod, deliver, queue } = fixture()
  const near = view(10)
  lod.update(near)
  expect(queue[0]!.job.params).toEqual(new Float64Array([radius, 0, 0, 0, 0]))
  await deliver(5)
  lod.update(near)
  expect(lod.leaves).toHaveLength(0)
  await deliver(4)
  lod.update(near)
  expect(lod.leaves).toHaveLength(6)
  queue.shift()!.reject(new Error('worker'))
  await Promise.resolve()
  await Promise.resolve()
  lod.update(near)
  expect(lod.stats()).toMatchObject({ failed: 1, committed: 6, resident: 9 })
  await deliver(1)
  lod.update(near)
  expect(lod.leaves).toHaveLength(9)
  await deliver(70)
  lod.update(near)
  coverage(lod.leaves)
  const stale = queue.shift()!
  lod.update(view(au))
  expect(stale.signal!.aborted).toBe(true)
  expect(lod.stats()).toMatchObject({ committed: 6, resident: 6, pending: 0, cancelled: 1 })
  lod.update(near)
  stale.resolve(new Float64Array(tileLength))
  await Promise.resolve()
  expect(lod.stats().resident).toBe(6)
  await deliver(lod.stats().pending)
  lod.update(near)
  expect(lod.stats()).toMatchObject({ pending: 0, fallback: 0 })
  coverage(lod.leaves)
  for (let i = 1; i <= 20; i++) {
    lod.update(view(10, 1, ((i % 2 ? 1 : -1) * i) / 10000))
    while (queue[0]?.signal?.aborted) queue.shift()
    await deliver(Math.min(lod.stats().pending, 7))
    lod.update(view(10, 1, ((i % 2 ? 1 : -1) * i) / 10000))
    coverage(lod.leaves)
    expect(lod.leaves.every((t) => t.data?.length === tileLength)).toBe(true)
    expect(lod.stats().resident + lod.stats().pending).toBe(lod.plan.length)
    expect(lod.stats().peak).toBeLessThanOrEqual(6 + 4 * splitLimit)
    while (queue[0]?.signal?.aborted) queue.shift()
  }
  lod.dispose()
  lod.dispose()
  expect(queue[0]!.signal!.aborted).toBe(true)
  await deliver(1)
  expect(lod.stats()).toMatchObject({ resident: 0, pending: 0, committed: 0 })
  expect(() => lod.update(near)).toThrow()
})

function lanes(count: number) {
  const workers = Array.from({ length: count }, fixture)
  const pools = workers.map((w) => w.pool)
  async function reply(index: number, value = 1) {
    const { job, resolve } = workers[index]!.queue.shift()!
    const data = job.shared ? new Float64Array(job.shared, 8) : new Float64Array(tileLength)
    data[0] = value
    if (job.shared) Atomics.store(new Int32Array(job.shared), 0, 1)
    resolve(data)
    await Promise.resolve()
  }
  return { workers, pools, reply }
}

test('bounded refill, suspension, failed and out-of-order siblings retain coherent coverage', async () => {
  const { workers, pools, reply } = lanes(4)
  expect(() => createTerrainQueue([pools[0]!, pools[0]!])).toThrow()
  expect(() => createTerrainQueue(pools, { tilesPerUpdate: 0 })).toThrow()
  const controller = createTerrainQueue(pools, { tilesPerUpdate: 5 })
  const near = view(10)
  const lod = createLod(pools[0]!, 'rocky', radius, 341, controller)
  expect(() => createLod(pools[0]!, 'rocky', radius, 341, controller)).toThrow()
  lod.update(near)
  await reply(3)
  controller.suspend(true)
  for (const i of [3, 1, 0, 2]) await reply(i)
  lod.update(near)
  expect(controller.stats()).toMatchObject({ submitted: 5, running: 0 })
  expect(lod.leaves).toHaveLength(0)
  controller.suspend(false)
  lod.update(near)
  workers[2]!.queue.shift()!.reject(Error('deliberate'))
  await Promise.resolve()
  for (const i of [2, 3, 1, 0]) await reply(i)
  expect(controller.stats().submitted).toBe(10)
  lod.update(near)
  expect(lod.stats()).toMatchObject({ committed: 6, failed: 1, resident: 9 })
  controller.suspend(true)
  workers[0]!.queue.shift()!.resolve(new Float64Array(tileLength + 1).subarray(1))
  await Promise.resolve()
  controller.suspend(false)
  lod.update(near)
  expect(lod.stats().failed).toBe(2)
  await reply(0)
  lod.update(near)
  expect(lod.leaves).toHaveLength(9)
  coverage(lod.leaves)
  const stale = workers[3]!.queue[0]!
  lod.update(view(au))
  lod.update(near)
  stale.resolve(new Float64Array(tileLength).fill(-1))
  workers[3]!.queue.shift()
  await Promise.resolve()
  expect(lod.plan.some((t) => t.data?.[0] === -1)).toBe(false)
  expect(controller.stats().discarded).toBe(1)
  lod.dispose()
})

test('a detached shared writer retains the last slot across selector replacement and pressure', async () => {
  const { workers, pools, reply } = lanes(2)
  const q = createTerrainQueue(pools, { shared: true, tilesPerUpdate: 32 })
  const prior = createLod(pools[0]!, 'ice', radius - 1, 340, q)
  prior.update(view(au))
  prior.dispose()
  const world = createLod(pools[0]!, 'rocky', radius, 341, q)
  const pressure = { ...view(10), verticalFov: 12, pixelHeight: 4320 }
  world.update(pressure)
  prior.dispose()
  expect(q.stats()).toMatchObject({ detached: 2, outstandingBytes: 64800 })
  await reply(1, -1)
  for (let i = 0; i < 773; i++) {
    if (!workers[1]!.queue.length) world.update(pressure)
    await reply(1)
  }
  world.update(pressure)
  expect(world.stats()).toMatchObject({ resident: 773, pending: 1 })
  expect(q.stats()).toMatchObject({
    running: 1,
    detached: 1,
    peakSlots: 774,
    residentBytes: 773 * 32400,
  })
  expect(workers[1]!.queue).toHaveLength(0)
  coverage(world.leaves)
  await reply(0, -1)
  await reply(0)
  world.update(pressure)
  expect(world.plan).toHaveLength(774)
  expect(world.plan.every((t) => t.data?.[0] === 1)).toBe(true)
  expect(q.stats()).toMatchObject({
    discarded: 2,
    peakSlots: 774,
    submitted: 776,
    peakBytes: 774 * 32400 + 160,
  })
  const cover = world.leaves.map((t) => t.data)
  for (let i = 0; i < 25; i++) world.update(pressure)
  expect(cover).toHaveLength(582)
  expect(world.leaves).toHaveLength(582)
  expect(world.leaves.every((t, i) => t.data === cover[i])).toBe(true)
  expect(q.stats().submitted).toBe(776)
  world.dispose()
  expect(q.stats()).toMatchObject({ residentBytes: 0, outstandingBytes: 0 })
})

test('identical addresses on a fresh terrain revision cannot inherit earlier tickets', async () => {
  const { pools, reply, workers } = lanes(1)
  const q = createTerrainQueue(pools)
  const start = () => createLod(pools[0]!, 'rocky', radius, 341, q)
  const a = start()
  a.update(view(au))
  a.dispose()
  const b = start()
  b.update(view(au))
  await reply(0, -1)
  expect(b.stats().resident).toBe(0)
  expect(workers[0]!.queue[0]!.job.id).toBe(2)
  await reply(0, 2)
  expect(b.plan[0]!.data![0]).toBe(2)
  b.dispose()
})
