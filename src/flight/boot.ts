import type { DeviceAdapter, DeviceTest } from '../core/contracts'
import { createDevice, navigation, type MeasuredFlight } from './device'
import { openView } from './view'

function resources() {
  return performance
    .getEntries()
    .filter(
      (entry): entry is PerformanceResourceTiming =>
        entry.entryType === 'navigation' || entry.entryType === 'resource',
    )
}

export async function start(sha: string, testing: boolean, fail: (reason: unknown) => void) {
  const startup = document.querySelector<HTMLElement>('#startup')!
  const status = document.querySelector<HTMLElement>('#status')!
  const hud = document.querySelector<HTMLElement>('#hud')!
  const lifetime = new AbortController()
  const { signal } = lifetime
  let adapter: DeviceAdapter | undefined
  let ui: DeviceTest | undefined
  let idle: MeasuredFlight | undefined
  let interrupted =
    document.hidden || ('wasDiscarded' in document && document.wasDiscarded === true)
  function changed() {
    interrupted = true
  }
  function stop() {
    lifetime.abort()
    adapter?.end()
    ui?.dispose()
    idle?.dispose()
    delete document.body.dataset.flight
  }
  function failed(error: unknown) {
    if (signal.aborted) return
    stop()
    fail(error)
  }
  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) stop()
      else changed()
    },
    { signal },
  )
  document.addEventListener('visibilitychange', changed, { signal })
  if (import.meta.hot) import.meta.hot.dispose(stop)

  try {
    status.textContent = 'Preparing Earth orbit…'
    idle = await openView(testing ? 'standby' : 'game', signal, failed)
    signal.throwIfAborted()
    startup.hidden = true
    performance.mark('flight-ready')
    document.body.dataset.flight = testing ? 'lab' : 'active'
    if (!testing) return

    // Keep the calibration interval unloaded. Begin each pass with a new
    // physics tree and independent in-memory progress, including repeats.
    const startupFacts = navigation(sha, performance.now(), interrupted, resources())
    const { mountDeviceTest } = await import('../diagnostics')
    signal.throwIfAborted()
    adapter = createDevice(startupFacts, async (mode, pass) => {
      // Full automated passes require the real galactic sky. Do not report
      // an easier workload as successful while that layer is under review.
      if (mode !== 'native') throw new Error('Automated route unavailable')
      idle?.dispose()
      idle = undefined
      return openView(mode, pass, failed)
    })
    ui = mountDeviceTest(hud, adapter)
  } catch (error) {
    failed(error)
  }
}
