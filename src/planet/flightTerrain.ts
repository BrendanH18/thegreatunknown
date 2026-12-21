import type { Body, Random } from '../core/contracts'
import { createJobs } from '../core/jobs'
import { createTerrainQueue } from '../core/terrainQueue'
import type { SurfacePass } from '../render/surfacePass'
import { flightGround, flightSeeds, hasFlightGround } from './flightGround'
import { detailBytes } from './ground/material'
import { createTerrainView, terrainBudget } from './ground/view'
import { landingLight } from '../../shaders/render/landingLight'

function lane() {
  return createJobs(
    () => new Worker(new URL('../workers/terrain.worker.ts', import.meta.url), { type: 'module' }),
  )
}

/** One owner per flight. The renderer releases its previous visit before
 * attaching another. Detached requests still occupy their original lanes
 * until they finish, even on an immediate return to the previous body. */
export function createFlightTerrain(seed: number, random: Random, measureCover = false) {
  const pool = lane()
  const other = lane()
  const queue = createTerrainQueue([pool, other], {
    shared: globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined',
  })
  const ground = flightGround(seed)
  const seedFor = flightSeeds(seed)
  let current: SurfacePass | undefined
  let generation = 0
  let disposed = false

  function pass(body: Body): SurfacePass | undefined {
    if (disposed) return
    if (current?.body === body) return current
    current = undefined
    if (!hasFlightGround(body)) return
    const lighting = !measureCover && landingLight()
    current = {
      body,
      seed: seedFor(body),
      generation: ++generation,
      random,
      pool,
      queue,
      measureCover,
      ...(lighting && { lighting }),
      createTerrainView,
      terrainBudget,
      detailBytes,
      ground,
    }
    return current
  }

  function dispose() {
    if (disposed) return
    disposed = true
    current = undefined
    queue.suspend(true)
    pool.dispose()
    other.dispose()
  }
  return { pass, dispose }
}
