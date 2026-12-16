import type { JobPool } from './contracts'

interface Target {
  face: number
  level: number
  col: number
  row: number
  epoch: number
  data: Float64Array | undefined
}

interface Selection {
  plan: readonly Target[]
  key: string
  radius: number
  seed: number
  length: number
  limit: number
  stats: { resident: number; peak: number; pending: number; failed: number; cancelled: number }
}

interface Lane {
  pool: JobPool
  busy: boolean
  target?: Target | undefined
  shared?: SharedArrayBuffer | undefined
}

/**
 * Borrow distinct W1 pools with exclusive terrain lanes. Reuse this controller
 * across world changes. A stale job drains normally: AbortError alone does
 * not imply that its writer has stopped or that its bytes are reclaimable.
 */
export function createTerrainQueue(
  pools: readonly JobPool[],
  { shared = false, tilesPerUpdate = 16 } = {},
) {
  if (![1, 2, 4].includes(pools.length) || new Set(pools).size !== pools.length)
    throw new RangeError('Expected one, two or four distinct terrain lanes')
  if (!Number.isInteger(tilesPerUpdate) || tilesPerUpdate < 1 || tilesPerUpdate > 32)
    throw new RangeError('Invalid terrain transfer allowance')
  if (shared && typeof SharedArrayBuffer === 'undefined')
    throw new Error('Shared memory unavailable')
  const lanes: Lane[] = pools.map((pool) => ({ pool, busy: false }))
  const counts = {
    running: 0,
    detached: 0,
    submitted: 0,
    discarded: 0,
    suspended: false,
    residentBytes: 0,
    outstandingBytes: 0,
    parameterBytes: 0,
    peakBytes: 0,
    peakSlots: 0,
  }
  let owner: Selection | undefined
  let cursor = 0,
    remaining = 0,
    bytes = 0

  function account() {
    const resident = owner?.stats.resident ?? 0
    counts.residentBytes = resident * bytes
    counts.outstandingBytes = counts.running * bytes
    // Charge both the input and its W1 snapshot (transferred, not copied again).
    counts.parameterBytes = 80 * counts.running
    counts.peakBytes = Math.max(
      counts.peakBytes,
      counts.residentBytes + counts.outstandingBytes + counts.parameterBytes,
    )
    counts.peakSlots = Math.max(counts.peakSlots, resident + counts.running)
  }

  function finish(lane: Lane, data?: Float64Array) {
    const tile = lane.target
    const slot = lane.shared
    lane.busy = false
    lane.target = lane.shared = undefined
    counts.running--
    if (!tile) {
      counts.detached--
      counts.discarded++
    } else {
      const { stats, length } = owner!
      if (
        data instanceof Float64Array &&
        data.length === length &&
        data.buffer.byteLength === bytes &&
        (slot
          ? data.buffer === slot &&
            data.byteOffset === 8 &&
            Atomics.load(new Int32Array(slot, 0, 1), 0) === 1
          : data.buffer instanceof ArrayBuffer)
      ) {
        tile.data = data
        stats.resident++
        stats.pending--
        stats.peak = Math.max(stats.peak, stats.resident)
      } else stats.failed++ // cursor already passed this tile, retry next update
    }
    account()
    pump()
  }

  function requested(tile: Target) {
    for (const lane of lanes) if (lane.target === tile) return true
    return false
  }

  function pump() {
    if (!owner || !remaining || !owner.stats.pending) return
    const { plan, stats, limit, seed, key, radius } = owner
    for (const lane of lanes) {
      if (!remaining || stats.resident + counts.running >= limit) break
      if (lane.busy) continue
      let tile: Target | undefined
      while (cursor < plan.length) {
        const candidate = plan[cursor++]!
        if (!candidate.data && !requested(candidate)) {
          tile = candidate
          break
        }
      }
      if (!tile) return
      lane.target = tile
      lane.busy = true
      counts.running++
      remaining--
      const id = ++counts.submitted
      account()
      try {
        const params = new Float64Array([radius, tile.face, tile.level, tile.col, tile.row])
        const slot = (lane.shared = shared ? new SharedArrayBuffer(bytes) : undefined)
        lane.pool
          .submit({ domain: 'terrain', id, params, key, seed, ...(slot && { shared: slot }) })
          .then(
            (data) => finish(lane, data),
            () => finish(lane),
          )
      } catch {
        finish(lane)
      }
    }
  }

  function detach(epoch?: number) {
    for (const lane of lanes) {
      if (!lane.target || lane.target.epoch === epoch) continue
      lane.target = undefined // sever before C405 can reuse a Tile, even for the same address
      owner!.stats.cancelled++
      counts.detached++
    }
  }

  function attach(pool: JobPool, selection: Selection) {
    const size = selection.length * 8 + (shared ? 8 : 0)
    if (owner || pool !== lanes[0]!.pool || (bytes && size !== bytes))
      throw new Error('Incompatible terrain owner')
    owner = selection
    bytes = size
    account()
    return {
      update(epoch: number) {
        detach(epoch)
        account()
        cursor = 0
        // Even replies carried across the frame boundary consume the allowance.
        remaining = counts.suspended ? 0 : Math.max(0, tilesPerUpdate - counts.running)
        pump()
      },
      dispose() {
        if (owner !== selection) return
        detach()
        owner = undefined
        remaining = 0
        account()
      },
    }
  }

  return {
    attach,
    suspend(value: boolean) {
      counts.suspended = value
      remaining = 0 // resume only with a fresh plan
    },
    stats: (): Readonly<typeof counts> => counts,
  }
}

export type TerrainQueue = ReturnType<typeof createTerrainQueue>
