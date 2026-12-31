import { decodeMap } from './pixels'

const scope = self as DedicatedWorkerGlobalScope

// Dedicated-worker resources do not appear in the page timeline. Report
// only the requested layer's counters, on opt-in startup requests.
function transfer() {
  const entries = performance.getEntriesByType?.('resource')
  const entry = entries?.[0] as PerformanceResourceTiming | undefined
  if (entries?.length !== 1 || !entry) return
  const { startTime, responseEnd, transferSize, encodedBodySize, workerStart } = entry
  return {
    origin: performance.timeOrigin,
    startTime,
    responseEnd,
    transferSize,
    encodedBodySize,
    workerStart,
  }
}
// A slow connection delivers many small chunks. The page only needs to
// know that bytes still arrive, so report at most once a second.
function reporter() {
  let last = -Infinity
  return () => {
    const now = performance.now()
    if (now - last < 1000) return
    last = now
    scope.postMessage({ progress: true })
  }
}
scope.onmessageerror = () => {
  scope.postMessage({ error: 'Unreadable layer request' })
}
scope.onmessage = async ({ data }) => {
  try {
    const measure = data?.measure === true && typeof data.layer === 'string'
    const tail = data?.resolution === 'mip-tail' && data.bytes === undefined
    if (!measure && !tail && typeof data !== 'string' && !(data?.bytes instanceof Uint8Array))
      throw new TypeError('Invalid encoded map')
    if (measure) performance.clearResourceTimings?.()
    const image =
      typeof data === 'string'
        ? await decodeMap(data, undefined, undefined, reporter())
        : await decodeMap(data.layer, measure ? undefined : data.bytes, data.resolution, reporter())
    scope.postMessage(
      measure ? { ...image, timing: transfer() } : image,
      image.levels.map((level) => level.buffer),
    )
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message || error.name : String(error),
    })
  }
}
