// Node 24: node --expose-gc --trace-gc-nvp src/core/tangent.bench.mjs
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { performance } from 'node:perf_hooks'
import { argv, memoryUsage, version } from 'node:process'
import { createTangent } from './tangent.ts'

const vector = (x = 0, y = 0, z = 0) => ({ x, y, z })
const state = () => ({ position: vector(), velocity: vector() })
const body = {
  id: 'earth',
  radius: 6371008.4,
  pole: vector(0, 0.3977771559319137, 0.9174820620691818),
  primeMeridian: 4.89030712060971,
  spinRate: 7.292115373194001e-5,
}
const parent = { id: body.id, parent: null, ...state() }
const patch = createTangent(body, parent, 0, vector(0.6, 0, 0.8), 100, 0)
const point = { id: 'ship', parent, ...state() }
const local = { position: vector(5, 20, 123), velocity: vector(18, -9, 0.01) }
const out = state()
// Compare fractional epoch arguments with small integers in a separate
// process to expose any cost of boxing numbers at the call boundary.
const whole = argv.includes('--whole')

function run(count) {
  let checksum = 0
  for (let i = 0; i < count; i++) {
    patch.sample(21_074_220 + (whole ? i : i / 60))
    patch.toInertial(local, point)
    patch.toLocal(point, out)
    // Keep the benchmark accumulator itself from boxing on the loop backedge.
    checksum = (checksum + point.position.x + out.position.z + out.velocity.y) | 0
  }
  return checksum
}

const { gc } = globalThis
assert.ok(gc, 'Run with --expose-gc')
const iterations = 1_000_000
const timings = new Float64Array(9)
const heap = new Float64Array(timings.length)
let checksum = 0
for (let i = 0; i < 4; i++) {
  run(100_000)
  memoryUsage()
  performance.now()
}
// Inspect the GC trace as well as live heap deltas. A collection in the
// measured region could otherwise hide temporary allocation.
log('warmup complete', version, whole ? 'whole seconds' : '60 Hz')
gc()
for (let i = 0; i < timings.length; i++) {
  const before = memoryUsage().heapUsed
  const start = performance.now()
  checksum += run(iterations)
  timings[i] = ((performance.now() - start) * 1e6) / iterations
  heap[i] = memoryUsage().heapUsed - before
}
gc()
log('measurement complete', {
  iterations,
  nsPerSampleAndRoundTrip: timings,
  medianNs: timings.slice().sort()[4],
  heapDeltaBytes: heap,
  checksum,
})
assert.notEqual(checksum, 0)
assert.ok(Math.abs(out.position.z - local.position.z) < 2e-9)
assert.ok(Math.abs(out.velocity.y - local.velocity.y) < 1e-12)
