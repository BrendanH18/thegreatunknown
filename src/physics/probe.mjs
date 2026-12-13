// Run from the repository root with Node 24 --expose-gc --trace-gc.
import process from 'node:process'
import console from 'node:console'
import { performance } from 'node:perf_hooks'
import { propagate, describe } from './index.ts'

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
// Keep one output for each orbit class. Mixing null and number fields in
// a single scratch object can box doubles on V8. Compare with --shared.
const shared = process.argv.includes('--shared')
const open = { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 }
const bound = { apoapsis: 0, period: 0, periapsis: 0, eccentricity: 0, energy: 0 }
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

console.log(process.version, process.platform, process.arch, { shared })
run(200_000)
globalThis.gc()
console.log('begin measured loop')
const before = process.memoryUsage().heapUsed
const start = performance.now()
const pairs = 1_000_000
const checksum = run(pairs)
const ms = performance.now() - start
const heapDeltaBytes = process.memoryUsage().heapUsed - before
console.log('end measured loop', { pairs, ms, heapDeltaBytes, checksum })
