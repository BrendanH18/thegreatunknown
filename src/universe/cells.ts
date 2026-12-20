import { localSky, type Reader } from '../../tools/universe/return-catalogue/hold'
import type { Job, JobPool, Random, Star, Subsystem, Universe } from '../core/contracts'
import { createRandom } from '../core/random'
import type { loadCatalogue } from './catalogue'
import { count, expectation } from './density'
import { pack, packetLimit, unpack, width, type SparseCell } from './skyPackets'
import { address, capacity, cellKey, classes, sideMetres, starId, stride } from './starSchema'

type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>
type Stars = readonly Star[]

interface Packet {
  sample: AbortSignal
  owner: AbortController
  cells: SparseCell[]
  task: Promise<Stars[]>
}

export function decode(key: string, data: Float64Array, a: number, b: number, c: number) {
  if (data.length % stride || data.length > capacity * stride) throw new Error('Bad stars length')
  const stars: Star[] = []
  let previous = -1
  for (let i = 0; i < data.length; i += stride) {
    const slot = data[i]!
    const x = data[i + 1]!,
      y = data[i + 2]!,
      z = data[i + 3]!
    const spectralClass = classes[data[i + 4]!]
    const mass = data[i + 5]!,
      temperature = data[i + 6]!,
      absoluteMagnitude = data[i + 7]!
    if (
      !Number.isInteger(slot) ||
      slot <= previous ||
      slot >= capacity ||
      !spectralClass ||
      !Number.isFinite(mass) ||
      mass <= 0 ||
      !Number.isFinite(temperature) ||
      temperature < 0 ||
      !Number.isFinite(absoluteMagnitude) ||
      x * x + y * y + z * z <= 100 * sideMetres * sideMetres ||
      Math.floor(x / sideMetres) !== a ||
      Math.floor(y / sideMetres) !== b ||
      Math.floor(z / sideMetres) !== c
    )
      throw new Error('Bad generated star')
    previous = slot
    stars.push(
      Object.freeze({
        id: starId(key, slot),
        name: 'TGU ' + key + ' ' + slot,
        position: Object.freeze({ x, y, z }),
        spectralClass,
        mass,
        temperature,
        absoluteMagnitude,
      }),
    )
  }
  return stars
}

// Squared distances to the closest and farthest faces along one axis,
// in cells. Include tangencies in catalogue requests.
function near(axis: number) {
  const d = Math.max(0, axis, -axis - 1)
  return d * d
}
function far(axis: number) {
  const d = Math.max(axis + 1, -axis)
  return d * d
}

interface Cells extends Pick<Universe, 'cell'>, Subsystem {
  trim(): boolean
  sampleCell(x: number, y: number, z: number, signal: AbortSignal): Stars | Promise<Stars>
  byId(id: string): Promise<Star | undefined>
  observations(): Promise<Stars>
}

// Private opt-in adapter, absent from the ordinary Voyage and JobPool.
export const skyLane = Symbol('sky lane')
export interface CellJobs extends JobPool {
  readonly [localSky]?: Reader
  readonly [skyLane]?: Subsystem & {
    read(job: Job, owner: AbortSignal, sample: AbortSignal): Promise<Stars>
  }
}

/** Internal to W3. The root owns the job pool. */
export function createCells(random: Random, jobs: CellJobs, sun: Star): Cells {
  const batches = jobs[skyLane]
  const seed = random.fork('stars/1').uint32()
  const cache = new Map<string, Stars>()
  const pending = new Map<
    string,
    { task: Promise<Stars>; share(): void; owner: AbortController | undefined }
  >()
  const root = createRandom(seed)
  const controller = new AbortController()
  const { signal } = controller
  let catalogue: Promise<Catalogue> | undefined
  let observed: Catalogue | undefined
  let reopen: Catalogue['reopen'] | undefined
  let submitted = 0
  let hits = 0
  let joins = 0
  let skipped = 0
  let abandoned = 0
  let waiting: Packet | undefined
  let packets = 0,
    packetCells = 0,
    packetPeakBytes = 0

  // Finish the original empty-cell test to size sparse packets. Dense
  // reads go straight to the worker with the original capacity bound.
  function bound(key: string, x: number, y: number, z: number) {
    const { mean } = expectation(x, y, z)
    if (mean >= 24) return capacity
    const n = count(mean, root.fork('stars/1/' + key).next())
    if (!n) skipped++
    return n
  }

  async function readCatalogue() {
    if (reopen) return reopen()
    const held = jobs[localSky]
    if (held) return held(sun, signal)
    const { loadCatalogue } = await import('./catalogue')
    signal.throwIfAborted()
    return loadCatalogue(sun, signal)
  }

  function local() {
    if (!catalogue) {
      catalogue = readCatalogue().then(
        (hyg) => {
          signal.throwIfAborted()
          observed = hyg
          return hyg
        },
        (error: unknown) => {
          // A failed one-shot handover must never fall back to the network.
          if (reopen || !jobs[localSky]) catalogue = undefined
          throw error
        },
      )
    }
    return catalogue
  }

  function remember(key: string, stars: Stars) {
    if (cache.size === 128) cache.delete(cache.keys().next().value!)
    cache.set(key, stars)
    return stars
  }

  function startPacket(sample: AbortSignal): Packet {
    const id = submitted
    const owner = new AbortController()
    const cells: SparseCell[] = []
    // A joined atlas or authority read keeps the packet alive. Discard
    // its unshared siblings immediately, even if the worker stalls.
    function cancel() {
      let needed = false
      for (const cell of cells) {
        if (cell.shared) needed = true
        else if (pending.get(cell.key)?.owner === owner) {
          pending.delete(cell.key)
          abandoned++
        }
      }
      if (!needed) owner.abort()
    }
    async function send() {
      // All four lanes can fill synchronously, including after a cached
      // or empty cell. Never wait for an unrelated atlas read.
      await Promise.resolve()
      if (waiting?.owner === owner) waiting = undefined
      try {
        owner.signal.throwIfAborted()
        const job = pack(id, seed, cells)
        packets++
        packetCells += cells.length
        const [data, hyg] = await Promise.all([
          jobs.submit(job, owner.signal),
          cells.some((cell) => cell.mixed) ? local() : undefined,
        ])
        owner.signal.throwIfAborted()
        const groups = unpack(job, cells, data, decode)
        packetPeakBytes = Math.max(packetPeakBytes, data.byteLength)
        return groups.map((group, index) => {
          const { key, x, y, z, mixed } = cells[index]!
          const stars = Object.freeze(mixed ? [...hyg!.cell(x, y, z), ...group] : group)
          if (pending.get(key)?.owner === owner) remember(key, stars)
          return stars
        })
      } finally {
        sample.removeEventListener('abort', cancel)
        for (const { key } of cells) if (pending.get(key)?.owner === owner) pending.delete(key)
      }
    }
    sample.addEventListener('abort', cancel, { once: true })
    return { owner, sample, cells, task: send() }
  }

  async function load(
    key: string,
    x: number,
    y: number,
    z: number,
    hygCell: boolean,
    limit: number,
    current: AbortSignal,
    request?: AbortSignal,
  ) {
    function submit() {
      const job: Job = {
        id: ++submitted,
        seed,
        domain: 'stars',
        key,
        params: new Float64Array([x, y, z]),
      }
      return request && batches ? batches.read(job, current, request) : jobs.submit(job, current)
    }
    const [hyg, data] = await Promise.all([
      hygCell ? local() : undefined,
      limit ? submit() : undefined,
    ])
    current.throwIfAborted()
    if (limit && !(request && batches) && !(data instanceof Float64Array))
      throw new Error('Invalid star payload')
    const observations = hyg?.cell(x, y, z) ?? []
    const generated = data instanceof Float64Array ? decode(key, data, x, y, z) : data
    const stars = Object.freeze(generated ? [...observations, ...generated] : observations)
    return remember(key, stars)
  }

  function read(x: number, y: number, z: number, request?: AbortSignal) {
    signal.throwIfAborted()
    request?.throwIfAborted()
    const key = cellKey(x, y, z)
    const cached = cache.get(key)
    if (cached) {
      hits++
      cache.delete(key)
      cache.set(key, cached)
      return cached
    }
    const active = pending.get(key)
    if (active) {
      joins++
      active.share()
      return active.task
    }
    if (pending.size >= 32) throw new RangeError('Too many pending star cells')
    const hygCell = near(x) + near(y) + near(z) <= 100
    const limit = far(x) + far(y) + far(z) <= 100 ? 0 : request ? bound(key, x, y, z) : capacity
    if (!limit && !hygCell) return remember(key, Object.freeze([]))
    if (!limit && observed && request) return remember(key, observed.cell(x, y, z))
    if (request && !batches && limit > 0 && limit <= packetLimit) {
      submitted++
      if (waiting?.sample !== request || waiting.cells.length === width)
        waiting = startPacket(request)
      const cell: SparseCell = { key, x, y, z, count: limit, mixed: hygCell }
      const index = waiting.cells.push(cell) - 1
      const task = waiting.task.then((groups) => {
        if (!cell.shared) request.throwIfAborted()
        return groups[index]!
      })
      pending.set(key, {
        task,
        owner: waiting.owner,
        share() {
          cell.shared = true
        },
      })
      return task
    }
    // Only unshared sky work can be withdrawn from the FIFO. An atlas
    // join promotes that read to Voyage lifetime. An old writer cannot
    // cache a late reply or delete a same-key retry.
    const owner = request && new AbortController()
    function share() {
      request?.removeEventListener('abort', cancel)
    }
    function cancel() {
      pending.delete(key)
      abandoned++
      owner!.abort()
    }
    const current = owner?.signal ?? signal
    const task = load(key, x, y, z, hygCell, limit, current, request).finally(() => {
      share()
      if (pending.get(key)?.task === task) pending.delete(key)
    })
    pending.set(key, { task, share, owner })
    if (request?.aborted) cancel()
    else request?.addEventListener('abort', cancel, { once: true })
    return task
  }

  const cell = async (x: number, y: number, z: number) => read(x, y, z)

  return {
    cell,
    sampleCell: read,
    trim() {
      if (pending.size || (catalogue && !observed)) return false
      cache.clear()
      if (observed) {
        observed.releaseIndexes()
        reopen = observed.reopen
        observed = catalogue = undefined
      }
      return true
    },
    async observations() {
      signal.throwIfAborted()
      const hyg = await local()
      signal.throwIfAborted()
      return hyg.all
    },
    async byId(id) {
      signal.throwIfAborted()
      if (id === 'sun' || /^hyg\/[1-9]\d{0,5}$/.test(id)) {
        const hyg = await local()
        signal.throwIfAborted()
        return hyg.byId(id)
      }
      return (await cell(...address(id))).find((star) => star.id === id)
    },
    stats: () => ({
      ...batches?.stats(),
      packets,
      packetCells,
      packetPeakBytes,
      submitted,
      hits,
      joins,
      skipped,
      abandoned,
      pending: pending.size,
      cached: cache.size,
      catalogue: !!catalogue,
      disposed: signal.aborted,
    }),
    dispose() {
      controller.abort()
      waiting = undefined
      for (const { owner } of pending.values()) owner?.abort()
      batches?.dispose()
      reopen = undefined
      observed = undefined
      catalogue = undefined
      pending.clear()
      cache.clear()
    },
  }
}
