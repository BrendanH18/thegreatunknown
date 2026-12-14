// Node 24 CPU fixture. Copy complete mip chains through a reusable scratch
// buffer to exercise partial transfers. No graphics API or device timings.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { performance } from 'node:perf_hooks'
import { version } from 'node:process'
import { setImmediate } from 'node:timers/promises'
import { createResidency, limits } from './residency.ts'
import { geometry, image } from './resource.ts'
import { createStreams } from './streams.ts'

const MiB = 1024 * 1024
const width = 2560
const height = 1440
const ledger = createResidency('low', width, height)
const scene = ledger.reserve([
  geometry(8 * MiB),
  image('target', { width, height, format: 'rgba8' }),
  image('target', { width, height, format: 'depth32f' }),
])
assert.ok(scene.commit())
const map = (width, format = 'rgba8') =>
  image('texture', { width, height: width / 2, format, mips: 'full' })
const cloud = map(2048)
const low = [map(4096), map(4096, 'r8'), cloud]
const high = [map(8192), map(8192, 'r8'), cloud]
const pool = new Map()
let poolBytes = 0
for (const key of new Set([...low, ...high])) {
  pool.set(key, new Uint8Array(key.bytes).fill(pool.size + 1))
  poolBytes += key.bytes
}
const scratch = new Uint8Array(limits.high.upload)
let allocations = 0
let destroyed = 0
let borrowed = 0
let copied = 0
const streams = createStreams(ledger, 4, 2, {
  async decode(key) {
    borrowed++
    return pool.get(key)
  },
  discard() {
    borrowed--
  },
  allocate(key) {
    allocations++
    return { key, written: 0 }
  },
  upload(texture, data, offset, bytes) {
    assert.equal(texture.written, offset)
    scratch.set(data.subarray(offset, offset + bytes))
    assert.equal(scratch[bytes - 1], data[0])
    texture.written += bytes
    copied += bytes
    return true
  },
  destroy(texture) {
    assert.equal(texture.written, texture.key.bytes)
    destroyed++
  },
})

let frame = 0
const samplesMs = []
async function swap(maps, record) {
  const start = performance.now()
  const done = Promise.all(maps.map((key, i) => streams.request(String(i), key)))
  await setImmediate()
  const overlap = ledger.stats()
  if (frame) {
    assert.equal(overlap.activeTexture + overlap.reservedTexture, 290805082)
    assert.equal(ledger.configure('low', width, height), false)
  }
  const before = frame
  do {
    if (frame) ledger.beginFrame(frame++)
    const t = performance.now()
    streams.flush()
    if (record) samplesMs.push(performance.now() - t)
    if (!frame) break
    assert.ok(ledger.stats().frameUpload <= limits.high.upload)
    assert.ok(frame - before <= 54)
  } while (streams.stats().jobs)
  await done
  assert.equal(borrowed, 0)
  assert.equal(ledger.stats().activeTexture, maps === high ? 234881027 : 67108867)
  for (const [i, key] of maps.entries()) assert.equal(streams.get(String(i)).key, key)
  return { overlap, frames: frame - before, ms: performance.now() - start }
}

const startup = await swap(low, false)
await streams.request('overlay', cloud)
assert.equal(streams.get('overlay'), streams.get('2'))
assert.equal(allocations, 3)
log(
  JSON.stringify({
    version,
    poolBytes,
    scratchBytes: scratch.length,
    startup,
    initial: ledger.stats(),
  }),
)

frame = 1
const warmup = 2
const trips = 100
const pairsMs = []
let bytes = 0
for (let i = -warmup; i < trips; i++) {
  assert.ok(ledger.configure('high', width, height))
  const base = copied
  const up = await swap(high, i >= 0)
  const down = await swap(low, i >= 0)
  if (!i) log(JSON.stringify({ up, down, high: ledger.stats() }))
  assert.equal(up.frames, 54)
  assert.equal(down.frames, 14)
  assert.equal(copied - base, 279620270)
  assert.equal(ledger.configure('low', width, height), false)
  ledger.beginFrame(frame++)
  assert.ok(ledger.configure('low', width, height))
  assert.equal(allocations - destroyed, 3)
  assert.equal(ledger.stats().allocations, 6)
  if (i >= 0) {
    bytes += copied - base
    pairsMs.push(up.ms + down.ms)
  }
}
const sorted = samplesMs.toSorted((a, b) => a - b)
log(
  JSON.stringify({
    warmup,
    trips,
    bytes,
    pairsMs,
    frames: sorted.length,
    samplesMs,
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    maxMs: sorted.at(-1),
    MiBPerSecond: ((bytes / MiB) * 1000) / pairsMs.reduce((a, b) => a + b),
    settled: ledger.stats(),
    counters: streams.stats(),
  }),
)
streams.dispose()
scene.release()
assert.equal(allocations, destroyed)
assert.equal(streams.stats().submittedBytes, copied)
assert.equal(ledger.stats().total, 0)
pool.clear()
log(
  JSON.stringify({
    allocations,
    destroyed,
    borrowed,
    final: ledger.stats(),
    streams: streams.stats(),
  }),
)
