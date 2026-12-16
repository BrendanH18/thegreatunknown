import { createMapDecoder } from '../core'
import type { MapDecoder, Renderer } from '../core/contracts'

// One transfer opportunity per timer wake. A renderer declining the
// opportunity must leave the entire upload allowance for the draw.
export function advanceHiddenEarth(
  gpu: Pick<Renderer, 'stats' | 'pumpHiddenEarth'>,
  opening: boolean,
  draw: () => void,
) {
  const status = gpu.stats()
  if (status.mapTransferBusy || !status.mapDecodedBytes) return
  if (opening && gpu.pumpHiddenEarth?.()) return
  draw()
}

// Reuse the worker across view swaps. A layer's deadline also bounds time
// spent waiting behind a previous view, including background promotion.
export function earthDecoder(source = createMapDecoder(), deadline = 20000): MapDecoder {
  let timedOut = 0
  return {
    async decode(layer, owner) {
      const timer = new AbortController()
      const handle = setTimeout(() => {
        timedOut++
        timer.abort(new DOMException('Earth map unavailable', 'TimeoutError'))
      }, deadline)
      const signal = AbortSignal.any([owner, timer.signal])
      try {
        const image = await source.decode(layer, signal)
        signal.throwIfAborted()
        return image
      } finally {
        clearTimeout(handle)
      }
    },
    stats: () => ({ ...source.stats(), timedOut }),
    dispose: () => source.dispose(),
  }
}

// The world borrows the renderer's set and attaches its handlers first.
// During a pause, submit when a row can progress or a set has settled.
// The timer runs only while the flight has a pending lease. It reads the
// diagnostic snapshot outside the game loop, even on a frozen clock.
export function transferWake(canUpload: () => boolean) {
  let live = true
  let serial = 0
  let waiting = false
  let redraw = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let retryAt = Infinity

  function poll() {
    timer = undefined
    if (!live || !waiting) return
    if (canUpload()) redraw = true
    else timer = setTimeout(poll, 32)
  }

  return {
    watch(maps: Promise<unknown>) {
      const id = ++serial
      waiting = true
      retryAt = Infinity
      const settled = (retry: boolean) => {
        if (!live || id !== serial) return
        waiting = false
        redraw = true
        // A failed promotion can retry after the viewport's two-second
        // delay. An abort on eviction never requests off-camera work.
        if (retry) retryAt = performance.now() + 2100
      }
      void maps.then(
        () => settled(false),
        (reason: unknown) =>
          settled(!(reason instanceof DOMException && reason.name === 'AbortError')),
      )
    },
    needsDraw(paused: boolean) {
      if (paused && waiting && timer === undefined && !redraw) timer = setTimeout(poll, 16)
      if (retryAt !== Infinity && performance.now() >= retryAt) {
        retryAt = Infinity
        redraw = true
      }
      const next = redraw
      redraw = false
      return next
    },
    dispose() {
      live = waiting = redraw = false
      clearTimeout(timer)
    },
  }
}
