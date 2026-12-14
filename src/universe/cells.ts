import type { JobPool, Random, Star, Subsystem, Universe } from '../core/contracts'
import type { loadCatalogue } from './catalogue'
import { address, capacity, cellKey, classes, sideMetres, starId, stride } from './starSchema'

type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>
type Stars = readonly Star[]

function decode(key: string, data: Float64Array, a: number, b: number, c: number) {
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
  byId(id: string): Promise<Star | undefined>
  observations(): Promise<Stars>
}

/** Internal to W3. The root owns the job pool. */
export function createCells(random: Random, jobs: JobPool, sun: Star): Cells {
  const seed = random.fork('stars/1').uint32()
  const cache = new Map<string, Stars>()
  const pending = new Map<string, Promise<Stars>>()
  const controller = new AbortController()
  const { signal } = controller
  let catalogue: Promise<Catalogue> | undefined
  let submitted = 0
  let hits = 0
  let joins = 0

  function local() {
    if (!catalogue) {
      catalogue = import('./catalogue')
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

  async function load(key: string, x: number, y: number, z: number) {
    const [hyg, data] = await Promise.all([
      near(x) + near(y) + near(z) <= 100 ? local() : undefined,
      far(x) + far(y) + far(z) > 100
        ? jobs.submit(
            {
              id: ++submitted,
              seed,
              domain: 'stars',
              key,
              params: new Float64Array([x, y, z]),
            },
            signal,
          )
        : undefined,
    ])
    signal.throwIfAborted()
    const observations = hyg?.cell(x, y, z) ?? []
    const stars = Object.freeze(
      data ? [...observations, ...decode(key, data, x, y, z)] : observations,
    )
    if (cache.size === 128) cache.delete(cache.keys().next().value!)
    cache.set(key, stars)
    return stars
  }

  async function cell(x: number, y: number, z: number) {
    signal.throwIfAborted()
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
      return active
    }
    if (pending.size >= 32) throw new RangeError('Too many pending star cells')
    const task = load(key, x, y, z).finally(() => pending.delete(key))
    pending.set(key, task)
    return task
  }

  return {
    cell,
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
      submitted,
      hits,
      joins,
      pending: pending.size,
      cached: cache.size,
      catalogue: !!catalogue,
      disposed: signal.aborted,
    }),
    dispose() {
      controller.abort()
      catalogue = undefined
      pending.clear()
      cache.clear()
    },
  }
}
