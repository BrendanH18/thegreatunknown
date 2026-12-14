// Node 24, CPU bookkeeping only. No buffers allocated or GPU transfers submitted.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { performance } from 'node:perf_hooks'
import { version } from 'node:process'
import { createResidency, limits } from './residency.ts'
import { geometry, image } from './resource.ts'

function measure(name, iterations, run) {
  const samplesNs = []
  const warmup = 5
  for (let batch = 0; batch < warmup + 40; batch++) {
    const start = performance.now()
    for (let i = 0; i < iterations; i++) run()
    const elapsed = performance.now() - start
    if (batch >= warmup) samplesNs.push((elapsed * 1e6) / iterations)
  }
  const sorted = samplesNs.toSorted((a, b) => a - b)
  log(
    JSON.stringify({
      name,
      iterations,
      warmup,
      samplesNs,
      medianNs: (sorted[19] + sorted[20]) / 2,
      p95Ns: sorted[37],
      maxNs: sorted[39],
    }),
  )
}

const ledger = createResidency('high', 2560, 1440)
const buffer = geometry(limits.high.upload)
const updates = ledger.reserve([buffer])
assert.ok(updates.commit())
const earth = (width) => [
  image('texture', { width, height: width / 2, format: 'rgba8', mips: 'full' }),
  image('texture', { width, height: width / 2, format: 'r8', mips: 'full' }),
  image('texture', { width: 2048, height: 1024, format: 'rgba8', mips: 'full' }),
]
const compact = earth(4096)
const full = earth(8192)
let visible = ledger.reserve(compact)
for (const map of compact) assert.ok(visible.upload(map, map.bytes))
assert.ok(visible.commit())
log(JSON.stringify({ version, initial: ledger.stats() }))

let frame = 0
measure('frame with 16 upload charges', 10000, () => {
  ledger.beginFrame(frame++)
  for (let i = 0; i < 16; i++) {
    if (!updates.upload(buffer, buffer.bytes / 16)) throw new Error('Charge rejected')
  }
})
assert.equal(ledger.stats().frameUpload, buffer.bytes)

function swap(maps) {
  const incoming = ledger.reserve(maps)
  if (!incoming?.commit()) throw new Error('Swap rejected')
  visible.release()
  visible = incoming
}

measure('two Earth handovers, existing tokens, no transfers', 5000, () => {
  swap(full)
  swap(compact)
})
assert.equal(ledger.stats().peakTexture, 301989894)
assert.equal(ledger.stats().allocations, 4)
visible.release()
updates.release()
assert.equal(ledger.stats().total, 0)
assert.equal(ledger.stats().denied, 0)
ledger.dispose()
log(JSON.stringify({ final: ledger.stats() }))
