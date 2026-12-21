import type { JobPool, Random, Star, Stats, Universe, Vec3 } from '../core/contracts'
import { createCells } from './cells'
import { flightBinary } from './flightBinary'
import {
  formSystem,
  formUnknownStart,
  observedDwarf,
  supportsPrimary,
  UnsupportedPrimary,
} from './formation'
import {
  needsCatalogue,
  observed,
  rank,
  readWindow,
  skyDepth,
  thin,
  wait,
  type Candidate,
} from './skyDepth'
import { skyRetention } from './skyRetention'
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

const tie = (a: Candidate, b: Candidate) =>
  a.star.id < b.star.id ? -1 : a.star.id > b.star.id ? 1 : 0
const distance = (a: Candidate, b: Candidate) => a.square - b.square || tie(a, b)
const dimness = (a: Candidate, b: Candidate) => a.dimness - b.dimness || tie(a, b)

// Partition the dense field around the cutoff. Only sort the prefix we
// publish. Fall back to the full sort if too many poor pivots accumulate.
function takeHalf(rows: Candidate[], compare: typeof distance) {
  const count = budget / 2
  let lo = 0,
    hi = rows.length - 1,
    work = rows.length * 4
  while (lo < hi) {
    work -= hi - lo + 1
    if (work < 0) return rows.sort(compare).splice(0, count)
    const pivot = rows[(lo + hi) >>> 1]!
    let i = lo,
      j = hi
    while (i <= j) {
      while (compare(rows[i]!, pivot) < 0) i++
      while (compare(rows[j]!, pivot) > 0) j--
      if (i <= j) {
        const tmp = rows[i]!
        rows[i++] = rows[j]!
        rows[j--] = tmp
      }
    }
    if (count <= j) hi = j
    else if (count > i) lo = i
    else break
  }
  return rows.splice(0, count).sort(compare)
}

function select(rows: Candidate[]) {
  if (rows.length <= budget) return rows.sort(distance)
  // Guarantee half for proximity, then fill from the brightest remaining.
  // This retains the brightest half even when the two lists overlap.
  return takeHalf(rows, distance).concat(takeHalf(rows, dimness))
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
  // A Voyage always supplies its generation lifetime. Standalone C603
  // previews without one keep the original local stencil and job budget.
  const depth = startup && skyDepth(random.fork('sky/depth/1'), cells.sampleCell)
  const lifetime = new AbortController()
  const live = lifetime.signal
  let records = new WeakMap<Star, Star>()
  let home = sol.star
  let active: AbortController | undefined
  let last: { eye: Vec3; primaryId: string; batch: readonly Star[] } | undefined
  let candidates = 0
  let selected = 0
  let timing: Stats = {}
  let trims = 0

  // Orbiting a world can leave the same field on screen for hours. Keep
  // the published stars and verified catalogue image, but let the decoded
  // rows and generation plan go cold when nobody has asked for another field.
  const idle = skyRetention(() => {
    if (live.aborted || active) return
    if (!cells.trim()) return touched()
    depth?.dispose()
    trims++
  })
  function touched() {
    if (depth && !live.aborted && !active) idle.schedule()
  }

  // Never retain a history of visited cells. A borrowed seven-field star
  // authenticates its source only in the instance that issued it.
  function project(raw: Star): Star {
    const { id, name, position, spectralClass, absoluteMagnitude, temperature, mass } = raw
    if (id === 'sun') return sol.star
    const generated = id.startsWith('gen/')
    const star = generated
      ? raw
      : Object.freeze({ id, name, position, spectralClass, absoluteMagnitude, temperature, mass })
    // Only a possible HYG primary needs its private component and spectrum
    // evidence for synchronous system(). The other projections are already
    // sufficient to reject them, even after the decoded catalogue retires.
    records.set(star, generated || observedDwarf(raw) ? raw : star)
    return star
  }

  function canVisit(star: Star) {
    live.throwIfAborted()
    if (star === sol.star) return true
    const raw = records.get(star)
    return !!raw && supportsPrimary(raw, raw.id === home.id)
  }

  function formation(star: Star, starterId = home.id) {
    live.throwIfAborted()
    const raw = records.get(star)
    if (!raw) throw new RangeError('Resolve this star in the current universe first')
    const result =
      raw.id === starterId
        ? formUnknownStart(raw, random)
        : flightBinary(formSystem(raw, random), random)
    records.set(result.system.star, raw)
    return result
  }

  // Atlas search includes Sol and coincident components even when the sky
  // is elsewhere. Defer system generation until an ID is selected.
  async function catalogue(signal?: AbortSignal) {
    const current = signal ? AbortSignal.any([signal, live]) : live
    current.throwIfAborted()
    touched()
    const local = await wait(cells.observations(), current)
    current.throwIfAborted()
    return Object.freeze(local.map(project))
  }

  async function lookup(id: string, signal?: AbortSignal, starterId = home.id) {
    const current = signal ? AbortSignal.any([signal, live]) : live
    current.throwIfAborted()
    if (id !== 'sun') touched()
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
        result = formation(star, starterId)
      } catch (error) {
        if (!(error instanceof UnsupportedPrimary)) throw error
      }
    }
    const destination = Object.freeze({
      star,
      label,
      available: star === sol.star || !!result,
      estimates: result?.estimates,
      startId: result?.startId ?? null,
    })
    return { destination, system: star === sol.star ? sol : result?.system }
  }

  async function resolve(id: string, signal?: AbortSignal) {
    return (await lookup(id, signal))?.destination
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
      if (star.id === primaryId || star.temperature <= 0) return
      const row = rank(star, eye)
      if (!star.id.startsWith('hyg/') || observed(row)) rows.push(row)
    }
    try {
      // A burst of camera updates in one turn should start only the last
      // request, rather than filling the shared job queue with obsolete work.
      await Promise.resolve()
      current.throwIfAborted()
      if (
        last &&
        last.primaryId === primaryId &&
        last.eye.x === x &&
        last.eye.y === y &&
        last.eye.z === z
      )
        return last.batch
      const start = performance.now()
      if (needsCatalogue(eye)) {
        const local = await wait(cells.observations(), current)
        current.throwIfAborted()
        for (const star of local) add(star)
      } else add(sol.star)

      const local = performance.now()
      // A 5³ stencil fits in the 128-cell LRU. Clip signed edges, never wrap.
      const stencil: [number, number, number][] = []
      for (let a = Math.max(-32768, i - 2); a <= Math.min(32767, i + 2); a++)
        for (let b = Math.max(-32768, j - 2); b <= Math.min(32767, j + 2); b++)
          for (let c = Math.max(-32768, k - 2); c <= Math.min(32767, k + 2); c++)
            stencil.push([a, b, c])
      // Rank dense groups incrementally between worker replies.
      const width = depth ? 16 : 1
      for (let n = 0; n < stencil.length; n += width) {
        const groups = await readWindow(stencil.slice(n, n + width), current, (axes) =>
          depth ? cells.sampleCell(...axes, current) : cells.cell(...axes),
        )
        current.throwIfAborted()
        for (const group of groups)
          for (const star of group) if (star.id.startsWith('gen/')) add(star)
      }
      const extended = performance.now()
      // Keep the existing nearest and brightest guarantees in a dense
      // core. Only sparse neighbourhoods need a deeper search.
      const deeper = depth && rows.length < budget
      const commit = deeper ? await wait(depth.extend(eye, current, add), current) : depth?.dispose
      current.throwIfAborted()
      const ranked = performance.now()
      const count = rows.length
      const batch = select(deeper ? thin(rows, eye) : rows).map(({ star }) => project(star))
      commit?.()
      timing = {
        catalogueMs: local - start,
        stencilMs: extended - local,
        depthMs: ranked - extended,
        selectMs: performance.now() - ranked,
      }
      candidates = count
      selected = batch.length
      if (depth) last = { eye, primaryId, batch }
      return Object.freeze(batch)
    } finally {
      request.abort()
      if (active === request) {
        active = undefined
        touched()
      }
    }
  }

  function dispose() {
    startup?.removeEventListener('abort', dispose)
    idle.cancel()
    lifetime.abort()
    active?.abort()
    active = undefined
    last = undefined
    cells.dispose()
    depth?.dispose()
    records = new WeakMap()
    candidates = selected = 0
    timing = {}
  }

  // Recompute the assisted home from the same seed on every Unknown load.
  // Search in slot order outside HYG, with a hard limit even on empty jobs.
  let starter: Star | undefined
  async function findStarter(current: AbortSignal) {
    current.throwIfAborted()
    if (starter) return starter
    for (let i = 10; i < 42; i++) {
      const stars = await wait(cells.cell(i, -1, 1), current)
      current.throwIfAborted()
      const first = stars.find((star) => /^[FGKM] V$/.test(star.spectralClass))
      if (first) {
        starter = project(first)
        return starter
      }
    }
    throw new RangeError('No generated home found')
  }
  if (unknown) {
    try {
      home = await findStarter(startup ?? live)
      formation(home)
    } catch (error) {
      dispose()
      throw error
    }
  }

  const universe: Universe = {
    sol,
    async cell(x, y, z) {
      live.throwIfAborted()
      touched()
      const group = await wait(cells.cell(x, y, z), live)
      live.throwIfAborted()
      return Object.freeze(group.map(project))
    },
    system(star) {
      live.throwIfAborted()
      return star === sol.star ? sol : formation(star).system
    },
    stats: () => ({
      ...cells.stats(),
      ...depth?.stats(),
      ...timing,
      cacheTrims: trims,
      sampling: !!active,
      candidates,
      selected,
    }),
    dispose,
  }
  startup?.addEventListener('abort', dispose, { once: true })
  return { ...universe, home, canVisit, resolve, sample, catalogue, lookup, live, findStarter }
}
