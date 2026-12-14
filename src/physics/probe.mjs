// Run from the repository root with Node 24 --expose-gc --trace-gc.
import { Session } from 'node:inspector/promises'
import process from 'node:process'
import console from 'node:console'
import { performance } from 'node:perf_hooks'
import { propagate, describe } from './conics.ts'

const elements = [0, 0.6, 1 - 1e-12, 1, 1 + 1e-12, 1.8].map((eccentricity) => ({
  eccentricity,
  periapsis: 7e6,
  inclination: 0.83,
  ascendingNode: 1.4,
  argumentOfPeriapsis: -1.2,
  meanAnomaly: 0,
  epoch: 0,
}))
const state = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
// Default to two records in Orbit declaration order. Compare alternate
// layouts in fresh processes, since V8 field representation can depend
// on earlier writes. Keep allocation sampling separate from timing.
const different = process.argv.includes('--different-order')
const sample = process.argv.includes('--sample')
const shared = process.argv.includes('--shared')
const open = { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 }
const bound = different
  ? { apoapsis: 0, period: 0, periapsis: 0, eccentricity: 0, energy: 0 }
  : { periapsis: 0, apoapsis: 0, period: 0, eccentricity: 0, energy: 0 }
const mu = 3.986004418e14

function run(count) {
  let sum = 0
  for (let i = 0; i < count; i++) {
    propagate(elements[i % elements.length], mu, (i % 65536) - 32768, state)
    const output = !shared && elements[i % elements.length].eccentricity < 1 ? bound : open
    describe(state, mu, output)
    sum += output.periapsis + output.energy
  }
  return sum
}

console.log(process.version, process.platform, process.arch, process.versions.v8, {
  shared,
  different,
  sample,
})
run(200_000)
const session = new Session()
if (sample) {
  session.connect()
  await session.post('HeapProfiler.startSampling', {
    samplingInterval: 4096,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  })
}
globalThis.gc()
console.log('begin measured loop')
const before = process.memoryUsage().heapUsed
const start = performance.now()
const pairs = 1_000_000
const checksum = run(pairs)
const ms = performance.now() - start
const heapDeltaBytes = process.memoryUsage().heapUsed - before
console.log('end measured loop', { pairs, ms, heapDeltaBytes, checksum })

if (sample) {
  const { profile } = await session.post('HeapProfiler.stopSampling')
  session.disconnect()
  // Estimates include collected objects. They are neither exact allocation
  // counts nor a breakdown of object types.
  function report(node) {
    const { functionName, url, lineNumber } = node.callFrame
    if (node.selfSize && url.includes('/physics/')) {
      console.log({ functionName, line: lineNumber + 1, estimatedBytes: node.selfSize })
    }
    for (const child of node.children) report(child)
  }
  report(profile.head)
}
