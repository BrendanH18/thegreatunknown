import { available } from '../../src/autopilot/arrival'
import { finish, fly, situationAt } from '../../src/autopilot/arrival.fixture'
import { createTransfer } from '../../src/autopilot/transfer'
import type { Action, AutopilotDraft, AutopilotQuote } from '../../src/core/contracts'
import { arrive } from '../../src/flight/arrival'
import { describe } from '../../src/physics'
import { sample } from '../../src/render/precision/route'
import { createAutopilot } from '../../src/ui/autopilot'
import { solarSystem } from '../../src/universe'

// The real opening orbit, transfer solver and paused panel. Vary the tank
// independently of the orbit and record engagement without flying the leg.
export type Departure = number | 'lunar return' | 'mars return' | 'mars approach'
export function mount(departure: Departure, flying = false) {
  const { bodies } = solarSystem()
  const opening = arrive(
    bodies.find((body) => body.id === 'earth')!,
    false,
  )
  const fuel =
    typeof departure === 'number'
      ? departure
      : departure === 'mars approach'
        ? 15_500
        : opening.ship.fuel
  let start = situationAt('earth', opening.ship, opening.time, fuel)
  if (typeof departure !== 'number') {
    const targetId = departure === 'lunar return' ? 'moon' : 'mars'
    const outbound = createTransfer({ program: 'transfer', targetId }, bodies)
    const result = finish(outbound.quote(start))
    if (!result.ok) throw new Error(result.reason)
    start = fly(function* (situation) {
      if (departure === 'mars approach' && situation.ship.frameId === 'mars')
        return { kind: 'done', message: 'Reopen before capture' }
      return yield* outbound.next(situation)
    }, start).situation
    if (start.ship.frameId !== targetId) throw new Error('Did not reach ' + targetId)
  }
  const {
    ship,
    time,
    tree: { sources },
  } = start
  const primary = sources.find((source) => source.body.id === ship.frameId)!
  const { session } = sample(400_000)
  const orbit = { ...session.flight.orbit }
  describe(ship, primary.body.mu, orbit)
  const flight = {
    ...session.flight,
    altitude: Math.hypot(ship.position.x, ship.position.y, ship.position.z) - primary.body.radius,
    ship: { ...start.ship, deltaV: available(start) },
    sources,
    primary,
    time,
    orbit,
  }
  const autopilot = {
    engaged: flying,
    request: flying ? ({ program: 'transfer', targetId: 'moon' } as const) : null,
    title: flying ? 'Fly to Moon' : '',
    label: flying ? 'Leave Earth' : '',
    phase: flying ? ('coasting' as const) : ('idle' as const),
    until: flying ? time + 5400 : null,
    steering: null,
    cap: 100_000,
    draft: null as AutopilotDraft | null,
  }
  const journal = { ...session.journal, mode: 'sol' as const }
  const dialog = document.createElement('dialog')
  document.body.append(dialog)
  dialog.showModal()
  const engagements: Action[] = []
  function dispatch(action: Action) {
    if (action.type === 'engage') engagements.push(action)
    if (action.type !== 'quote' || action.request?.program !== 'transfer') return
    const { request } = action
    const result = finish(createTransfer(request, bodies).quote(start))
    autopilot.draft = result.ok
      ? { request, state: 'ready', quote: result.quote, reason: '' }
      : {
          request,
          state: 'refused',
          quote: null,
          reason: result.reason,
          ...(result.needsFuel && { needsFuel: true }),
          ...(result.shortfallDeltaV !== undefined && { shortfallDeltaV: result.shortfallDeltaV }),
        }
  }
  const panel = createAutopilot(dialog, dispatch, () => dialog.close(), refresh)
  function refresh() {
    panel.update({ ...session, flight, journal, autopilot }, performance.now())
  }
  refresh()
  return {
    engagements,
    // Change the same route while the button still shows its old approval.
    revise(changes: Partial<AutopilotQuote>) {
      Object.assign(autopilot.draft!.quote!, changes)
    },
  }
}
