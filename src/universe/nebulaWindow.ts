import type { Vec3, Voyage } from '../core/contracts'
import NebulaWorker from './nebulaWindow.worker?worker&inline'
import { nebulaCell, type Complex } from './nebulae'
import { width, height, sphere, clip, depth, type Field } from './nebulaWindowField'
import { sideMetres as range, cellKey } from './starSchema'

type Point = Readonly<Vec3>

export interface NebulaPacket {
  readonly seed: number
  readonly revision: number
  readonly eye: Point
  readonly range: number
  readonly width: number
  readonly height: number
  readonly sources: readonly Complex[]
  /** Borrow read-only. RGBA = Hα, Hβ (µW m⁻² sr⁻¹), τV, transmission V.
   * Eye to sky J2000 ecliptic. Centres at u=0.5+atan2(y,x)/2π (repeat),
   * v=0.5+asin(normalized z)/π (clamp). Row zero faces south. */
  readonly data: Float32Array
}

function cell(p: Point): [number, number, number] {
  const i = Math.floor(p.x / range),
    j = Math.floor(p.y / range),
    k = Math.floor(p.z / range)
  cellKey(i, j, k)
  return [i, j, k]
}

function separation(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** Conservative travel policy, not an error guarantee. Rotation costs nothing. */
export function needsRefresh(packet: NebulaPacket, eye: Point) {
  cell(eye)
  // At most 1% of the minimum knot radius, including just outside support.
  return separation(packet.eye, eye) >= range * 0.00038
}

function local(eye: Point, sources: readonly Complex[]): Field {
  const gas: Field['gas'] = [],
    dust: Field['dust'] = []
  for (const source of sources) {
    if (source.emissivity && separation(source.centre, eye) < range + source.radius)
      gas.push(sphere(source.centre, eye, source.radius, source.emissivity * 1e6))
    for (const knot of source.dust)
      if (separation(knot.position, eye) < range + knot.radius)
        dust.push(sphere(knot.position, eye, knot.radius, knot.extinction))
  }
  return { gas, dust }
}

// Reuse the eye-relative knots between star lookups. No retained packet or
// shared mutable scratch across windows. Works on structured clones too.
const stars = new WeakMap<NebulaPacket, Field['dust']>()
export function starTransmission(packet: NebulaPacket, starPosition: Point) {
  const x = starPosition.x - packet.eye.x,
    y = starPosition.y - packet.eye.y,
    z = starPosition.z - packet.eye.z
  const length = Math.hypot(x, y, z)
  if (!Number.isFinite(length)) throw new RangeError('Invalid star position')
  if (length === 0) return 1
  let knots = stars.get(packet)
  if (!knots) {
    knots = local(packet.eye, packet.sources).dust
    stars.set(packet, knots)
  }
  let tau = 0
  for (const knot of knots)
    if (clip(knot, x / length, y / length, z / length, Math.min(1, length / range)))
      tau += depth(knot, 1)
  return Math.exp(-tau)
}

function cancelled() {
  return new DOMException('Nebula request interrupted', 'AbortError')
}

interface Work {
  eye: Point
  revision: number
  signal: AbortSignal
  cancel: () => void
  resolve: (p: NebulaPacket) => void
  reject: (reason: unknown) => void
}

/** One per live v1 Voyage. Latest eye wins. Dispose before retiring the Voyage. */
export function createNebulaWindow(voyage: Voyage) {
  if (voyage.authority.generatorVersion !== 1) throw new RangeError('Expected C303 v1')
  const seed = voyage.authority.seed
  let worker: Worker | undefined, active: Work | undefined, queued: Work | undefined
  let disposed = false,
    revision = 0,
    reads = 0,
    peakReads = 0,
    interrupted = 0,
    completed = 0,
    failed = 0
  let cached = new Map<string, Complex | undefined>()
  function stop() {
    worker?.terminate()
    worker = undefined
  }
  function render(field: Field, signal: AbortSignal) {
    return new Promise<Float32Array>((resolve, reject) => {
      signal.throwIfAborted()
      const task = (worker ??= new NebulaWorker())
      const timer = setTimeout(() => fail(new Error('Nebula field timed out')), 30_000)
      let settled = false
      function clear() {
        settled = true
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        task.onmessage = task.onerror = task.onmessageerror = null
      }
      function fail(error: unknown) {
        if (settled) return
        clear()
        stop()
        reject(error)
      }
      function abort() {
        fail(cancelled())
      }
      signal.addEventListener('abort', abort)
      task.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (settled) return
        if (!(data instanceof Float32Array) || data.length !== width * height * 4)
          return fail(new Error('Incomplete nebula field'))
        clear()
        resolve(data)
      }
      task.onerror = (e) => fail(new Error(e.message))
      task.onmessageerror = () => fail(new Error('Unreadable nebula field'))
      try {
        task.postMessage(field)
      } catch (error) {
        fail(error)
      }
    })
  }
  async function build({ eye, revision, signal }: Work): Promise<NebulaPacket> {
    const [i, j, k] = cell(eye)
    const cells = new Map<string, Complex | undefined>()
    const missing: [number, number, number][] = []
    // C1203 support < 2R < 0.914 range. No more distant cell can intersect.
    for (let x = Math.max(-32768, i - 2); x <= Math.min(32767, i + 2); x++)
      for (let y = Math.max(-32768, j - 2); y <= Math.min(32767, j + 2); y++)
        for (let z = Math.max(-32768, k - 2); z <= Math.min(32767, k + 2); z++) {
          const key = cellKey(x, y, z)
          cells.set(key, cached.get(key))
          if (!cached.has(key)) missing.push([x, y, z])
        }
    // Drain even a failed batch. C1203 cell reads cannot be aborted.
    for (let n = 0; n < missing.length; n += 4) {
      const results = await Promise.allSettled(
        missing.slice(n, n + 4).map(async (axes) => {
          peakReads = Math.max(peakReads, ++reads)
          try {
            cells.set(cellKey(...axes), await nebulaCell(voyage, ...axes))
          } finally {
            reads--
          }
        }),
      )
      signal.throwIfAborted()
      for (const result of results) if (result.status === 'rejected') throw result.reason
    }
    cached = cells
    const sources: Complex[] = []
    for (const c of cells.values())
      if (c && separation(c.centre, eye) < range + 2 * c.radius) sources.push(c)
    const data = await render(local(eye, sources), signal)
    signal.throwIfAborted()
    return Object.freeze({
      seed,
      revision,
      eye,
      range,
      width,
      height,
      sources: Object.freeze(sources),
      data,
    })
  }

  async function run(job: Work) {
    active = job
    try {
      const packet = await build(job)
      job.signal.throwIfAborted()
      completed++
      job.resolve(packet)
    } catch (error) {
      if (!job.signal.aborted) failed++
      job.reject(error)
    } finally {
      active = undefined
      if (queued) {
        const next = queued
        queued = undefined
        void run(next)
      }
    }
  }

  async function request(position: Point, signal?: AbortSignal) {
    if (disposed) throw cancelled()
    signal?.throwIfAborted()
    const eye = Object.freeze({ x: position.x, y: position.y, z: position.z })
    cell(eye)
    active?.cancel()
    queued?.cancel()
    const controller = new AbortController()
    function cancel() {
      if (controller.signal.aborted) return
      interrupted++
      controller.abort()
      if (queued?.cancel === cancel) {
        queued.reject(cancelled())
        queued = undefined
      }
    }
    signal?.addEventListener('abort', cancel)
    try {
      return await new Promise<NebulaPacket>((resolve, reject) => {
        const job = {
          eye,
          revision: ++revision,
          signal: controller.signal,
          cancel,
          resolve,
          reject,
        }
        if (active) queued = job
        else void run(job)
      })
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
  }
  return {
    request,
    stats: () => ({
      revision,
      completed,
      interrupted,
      failed,
      reads,
      peakReads,
      active: !!active,
      queued: !!queued,
      cells: cached.size,
      worker: !!worker,
      disposed,
    }),
    dispose() {
      disposed = true
      queued?.cancel()
      active?.cancel()
      stop()
      cached.clear()
    },
  }
}
