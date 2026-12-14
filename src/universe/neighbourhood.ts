import type { JobPool, Random, Star, Universe, Vec3 } from '../core/contracts'
import { createCells } from './cells'
import { decay } from './density'
import { formSystem, formUnknownStart } from './formation'
import { solarSystem } from './sol'
import { cellKey, sideMetres } from './starSchema'

const budget = 16_384

// The solar snapshot has mutable nested objects, unlike generated systems.
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}

// Stop waiting promptly even on a cold catalogue. Shared cell and catalogue
// requests may finish for other consumers. Only disposal cancels those jobs.
function wait<T>(task: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

function rank(star: Star, eye: Vec3) {
  const x = star.position.x - eye.x
  const y = star.position.y - eye.y
  const z = star.position.z - eye.z
  const square = x * x + y * y + z * z
  // Inverse apparent V flux up to a common scale. Shift by six magnitudes
  // to keep the exponent in the deterministic decay approximation's range.
  const dimness = square / decay(0.9210340371976183 * (star.absoluteMagnitude + 6))
  return { star, square, dimness }
}

type Candidate = ReturnType<typeof rank>

function select(rows: Candidate[]) {
  const tie = (a: Candidate, b: Candidate) =>
    a.star.id < b.star.id ? -1 : a.star.id > b.star.id ? 1 : 0
  rows.sort((a, b) => a.square - b.square || tie(a, b))
  if (rows.length <= budget) return rows
  // Guarantee half for proximity, then fill from the brightest remaining.
  // This retains the brightest half even when the two lists overlap.
  const nearest = rows.splice(0, budget / 2)
  rows.sort((a, b) => a.dimness - b.dimness || tie(a, b))
  return nearest.concat(rows.slice(0, budget / 2))
}

/** W3 only. One instance per seed and mode. The root owns the job pool. */
export async function createNeighbourhood(
  random: Random,
  jobs: JobPool,
  unknown = false,
  startup?: AbortSignal,
) {
  startup?.throwIfAborted()
  const sol = freeze(solarSystem())
  const cells = createCells(random, jobs, sol.star)
  const lifetime = new AbortController()
  const live = lifetime.signal
  let records = new WeakMap<Star, Star>()
  let home = sol.star
  let active: AbortController | undefined
  let candidates = 0
  let selected = 0

  // Never retain a history of visited cells. A borrowed seven-field star
  // authenticates its source only in the instance that issued it.
  function project(raw: Star): Star {
    const { id, name, position, spectralClass, absoluteMagnitude, temperature, mass } = raw
    if (id === 'sun') return sol.star
    const star = id.startsWith('gen/')
      ? raw
      : Object.freeze({ id, name, position, spectralClass, absoluteMagnitude, temperature, mass })
    records.set(star, raw)
    return star
  }

  function formation(star: Star) {
    live.throwIfAborted()
    const raw = records.get(star)
    if (!raw) throw new RangeError('Resolve this star in the current universe first')
    const result = raw.id === home.id ? formUnknownStart(raw, random) : formSystem(raw, random)
    records.set(result.system.star, raw)
    return result
  }

  // Atlas search includes Sol and coincident components even when the sky
  // is elsewhere. Defer system generation until an ID is selected.
  async function catalogue(signal?: AbortSignal) {
    const current = signal ? AbortSignal.any([signal, live]) : live
    current.throwIfAborted()
    const local = await wait(cells.observations(), current)
    current.throwIfAborted()
    return Object.freeze(local.map(project))
  }

  async function resolve(id: string, signal?: AbortSignal) {
    const current = signal ? AbortSignal.any([signal, live]) : live
    current.throwIfAborted()
    const raw = id === 'sun' ? sol.star : await wait(cells.byId(id), current)
    current.throwIfAborted()
    if (!raw) return undefined
    const star = project(raw)
    const label =
      id === 'sun'
        ? 'Sol'
        : id.startsWith('hyg/')
          ? 'HYG · estimated mass and temperature'
          : 'Generated · estimated properties'
    let result
    if (star !== sol.star) {
      try {
        result = formation(star)
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
      }
    }
    return Object.freeze({
      star,
      label,
      available: star === sol.star || !!result,
      estimates: result?.estimates,
      startId: result?.startId ?? null,
    })
  }

  async function sample(observer: Readonly<Vec3>, primaryId: string, signal?: AbortSignal) {
    live.throwIfAborted()
    signal?.throwIfAborted()
    const { x, y, z } = observer
    const eye = { x, y, z }
    const i = Math.floor(x / sideMetres)
    const j = Math.floor(y / sideMetres)
    const k = Math.floor(z / sideMetres)
    cellKey(i, j, k)
    active?.abort()
    const request = new AbortController()
    active = request
    const current = signal ? AbortSignal.any([request.signal, signal]) : request.signal
    const rows: Candidate[] = []
    function add(star: Star) {
      if (star.id !== primaryId && star.temperature > 0) rows.push(rank(star, eye))
    }
    try {
      // A burst of camera updates in one turn should start only the last
      // request, rather than filling the shared job queue with obsolete work.
      await Promise.resolve()
      current.throwIfAborted()
      // Include the entire local catalogue on both sides of the 100 ly
      // boundary. Beyond 200 ly even the nearest HYG row is over 100 ly away.
      if (x * x + y * y + z * z <= 400 * sideMetres * sideMetres) {
        const local = await wait(cells.observations(), current)
        current.throwIfAborted()
        for (const star of local) add(star)
      } else add(sol.star)

      // A 5³ stencil fits in the 128-cell LRU. Clip signed edges, never wrap.
      for (let a = Math.max(-32768, i - 2); a <= Math.min(32767, i + 2); a++)
        for (let b = Math.max(-32768, j - 2); b <= Math.min(32767, j + 2); b++)
          for (let c = Math.max(-32768, k - 2); c <= Math.min(32767, k + 2); c++) {
            current.throwIfAborted()
            const group = await wait(cells.cell(a, b, c), current)
            current.throwIfAborted()
            for (const star of group) if (star.id.startsWith('gen/')) add(star)
          }
      candidates = rows.length
      const batch = select(rows).map(({ star }) => project(star))
      selected = batch.length
      return Object.freeze(batch)
    } finally {
      if (active === request) active = undefined
    }
  }

  function dispose() {
    lifetime.abort()
    active?.abort()
    active = undefined
    cells.dispose()
    records = new WeakMap()
    candidates = selected = 0
  }

  // Recompute the assisted home from the same seed on every Unknown load.
  // Search in slot order outside HYG, with a hard limit even on empty jobs.
  if (unknown) {
    try {
      const current = startup ?? live
      for (let i = 10; i < 42; i++) {
        const stars = await wait(cells.cell(i, -1, 1), current)
        current.throwIfAborted()
        const first = stars.find((star) => /^[FGKM] V$/.test(star.spectralClass))
        if (first) {
          home = project(first)
          formation(home)
          break
        }
      }
      if (home === sol.star) throw new RangeError('No generated home found')
    } catch (error) {
      dispose()
      throw error
    }
  }

  const universe: Universe = {
    sol,
    async cell(x, y, z) {
      const group = await cells.cell(x, y, z)
      live.throwIfAborted()
      return Object.freeze(group.map(project))
    },
    system(star) {
      live.throwIfAborted()
      return star === sol.star ? sol : formation(star).system
    },
    stats: () => ({ ...cells.stats(), sampling: !!active, candidates, selected }),
    dispose,
  }
  return { ...universe, home, resolve, sample, catalogue }
}
