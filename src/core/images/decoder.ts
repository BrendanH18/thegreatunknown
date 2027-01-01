import type { EarthLayer, MapDecoder, PackedImage } from '../contracts'
import { allowed, firstMip, maps } from './maps'

export type MapTransfer = Pick<
  PerformanceResourceTiming,
  'startTime' | 'responseEnd' | 'transferSize' | 'encodedBodySize' | 'workerStart'
> & { origin: number }
type RecordTransfer = (timing?: MapTransfer) => void

interface Task {
  layer: EarthLayer
  resolution: 'mip-tail' | undefined
  width: number
  signal: AbortSignal
  resolve(image: PackedImage): void
  reject(error: unknown): void
  cancel(): void
  report?: RecordTransfer
  progress: (() => void) | undefined
}

function aborted() {
  return new DOMException('Map decode cancelled', 'AbortError')
}

function packed({ layer, width }: Task, image: PackedImage) {
  const { format } = maps[layer]
  if (image?.width !== width || image.height !== width / 2 || image.format !== format) return false
  if (!Array.isArray(image.levels) || image.levels.length !== Math.log2(width) + 1) return false
  for (const [i, level] of image.levels.entries()) {
    const w = width >> i
    const size = w * Math.max(1, w / 2) * (format === 'r8' ? 1 : 4)
    if (
      !(level instanceof Uint8Array) ||
      !(level.buffer instanceof ArrayBuffer) ||
      level.byteLength !== size ||
      level.buffer.byteLength !== size
    )
      return false
  }
  return true
}

interface MapInput {
  start(): Worker
  take(layer: EarthLayer): Uint8Array<ArrayBuffer>
}

export function createMapDecoder(
  input?: MapInput,
  track?: (layer: EarthLayer) => RecordTransfer | undefined,
): MapDecoder {
  const waiting: Task[] = []
  let active: Task | undefined
  let worker: Worker | undefined
  let disposed = false
  const counts = { completed: 0, cancelled: 0, failed: 0, overflow: 0, decodedBytes: 0 }

  function stop() {
    if (!worker) return
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
    worker = undefined
  }

  function finish(task: Task, error: unknown, image?: PackedImage, timing?: MapTransfer) {
    task.signal.removeEventListener('abort', task.cancel)
    task.report?.(timing)
    if (task === active) active = undefined
    else waiting.splice(waiting.indexOf(task), 1)
    if (image) {
      counts.completed++
      for (const level of image.levels) counts.decodedBytes += level.byteLength
      task.resolve(image)
    } else {
      if (disposed || task.signal.aborted) counts.cancelled++
      else counts.failed++
      task.reject(error)
    }
    pump()
  }

  function pump() {
    if (active || disposed || !waiting.length) return
    const task = (active = waiting.shift()!)
    if (task.signal.aborted) return finish(task, aborted())
    task.progress?.()
    try {
      if (typeof Worker === 'undefined') throw new Error('Module workers unavailable')
      const source = (worker ??= input
        ? input.start()
        : new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' }))
      function fail(error: unknown) {
        if (active !== task) return
        stop()
        finish(task, error)
      }
      source.onerror = (event) => {
        event.preventDefault()
        fail(new Error(event.message || 'Map worker failed'))
      }
      source.onmessageerror = () => fail(new Error('Unreadable map worker result'))
      source.onmessage = ({ data }) => {
        if (active !== task) return
        if (data?.progress) return task.progress?.()
        if (data?.error) return fail(new Error(data.error))
        if (!packed(task, data)) return fail(new Error('Invalid map worker result'))
        source.onmessage = source.onerror = source.onmessageerror = null
        finish(task, null, data, data.timing)
      }
      const { layer, resolution } = task
      const request = resolution ? { layer, resolution } : { layer }
      if (input) {
        const bytes = input.take(layer)
        source.postMessage({ ...request, bytes }, [bytes.buffer])
      } else {
        const report = track?.(layer)
        if (report) task.report = report
        source.postMessage(report ? { ...request, measure: true } : resolution ? request : layer)
      }
    } catch (error) {
      stop()
      finish(task, error)
    }
  }

  return {
    decode(layer, signal, resolution, progress) {
      return new Promise((resolve, reject) => {
        if (disposed || signal.aborted) throw aborted()
        if (!allowed(layer)) throw new TypeError('Unknown Earth layer')
        const width = maps[layer].width >> firstMip(layer, resolution)
        if (waiting.length + Number(!!active) >= 6) {
          counts.overflow++
          throw new RangeError('Map queue full')
        }
        const task: Task = {
          layer,
          resolution,
          width,
          signal,
          progress,
          resolve,
          reject,
          cancel() {
            // Termination interrupts synchronous filtering as well as fetch.
            // A replacement has a separate message port and no shared data.
            if (active === task) stop()
            finish(task, aborted())
          },
        }
        signal.addEventListener('abort', task.cancel, { once: true })
        waiting.push(task)
        pump()
      })
    },
    stats: () => ({ ...counts, running: Number(!!active), queued: waiting.length, disposed }),
    dispose() {
      disposed = true
      stop()
      active?.cancel()
      while (waiting.length) waiting[0]!.cancel()
    },
  }
}
