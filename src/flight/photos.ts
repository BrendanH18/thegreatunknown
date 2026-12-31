import type { CameraPose, Renderer, Session } from '../core/contracts'
import { createPhotographer } from '../render/photograph'
import { createPhotoPanel, type PhotoSample } from '../ui'
import type { createActions } from './actions'
import { autopilotFirst } from './autopilot'
import { photoRig } from './photoPose'
import type { Ticks } from './ticks'

export interface PhotoView {
  gpu: Renderer
  available(): boolean
  refining(): boolean
  frame(): { session: Session; pose: CameraPose }
}

// Bound to exactly one flight and GPU context. The menu never receives
// a renderer, object URL owner or a reference to the mutable simulation.
export function flightPhotos(
  view: PhotoView,
  canvas: HTMLCanvasElement,
  root: HTMLElement,
  ticks: Ticks,
  actions: ReturnType<typeof createActions>,
  restoreFlight: (paused: boolean) => void,
) {
  const camera = createPhotographer(canvas, view.gpu)
  const events = new AbortController()
  const options = { signal: events.signal }
  let panel: ReturnType<typeof createPhotoPanel> | undefined
  let rig: ReturnType<typeof photoRig> | undefined
  let shot: AbortController | undefined
  let ready: (() => void) | undefined
  let wasPaused = false
  let interrupted = false
  let url = ''
  let downloads = 0
  let sequence = 0
  let bytes = 0
  let shownWidth = 0
  let shownHeight = 0

  function forget() {
    if (url) URL.revokeObjectURL(url)
    url = ''
    bytes = 0
  }
  function show(phase: PhotoSample['phase'], notice: string) {
    shownWidth = canvas.width
    shownHeight = canvas.height
    panel?.update({
      phase,
      width: shownWidth,
      height: shownHeight,
      notice,
      ...(url && phase === 'preview' && { url }),
    })
  }
  function cancel() {
    ready = undefined
    shot?.abort()
    shot = undefined
  }
  function close() {
    if (!panel) return
    cancel()
    restoreFlight(wasPaused)
    panel.dispose()
    panel = undefined
    rig = undefined
    forget()
    if (!document.hidden && canvas.isConnected) canvas.focus({ preventScroll: true })
  }
  function invalidate() {
    if (!panel) return
    interrupted ||= !!shot || !!url
    cancel()
    show('ready', interrupted ? 'View changed · capture again.' : 'Flight paused')
    forget()
  }
  function eligible() {
    if (!panel || document.hidden || !canvas.isConnected || !ticks.nav.paused || !view.available())
      return false
    const stats = view.gpu.stats()
    return (
      !stats.temporaryPreview &&
      !stats.stagedDataBytes &&
      !stats.surfaceHold &&
      !stats.surfaceFallback &&
      !stats.earthPromoting &&
      stats.earthStatus !== 'loading' &&
      stats.width === canvas.width &&
      stats.height === canvas.height
    )
  }
  async function capture() {
    if (!panel || shot) return
    interrupted = false
    forget()
    const request = new AbortController()
    shot = request
    const timeout = window.setTimeout(() => request.abort(), 15000)
    let loading = false
    try {
      // Keep pumping the paused scene until the requested view is complete.
      // Only the PNG encoder itself needs exclusive access to the buffer.
      if (!eligible() || view.refining()) {
        loading = true
        show('capturing', 'Waiting for the view to finish loading. You can close this window.')
        await new Promise<void>((resolve) => {
          function settle() {
            request.signal.removeEventListener('abort', settle)
            resolve()
          }
          ready = settle
          request.signal.addEventListener('abort', settle, { once: true })
        })
        if (request !== shot) return
        ready = undefined
        request.signal.throwIfAborted()
        loading = false
        show('capturing', '')
      }
      const blob = await camera.capture(() => {
        if (!eligible()) throw new Error('View changed')
        return view.frame()
      }, request.signal)
      if (shot !== request) return
      if (!eligible()) return invalidate()
      url = URL.createObjectURL(blob)
      sequence++
      bytes = blob.size
      show('preview', '')
    } catch {
      if (shot === request) {
        show(
          'error',
          loading
            ? 'The view is still loading. Try again in a moment.'
            : 'Could not capture this view. Try again or lower render scale in Settings.',
        )
        forget()
      }
    } finally {
      window.clearTimeout(timeout)
      if (shot === request) shot = undefined
    }
  }
  function download() {
    if (!panel || !url || shot || document.hidden || !canvas.isConnected) return
    const file = document.createElement('a')
    file.href = url
    file.download = 'thegreatunknown-' + sequence + '.png'
    root.append(file)
    try {
      file.click()
      downloads++
      show('preview', 'Download requested')
    } finally {
      file.remove()
    }
  }
  function open() {
    if (panel || events.signal.aborted || document.hidden || actions.read().panel !== 'flight')
      return
    if (ticks.landing?.field.display)
      return actions.note('Board the ship to use its photo camera', 'alert')
    if (ticks.autopilot?.busy)
      return actions.refuse(
        autopilotFirst(ticks.autopilot.display, 'before taking a photograph'),
      )
    if (ticks.planning.display.guidance)
      return actions.refuse('Abort the active burn before taking a photograph')
    if (ticks.destroyed || ticks.contact) return actions.note('Flight ended', 'alert')
    wasPaused = ticks.nav.paused
    interrupted = false
    actions.pause(true)
    const { settings, view } = actions.read()
    rig = photoRig(settings.fov)
    panel = createPhotoPanel(
      root,
      (command) => {
        if (command === 'close') close()
        else if (command === 'download') download()
        else if (command === 'retake') {
          forget()
          show('ready', 'Flight paused')
        } else void capture()
      },
      { canvas, cockpit: view === 'cockpit', lens: rig.lens },
    )
    show('ready', 'Flight paused')
  }

  window.addEventListener('resize', invalidate, options)
  window.addEventListener('pagehide', invalidate, options)
  document.addEventListener('visibilitychange', invalidate, options)
  return {
    open,
    invalidate,
    get rig() {
      return rig
    },
    visible: () => !!panel,
    capturing: () => !!shot && !ready,
    presented() {
      // Resize notifications arrive before the renderer sets the new
      // backing size. Update the quoted PNG dimensions after that draw.
      if (panel && !shot && (canvas.width !== shownWidth || canvas.height !== shownHeight))
        invalidate()
      if (ready && eligible() && !view.refining()) ready()
    },
    stats: () => ({ ...camera.stats(), visible: !!panel, bytes, downloads, ...rig?.lens }),
    dispose() {
      events.abort()
      cancel()
      panel?.dispose()
      panel = undefined
      rig = undefined
      forget()
      camera.dispose()
    },
  }
}
