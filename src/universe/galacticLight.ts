import type { Vec3 } from '../core/contracts'
import GalacticWorker from './galacticLight.worker?worker&inline'
import { near, far, pc, rotate, galactic, integrate, type SkyRequest } from './galacticLightField'
import { cellKey, sideMetres } from './starSchema'

export interface GalacticPacket extends SkyRequest {
  readonly revision: number
  readonly height: number
  /** Stellar exclusion distance and ray limit in metres. */
  readonly near: number
  readonly far: number
  /** Read-only linear 650/550/450 nm proxies in µW m⁻² sr⁻¹ and τV.
   * As C1703, repeat u=.5+atan2(y,x)/(2π), clamp v=.5+asin(z)/π,
   * normalized ecliptic eye-to-sky directions, south row first. */
  readonly data: Float32Array
}

function validate(p: Readonly<Vec3>) {
  cellKey(Math.floor(p.x / sideMetres), Math.floor(p.y / sideMetres), Math.floor(p.z / sideMetres))
}

/** A one-parsec translation is a refresh hint. Reuse on rotation. */
export function needsRefresh(p: GalacticPacket, eye: Readonly<Vec3>) {
  validate(eye)
  return Math.hypot(eye.x - p.eye.x, eye.y - p.eye.y, eye.z - p.eye.z) >= pc
}

// Synchronous scratch. For a newly sampled stellar batch, outside the draw loop.
const column = new Float64Array(4)
/** Weight for an individual star. Apply C1703 separately out to 10 ly.
 * Zero beyond 250 ly, where the continuum takes over. The sky boundary adds
 * and debits distant HYG stars separately. */
export function pointTransmission(eye: Readonly<Vec3>, position: Readonly<Vec3>) {
  validate(eye)
  const x = position.x - eye.x,
    y = position.y - eye.y,
    z = position.z - eye.z
  const distance = Math.hypot(x, y, z)
  if (!Number.isFinite(distance)) throw new RangeError('Invalid star')
  if (distance > near) return 0
  if (distance <= sideMetres) return 1
  integrate(
    galactic(eye),
    rotate(x / distance, y / distance, z / distance),
    column,
    0,
    distance / pc,
  )
  return Math.exp(-column[3]!)
}

/** One owner. Coalesce synchronous bursts, terminate obsolete work, and
 * publish complete buffers only. No packet cache after transfer. */
export function createGalacticLight() {
  let worker: Worker | undefined
  let pending: (() => void) | undefined
  let cancel: (() => void) | undefined
  let scheduled = false,
    disposed = false
  let revision = 0,
    starts = 0,
    completed = 0,
    interrupted = 0,
    failed = 0,
    bytes = 0
  function stop() {
    worker?.terminate()
    worker = undefined
  }
  function wake() {
    scheduled = false
    const start = pending
    pending = undefined
    start?.()
  }
  function request(
    position: Readonly<Vec3>,
    width: SkyRequest['width'] = 256,
    signal?: AbortSignal,
  ) {
    return new Promise<GalacticPacket>((resolve, reject) => {
      if (disposed) throw new DOMException('Retired galactic light', 'AbortError')
      signal?.throwIfAborted()
      if (width !== 256 && width !== 512) throw new RangeError('Expected width 256 or 512')
      const eye = Object.freeze({ x: position.x, y: position.y, z: position.z })
      validate(eye)
      cancel?.()
      const id = ++revision
      const height = width / 2
      let timer: ReturnType<typeof setTimeout> | undefined
      function release() {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        cancel = pending = undefined
        if (worker) worker.onmessage = worker.onerror = worker.onmessageerror = null
      }
      function abort() {
        if (cancel !== abort) return
        interrupted++
        const running = !pending
        release()
        if (running) stop()
        reject(new DOMException('Superseded galactic light', 'AbortError'))
      }
      function fail(reason: unknown) {
        if (cancel !== abort) return
        failed++
        release()
        stop()
        reject(reason)
      }
      cancel = abort
      signal?.addEventListener('abort', abort)
      pending = () => {
        try {
          const task = (worker ??= new GalacticWorker())
          timer = setTimeout(() => fail(new Error('Galactic light timed out')), 30_000)
          task.onmessage = ({ data }: MessageEvent<unknown>) => {
            if (cancel !== abort) return
            if (!(data instanceof Float32Array) || data.length !== width * height * 4)
              return fail(new Error('Incomplete galactic light'))
            release()
            completed++
            bytes = data.byteLength
            resolve(Object.freeze({ revision: id, eye, width, height, near, far, data }))
          }
          task.onerror = (e) => fail(new Error(e.message))
          task.onmessageerror = () => fail(new Error('Unreadable galactic light'))
          starts++
          task.postMessage({ eye, width } satisfies SkyRequest)
        } catch (error) {
          fail(error)
        }
      }
      if (!scheduled) {
        scheduled = true
        queueMicrotask(wake)
      }
    })
  }
  return {
    request,
    stats: () => ({
      revision,
      starts,
      completed,
      interrupted,
      failed,
      bytes,
      worker: !!worker,
      queued: !!pending,
      running: !!cancel && !pending,
      disposed,
    }),
    dispose() {
      disposed = true
      cancel?.()
      stop()
    },
  }
}
