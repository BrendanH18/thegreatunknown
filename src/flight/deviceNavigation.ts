import type { EarthLayer } from '../core/contracts'
import type { MapTransfer } from '../core/images/decoder'
import { navigation } from './device'

// Map fetches run in the decoder, whose clock starts after navigation.
// A promotion can begin before the reveal but finish after it. Count that
// transfer in full without moving the mark or counting later streaming.
export function measureOpening(
  sha: string,
  ms: number,
  interrupted: boolean,
  timeline: Pick<Performance, 'getEntries' | 'timeOrigin' | 'now'>,
  layers: ReadonlyMap<EarthLayer, MapTransfer | undefined>,
) {
  const missing = { sha, startupMs: ms, startupBytes: -1, cold: false }
  if (typeof timeline.getEntries !== 'function') return missing
  const entries = timeline
    .getEntries()
    .filter(
      (e): e is PerformanceResourceTiming =>
        (e.entryType === 'navigation' || e.entryType === 'resource') && e.startTime <= ms,
    )
  // Missing worker scripts, partial catalogues or truncated page timelines
  // cannot be repaired using estimates from the compressed assets on disk.
  if (
    !entries.some((e) => e.entryType === 'navigation') ||
    !entries.some((e) => e.name.endsWith('/catalogue/hyg-4.4.bin')) ||
    !entries.some((e) => e.name.includes('/stars.worker-')) ||
    !entries.some((e) => e.name.includes('/decode.worker-')) ||
    !entries.some((e) => e.name.includes('/boot-') && e.name.endsWith('.js')) ||
    !entries.some((e) => e.name.includes('/deviceScene-')) ||
    entries.some((e) => e.name.includes('/worlds/earth/'))
  )
    return missing
  const transfers: Parameters<typeof navigation>[3][number][] = [...entries]
  for (const layer of ['day-4096', 'lights-4096', 'cloud'] as const) {
    if (!layers.has(layer)) return missing
  }
  for (const [layer, timing] of layers) {
    if (!timing) return missing
    const offset = timing.origin - timeline.timeOrigin
    const start = timing.startTime + offset
    if (
      !Number.isFinite(start) ||
      start < 0 ||
      timing.startTime < 0 ||
      !(timing.responseEnd > 0 && timing.responseEnd >= timing.startTime)
    )
      return missing
    if (start > ms) {
      if (!layer.endsWith('8192')) return missing
      continue
    }
    transfers.push({ ...timing, responseEnd: timing.responseEnd + offset })
  }
  return navigation(sha, ms, interrupted, transfers, timeline.now())
}

export function startupTransfers() {
  let closed = false
  let duplicate = false
  const pending: Promise<void>[] = []
  const layers = new Map<EarthLayer, MapTransfer | undefined>()
  return {
    track(layer: EarthLayer) {
      if (closed) return
      if (layers.has(layer)) duplicate = true
      layers.set(layer, undefined)
      let done!: () => void
      pending.push(
        new Promise<void>((resolve) => {
          done = resolve
        }),
      )
      return (timing?: MapTransfer) => {
        layers.set(layer, timing)
        done()
      }
    },
    async startup(sha: string, ms: number, interrupted: boolean) {
      closed = true
      // Do not keep the checklist behind a failed or stalled promotion.
      let timeout: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          Promise.all(pending),
          new Promise<void>((resolve) => {
            timeout = setTimeout(resolve, 2500)
          }),
        ])
        if (!duplicate) return measureOpening(sha, ms, interrupted, performance, layers)
        return navigation(sha, ms, true, [])
      } finally {
        clearTimeout(timeout)
      }
    },
  }
}
