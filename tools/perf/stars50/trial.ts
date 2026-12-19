import { createJobs, createRandom, relativeState } from '../../../src/core'
import { arrivalTime } from '../../../src/flight/arrival'
import { insertion } from '../../../src/flight/journeyOrbit'
import { createEphemeris } from '../../../src/physics'
import { createVoyage } from '../../../src/universe'
import { createGalacticLight } from '../../../src/universe/galacticLight'
import { galaxyChart } from '../../../src/universe/galaxyChart'
import { sideMetres as side } from '../../../src/universe/starSchema'

async function digest(bytes: BufferSource) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Fresh voyage and workers per trial. Successive samples in one trial
// share the voyage's caches. Hash the complete outputs outside the timer.
export async function trial() {
  const signal = new AbortController().signal
  const jobs = createJobs(
    () =>
      new Worker(new URL('../../../src/workers/stars.worker.ts', import.meta.url), {
        type: 'module',
      }),
  )
  const voyage = await createVoyage('sol', 1, createRandom(1), jobs, signal)
  const light = createGalacticLight()
  try {
    const ship = insertion(voyage.sol, (await voyage.resolve('sun'))!)
    const tree = createEphemeris(voyage.sol)
    tree.sample(arrivalTime)
    const state = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
    relativeState(tree.frame(ship.frameId), tree.frame('sun').parent!, state)
    const eye = state.position
    for (const axis of ['x', 'y', 'z'] as const) eye[axis] += ship.position[axis]
    const result: Record<string, unknown> = {}
    for (const [name, point] of [
      ['sol', eye],
      ['drift', { ...eye, x: eye.x + side * 0.006 }],
      ['edge', { x: -9.5 * side, y: side / 2, z: -side / 2 }],
      ['arm', { x: 494 * side, y: -316 * side, z: 862 * side }],
      ['bulge', { x: -147 * side, y: -2658 * side, z: -259 * side }],
      ['halo', { x: 32767.25 * side, y: -32768 * side, z: 0 }],
      ['return', eye],
    ] as const) {
      const before = Number(jobs.stats().completed)
      const start = performance.now()
      const stars = await voyage.sample(point, 'sun')
      const ms = performance.now() - start
      const { catalogueMs, stencilMs, depthMs, planMs, selectMs, pending } = voyage.stats()
      if (pending || jobs.stats().running || jobs.stats().queued) throw Error('Unsettled sample')
      result[name] = {
        ms,
        jobs: Number(jobs.stats().completed) - before,
        count: stars.length,
        catalogueMs,
        stencilMs,
        depthMs,
        planMs,
        selectMs,
        digest: await digest(new TextEncoder().encode(JSON.stringify(stars))),
      }
    }
    const start = performance.now()
    const { pixels } = await galaxyChart(1, signal)
    result.chart = { ms: performance.now() - start, digest: await digest(pixels) }
    const begin = performance.now()
    const { data } = await light.request(eye, 512, signal)
    const ms = performance.now() - begin
    if (!(data.buffer instanceof ArrayBuffer) || data.byteLength !== data.buffer.byteLength)
      throw Error('Unexpected galactic light buffer')
    result.light = { ms, digest: await digest(data.buffer) }
    return result
  } finally {
    light.dispose()
    voyage.dispose()
    jobs.dispose()
  }
}
