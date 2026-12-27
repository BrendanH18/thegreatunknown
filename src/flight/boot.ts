import { mount } from '../../tools/flight/orbit-transfer/index'
import type { DeviceAdapter, DeviceTest } from '../core/contracts'
import type { EntryIntent, FlightStart } from '../core/flightStart'
import type { OpeningSpot } from '../core/spot'
import { createDevice } from './device'
import { openGame } from './journey'

export async function start(
  sha: string,
  testing: boolean,
  fail: (reason: unknown) => void,
  opening: FlightStart,
  spot?: OpeningSpot,
  intent: EntryIntent = 'requested',
) {
  const startup = document.querySelector<HTMLElement>('#startup')!
  const status = document.querySelector<HTMLElement>('#status')!
  const hud = document.querySelector<HTMLElement>('#hud')!
  const lifetime = new AbortController()
  const { signal } = lifetime
  let adapter: DeviceAdapter | undefined
  let ui: DeviceTest | undefined
  let idle: { dispose(): void; preserve?(): void } | undefined
  let interrupted =
    document.hidden || ('wasDiscarded' in document && document.wasDiscarded === true)
  function changed() {
    interrupted = true
  }
  function releaseOpening() {
    idle?.dispose()
    idle = undefined
  }
  function stop() {
    lifetime.abort()
    adapter?.end()
    ui?.dispose()
    releaseOpening()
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
      idle?.preserve?.()
      if (!event.persisted) stop()
      else changed()
    },
    { signal },
  )
  document.addEventListener('visibilitychange', changed, { signal })
  if (testing) window.addEventListener('blur', changed, { signal })
  if (import.meta.hot) import.meta.hot.dispose(stop)

  try {
    status.textContent = spot
      ? 'Checking shared location…'
      : intent === 'resume'
        ? 'Checking saved flights…'
        : opening.mode === 'unknown'
          ? 'Preparing a distant orbit…'
          : 'Preparing Earth orbit…'
    const lab = testing ? (await import('./deviceScene')).deviceScenes(failed) : undefined
    signal.throwIfAborted()
    idle = lab
      ? await lab.prepare('standby', signal)
      : await openGame(signal, failed, opening, spot, intent)
    signal.throwIfAborted()
    startup.hidden = true
    const mark = performance.mark('flight-ready')
    document.body.dataset.flight = testing ? 'lab' : 'active'
    if (!lab) {
      mount(stop, signal)
      return
    }

    // The opening is controllable, with its own clock. End it before
    // unloaded calibration, even when the first measured run is aborted.
    const startupFacts = await lab.startup(sha, mark.startTime, interrupted)
    signal.throwIfAborted()
    const { mountDeviceTest } = await import('../diagnostics')
    signal.throwIfAborted()
    adapter = createDevice(startupFacts, lab.prepare, releaseOpening)
    ui = mountDeviceTest(hud, adapter)
  } catch (error) {
    failed(error)
  }
}
