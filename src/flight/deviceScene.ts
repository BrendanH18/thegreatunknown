import { createJobs, createMapDecoder, createRandom } from '../core'
import type { Scenario, Voyage } from '../core/contracts'
import { createVoyage } from '../universe'
import { startupTransfers } from './deviceNavigation'
import { earthDecoder } from './earthStream'
import { createSceneBudget, retired, type SceneLease } from './sceneBudget'
import { flightDisplay, openView, taskWorker } from './view'

// A lab never receives a Passage. Only its owner creates voyages and GPU
// reservations. Neither an archive nor an exchange callback is reachable.
export function deviceScenes(fail: (reason: unknown) => void) {
  const budget = createSceneBudget()
  let previous: SceneLease | undefined

  const { track, startup } = startupTransfers()
  async function prepare(route: Scenario | 'standby', signal: AbortSignal) {
    if (previous) await retired(previous.ticket)
    signal.throwIfAborted()
    const random = createRandom(1)
    const jobs = createJobs(taskWorker)
    const decoder = earthDecoder(
      route === 'standby' ? createMapDecoder(undefined, track) : undefined,
    )
    let voyage: Voyage | undefined
    let view: Awaited<ReturnType<typeof openView>> | undefined
    let lease: SceneLease | undefined
    let closed = false
    function dispose() {
      if (closed) return
      closed = true
      signal.removeEventListener('abort', dispose)
      view?.dispose()
      voyage?.dispose()
      decoder.dispose()
      jobs.dispose()
      // Only unbound tickets can be cancelled. A bound renderer owns
      // retirement even if its initialization was interrupted.
      lease?.ticket.cancel()
    }

    signal.addEventListener('abort', dispose, { once: true })
    try {
      const selection = await createVoyage('sandbox', 1, random, jobs, signal)
      if (closed) selection.dispose()
      signal.throwIfAborted()
      voyage = selection
      const destination = await voyage.resolve(voyage.home.id, signal)
      signal.throwIfAborted()
      if (!destination?.available || destination.star.id !== 'sun')
        throw new Error('Sandbox home unavailable')
      const system = voyage.system(destination.star)
      const display = flightDisplay(route)
      previous = lease = budget.reserve(display)
      view = await openView(
        route,
        signal,
        fail,
        { voyage, random, system, jobs, decoder, initial: true },
        display,
        lease,
      )
      signal.throwIfAborted()
      if (route === 'native') {
        // Reveal the prepared view at a frame boundary. Starting a loop
        // mid-refresh after shader setup can give its first two callbacks
        // the same timestamp. No manual frame has been submitted yet.
        await new Promise<void>((resolve, reject) => {
          const request = requestAnimationFrame(() => {
            signal.removeEventListener('abort', cancel)
            resolve()
          })
          function cancel() {
            cancelAnimationFrame(request)
            reject(signal.reason)
          }
          signal.addEventListener('abort', cancel, { once: true })
        })
        signal.throwIfAborted()
      }
      view.activate()
      return { ...view, dispose }
    } catch (error) {
      dispose()
      throw error
    }
  }
  return { prepare, startup }
}
