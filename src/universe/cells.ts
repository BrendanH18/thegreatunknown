import { localSky, type Reader } from '../../tools/universe/return-catalogue/hold'
import type { Job, JobPool, Random, Star, Subsystem, Universe } from '../core/contracts'
import { createRandom } from '../core/random'
import type { loadCatalogue } from './catalogue'
import { decay, expectation } from './density'
import { address, capacity, cellKey, classes, sideMetres, starId, stride } from './starSchema'

type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>
type Stars = readonly Star[]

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
  sampleCell(x: number, y: number, z: number, signal: AbortSignal): Promise<Stars>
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
  let submitted = 0
  let hits = 0
  let joins = 0
  let skipped = 0
  let abandoned = 0

  // First comparison of v1's inverse Poisson CDF. Forking positions
  // and profiles never advances the count stream. At high density just
  // submit directly. Even an empty draw can have HYG observations.
  function empty(key: string, x: number, y: number, z: number) {
    const { mean } = expectation(x, y, z)
    if (mean >= 24 || root.fork('stars/1/' + key).next() >= decay(mean)) return false
    skipped++
    return true
  }

  function local() {
    if (!catalogue) {
      const held = jobs[localSky]
      catalogue = held
        ? held(sun, signal)
        : import('./catalogue')
            .then(({ loadCatalogue }) => {
              signal.throwIfAborted()
              return loadCatalogue(sun, signal)
            })
            .catch((error) => {
              catalogue = undefined
              throw error
            })
    }
    return catalogue
  }

  function remember(key: string, stars: Stars) {
    if (cache.size === 128) cache.delete(cache.keys().next().value!)
    cache.set(key, stars)
    return stars
  }

  async function load(
    key: string,
    x: number,
    y: number,
    z: number,
    hygCell: boolean,
    generate: boolean,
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
      generate ? submit() : undefined,
    ])
    current.throwIfAborted()
    if (generate && !(request && batches) && !(data instanceof Float64Array))
      throw new Error('Invalid star payload')
    const observations = hyg?.cell(x, y, z) ?? []
    const generated = data instanceof Float64Array ? decode(key, data, x, y, z) : data
    const stars = Object.freeze(generated ? [...observations, ...generated] : observations)
    return remember(key, stars)
  }

  async function read(x: number, y: number, z: number, request?: AbortSignal) {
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
    const generate = far(x) + far(y) + far(z) > 100 && !(request && empty(key, x, y, z))
    if (!generate && !hygCell) return remember(key, Object.freeze([]))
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
    const task = load(key, x, y, z, hygCell, generate, current, request).finally(() => {
      share()
      if (pending.get(key)?.task === task) pending.delete(key)
    })
    pending.set(key, { task, share, owner })
    if (request?.aborted) cancel()
    else request?.addEventListener('abort', cancel, { once: true })
    return task
  }

  const cell = (x: number, y: number, z: number) => read(x, y, z)

  return {
    cell,
    sampleCell: read,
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
      for (const { owner } of pending.values()) owner?.abort()
      batches?.dispose()
      catalogue = undefined
      pending.clear()
      cache.clear()
    },
  }
}
