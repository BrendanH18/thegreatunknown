import ChartWorker from './galaxyChart.worker?worker&inline'
import { span, width } from './galaxyChartField'

/** One face-on exposure per request. The caller owns the returned pixels. */
export async function galaxyChart(seed: number, signal: AbortSignal) {
  signal.throwIfAborted()
  if (seed >>> 0 !== seed) throw new RangeError('Expected a uint32 seed')
  const worker = new ChartWorker()
  let timer: ReturnType<typeof setTimeout> | undefined
  let abort: (() => void) | undefined
  try {
    const pixels = await new Promise<Uint8ClampedArray<ArrayBuffer>>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onerror = (event) => reject(new Error(event.message))
      worker.onmessageerror = () => reject(new Error('Unreadable galaxy chart'))
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (
          data instanceof Uint8ClampedArray &&
          data.buffer instanceof ArrayBuffer &&
          data.byteLength === data.buffer.byteLength &&
          data.length === 4 * width * width
        )
          resolve(new Uint8ClampedArray(data.buffer))
        else reject(new Error('Incomplete galaxy chart'))
      }
      timer = setTimeout(() => reject(new Error('Galaxy chart timed out')), 30000)
      worker.postMessage(seed)
    })
    signal.throwIfAborted()
    return { width, span, pixels }
  } finally {
    clearTimeout(timer)
    if (abort) signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}
