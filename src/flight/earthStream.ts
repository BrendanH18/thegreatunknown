import { createMapDecoder } from '../core'
import type { MapDecoder, Renderer } from '../core/contracts'

// One transfer opportunity per task. A renderer declining the
// opportunity must leave the entire upload allowance for the draw.
export function advanceHiddenEarth(
  gpu: Pick<Renderer, 'stats' | 'pumpHiddenEarth'>,
  opening: boolean,
  draw: () => void,
) {
  const status = gpu.stats()
  if (status.mapTransferBusy || !status.mapDecodedBytes) return false
  const transfer = opening && gpu.pumpHiddenEarth?.()
  if (transfer) return transfer
  draw()
  return false
}

// A transfer-only wake does not present. After a successful slice, yield
// the main thread for input before offering the next capped slice. Keep
// the ordinary polling interval for a draw, an empty queue or a busy GPU.
export async function nextEarthWake(transferred: boolean | Promise<void>) {
  if (!transferred) return new Promise<void>((resolve) => setTimeout(resolve, 16))
  if (transferred !== true) {
    // A stalled WebGPU scope must never mask loss, cancellation or the
    // outer deadline. The owner checks busy again before the next write.
    let timeout: ReturnType<typeof setTimeout> | undefined
    const poll = new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, 16)
    })
    try {
      await Promise.race([transferred, poll])
    } finally {
      clearTimeout(timeout)
    }
  }
  if (typeof globalThis.scheduler?.yield === 'function') return scheduler.yield()
  // WebKit clamps nested timers. A message still gives input and
  // rendering a task boundary without adding a fixed delay per chunk.
  return new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      port2.close()
      resolve()
    }
    port2.postMessage(0)
  })
}

// Reuse the worker across view swaps. The limit counts time without new
// bytes and starts with the layer's own turn, so neither a slow connection
// nor a place in the queue can expire a map that is still on its way.
export function earthDecoder(source = createMapDecoder(), silence = 20000): MapDecoder {
  let timedOut = 0
  let progress = 0
  return {
    async decode(layer, owner, resolution) {
      const timer = new AbortController()
      let handle: ReturnType<typeof setTimeout> | undefined
      const signal = AbortSignal.any([owner, timer.signal])
      function arrived() {
        progress++
        clearTimeout(handle)
        if (signal.aborted) return
        handle = setTimeout(() => {
          timedOut++
          timer.abort(new DOMException('Earth map unavailable', 'TimeoutError'))
        }, silence)
      }
      try {
        const image = await source.decode(layer, signal, resolution, arrived)
        signal.throwIfAborted()
        progress++
        return image
      } finally {
        clearTimeout(handle)
      }
    },
    stats: () => ({ ...source.stats(), timedOut, progress }),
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
