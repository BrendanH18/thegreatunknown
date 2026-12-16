import type { Body } from '../../core/contracts'
import type { EarthBake } from '../earthBake'
import SkyWorker from './sky.worker?worker&inline'
import type { Maps } from '../../../shaders/planet/scattering'
import { preparedScattering, type Packed } from './index'
import { width, rows, diffuseWidth, diffuseRows, profile, type Profile } from './tables'

type Sky = ReturnType<typeof preparedScattering>
type Warm = (candidate: Sky, signal: AbortSignal) => Promise<void>
// Bundle the small worker into this private chunk. Isolated WebKit can
// reject a second network load of the same cached worker under COEP.
const launch = () => new SkyWorker()
export const tableBytes = 8 * (width * rows + diffuseWidth * diffuseRows)

function valid(x: unknown, size: number) {
  return (
    x instanceof Uint16Array &&
    x.buffer instanceof ArrayBuffer &&
    x.buffer.byteLength === size * 8 &&
    x.byteLength === size * 8 &&
    x.some((v) => v !== 0) &&
    x.every((v, i) => (i % 4 === 3 ? v === 0 : v <= 0x3c00))
  )
}

// Dedicated, one-shot worker. Termination also cancels a synchronous march.
// No fallback to CPU integration on the caller's thread.
function build(p: Profile, signal: AbortSignal, start: typeof launch) {
  return new Promise<Packed>((resolve, reject) => {
    const worker = start()
    let done = false
    const finish = (message?: Packed, error?: unknown) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
      if (message) resolve(message)
      else reject(error)
    }
    const cancel = () => finish(undefined, signal.reason)
    const timer = setTimeout(() => finish(undefined, new Error('Sky worker timeout')), 10000)
    signal.addEventListener('abort', cancel)
    worker.onmessage = ({ data }) => {
      if (
        data?.key === JSON.stringify(p) &&
        valid(data.direct, width * rows) &&
        valid(data.diffuse, diffuseWidth * diffuseRows)
      )
        finish(data)
      else finish(undefined, new Error('Invalid sky tables'))
    }
    worker.onerror = (e) => {
      e.preventDefault()
      finish(undefined, new Error(e.message || 'Sky worker failed'))
    }
    worker.onmessageerror = () => finish(undefined, new Error('Unreadable sky tables'))
    try {
      worker.postMessage(p)
    } catch (error) {
      finish(undefined, error)
    }
  })
}

// The queue owns both the visible sky and the hidden replacement. While
// compileAsync drains, keep only the newest request, with no tables yet.
export function createSkyQueue(start = launch) {
  let closed = false,
    current: Sky | undefined,
    pending: AbortController | undefined
  let warming: Promise<void> | undefined
  let resume: (() => void) | undefined
  let peakBytes = 0,
    staged = false,
    working = false
  const bytes = () => ((current ? 1 : 0) + (staged ? 1 : 0)) * tableBytes
  async function replace(
    body: Body,
    maps: Maps | undefined,
    warm: Warm,
    external?: AbortSignal,
    bake?: EarthBake,
  ) {
    if (closed) throw Error('Sky queue closed')
    external?.throwIfAborted()
    const p = profile(body)
    if (![p.radius, p.scale, p.top].every((x) => x > 0 && Number.isFinite(x)))
      throw RangeError('Sky dimensions')
    const controller = new AbortController()
    const signal = controller.signal
    const abort = () => controller.abort()
    const check = () => {
      signal.throwIfAborted()
      if (JSON.stringify(profile(body)) !== JSON.stringify(p)) throw Error('Stale sky profile')
    }
    external?.addEventListener('abort', abort)
    const previous = pending
    pending = controller
    previous?.abort()
    let candidate: Sky | undefined
    try {
      // A slow compile must not accumulate waiters retaining old map leases.
      signal.throwIfAborted()
      if (warming)
        await new Promise<void>((resolve, reject) => {
          const cancel = () => {
            resume = undefined
            reject(signal.reason)
          }
          signal.addEventListener('abort', cancel, { once: true })
          resume = () => {
            signal.removeEventListener('abort', cancel)
            resolve()
          }
        })
      check()
      working = true
      // Only the registered Earth loan passes an authenticated TGUE packet.
      // The two packed planes have the worker's exact format and byte cost.
      const data = bake ? bake.tables() : await build(p, signal, start)
      check()
      working = false
      candidate = preparedScattering(p, data, maps)
      staged = true
      peakBytes = Math.max(peakBytes, bytes())
      const next = candidate
      const ready = Promise.resolve().then(() => {
        check()
        return warm(next, signal)
      })
      warming = ready.then(
        () => {},
        () => {},
      )
      try {
        await ready
        check()
      } finally {
        warming = undefined
        staged = false
        resume?.()
        resume = undefined
      }
      const old = current
      current = candidate
      candidate = undefined
      old?.dispose()
      return current
    } finally {
      external?.removeEventListener('abort', abort)
      candidate?.dispose()
      if (pending === controller) {
        pending = undefined
        working = false
      }
    }
  }
  return {
    replace,
    current: () => current,
    stats: () => ({ closed, working, staged, bytes: bytes(), peakBytes }),
    async dispose() {
      closed = true
      pending?.abort()
      current?.dispose()
      current = undefined
      await warming
    },
  }
}
