import type { JobPool, Stats } from '../core/contracts'
import type { Key } from '../observatory/contracts'
import type { StationSky } from '../observatory/stationSky'
import { skyRetention } from '../universe/skyRetention'
import type { createActions } from './actions'
import { autopilotFirst } from './autopilot'
import type { Ticks } from './ticks'

interface Panel {
  dispose(): void
  stats(): Stats
}

export function flightObservatory(
  canvas: HTMLCanvasElement,
  root: HTMLElement,
  ticks: Ticks,
  actions: ReturnType<typeof createActions>,
  jobs: JobPool,
  restoreFlight: (paused: boolean) => void,
  resetClock?: () => void,
) {
  const sky: StationSky = {}
  const idle = skyRetention(() => {
    delete sky.field
  })
  let panel: Panel | undefined
  let disposed = false
  let paused = false

  function close() {
    if (!panel) return
    const previous = panel
    if (!disposed) restoreFlight(paused)
    panel = undefined
    previous.dispose()
    if (disposed) return
    if (sky.field) idle.schedule()
    resetClock?.()
    if (!document.hidden && canvas.isConnected) canvas.focus({ preventScroll: true })
  }

  function open(key?: Key) {
    if (disposed || panel || document.hidden || actions.read().panel !== 'flight') return
    if (ticks.autopilot?.busy)
      return actions.refuse(
        autopilotFirst(ticks.autopilot.display, 'before opening the Observatory'),
      )
    if (ticks.planning.display.guidance)
      return actions.refuse('Abort the active burn before opening the Observatory')
    if (ticks.destroyed || ticks.contact) return actions.note('Flight ended', 'alert')
    idle.cancel()
    paused = ticks.nav.paused
    actions.pause(true)

    // Own Escape, focus and pointer input even during the first module fetch.
    const loading = document.createElement('dialog')
    loading.setAttribute('aria-label', 'Opening Observatory')
    loading.style.cssText = 'pointer-events:auto;background:#060b12;color:#f6faff;border:0'
    const back = document.createElement('button')
    back.style.cssText =
      'min-height:44px;padding:0 1em;font:inherit;color:inherit;background:#121e2c;border:1px solid #8294aa'
    back.textContent = 'Opening Observatory… Return to flight'
    back.onclick = close
    loading.onkeydown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) close()
    }
    loading.oncancel = (event) => {
      event.preventDefault()
      close()
    }
    loading.append(back)
    root.append(loading)
    const pending = {
      stats: () => ({ phase: 'opening' }),
      dispose() {
        back.onclick = loading.oncancel = loading.onkeydown = null
        loading.close()
        loading.remove()
      },
    }
    panel = pending
    loading.showModal()
    void import('../observatory')
      .then(({ mount }) => {
        if (panel !== pending) return
        pending.dispose()
        const { preset, reducedMotion, palette } = actions.read().settings
        panel = mount(root, { preset, reducedMotion, palette }, jobs, close, sky, key)
      })
      .catch(() => {
        if (panel !== pending) return
        close()
        actions.note('Observatory unavailable · try opening it again', 'alert')
      })
  }

  return {
    open,
    visible: () => !!panel,
    stats: () => ({
      ...(panel?.stats() ?? { phase: 'closed' }),
      stationStars: sky.field?.stars.length ?? 0,
    }),
    dispose() {
      disposed = true
      close()
      idle.cancel()
      delete sky.field
    },
  }
}
