import type { Dispatch, MissionPanel, MissionScene, Progression, Voyage } from '../core/contracts'
import { surfaceModule } from '../core/surfaceModule'
import type { createActions } from './actions'
import type { createAtlasRoute } from './atlasRoute'
import type { missionHint } from './missionTools'
import type { Ticks } from './ticks'

const loadOffice = /* @__PURE__ */ surfaceModule('missionTools', () => import('./missionTools'))

export function missionOffice(
  root: HTMLElement,
  voyage: Voyage,
  t: Ticks,
  game: Progression,
  actions: ReturnType<typeof createActions>,
  dispatch: Dispatch,
  atlas: ReturnType<typeof createAtlasRoute>,
  active: () => boolean,
  broken: () => boolean,
) {
  const { missions, ports, landing } = t
  if (!missions || !ports || !landing) return
  const tracker = missions
  const scene = (): MissionScene => ({
    flight: t.current(),
    landingOpen: landing.active,
    ascending: landing.ascending,
    zeroRates: landing.hovering,
    approaching: landing.approaching,
    journal: game.journal,
    shipLog: ports.log,
    samples: landing.field.samples,
    ledger: tracker.ledger,
    merit: tracker.merit,
  })
  const owner = new AbortController()
  let panel: MissionPanel | undefined
  let describe: typeof missionHint | undefined
  let revision = -1
  let next = 0
  let requested = false
  function hint(seconds: number) {
    if (tracker.revision === revision && !tracker.ledger.active) return
    next -= seconds
    if (revision === tracker.revision && next > 0) return
    revision = tracker.revision
    next = 0.2
    if (!tracker.ledger.active) return actions.assign('')
    if (describe) return actions.assign(describe(scene()))
    // Restored orders need guidance even if the office is never opened.
    // A failed optional download must not interrupt a saved flight.
    if (!requested) {
      requested = true
      actions.assign('Flights → Missions · review your next step')
      void loadOffice().then(
        (tools) => {
          if (!owner.signal.aborted) {
            describe = tools.missionHint
            next = 0
          }
        },
        () => {},
      )
    }
  }

  function route(body: string, system: string) {
    if (t.ports?.active)
      return t.ports.attached ? 'Depart the station first' : 'Close station controls first'
    if (t.ship.landed || t.landing?.local || t.landing?.assisted)
      return 'Return to free flight to navigate'
    if (t.autopilot?.busy || t.planning.display.guidance)
      return 'Finish guidance before changing course'
    const flight = t.current()
    if (flight.sources[0]?.body.id === system) {
      const target = flight.sources.find((source) => source.body.id === body)
      if (!target) return 'Target unavailable in this system'
      dispatch({ type: 'panel', panel: 'flight' })
      dispatch({ type: 'target', id: body })
      actions.note('Target selected · ' + target.body.name)
    } else {
      atlas.focusSystem(system)
      dispatch({ type: 'panel', panel: 'galaxy' })
    }
    return ''
  }

  async function open(signal: AbortSignal) {
    const selected = () => !signal.aborted && actions.read().panel === 'missions'
    const close = () => {
      if (selected()) dispatch({ type: 'panel', panel: 'flight' })
    }
    // Keep an exit during the first download, even on a stalled connection.
    const waiting = document.createElement('dialog')
    waiting.className = 'mission-wait'
    waiting.ariaLabel = 'Loading missions'
    waiting.innerHTML = '<span>Opening missions…</span><button>Back to flight</button>'
    waiting.querySelector('button')!.onclick = close
    waiting.oncancel = (event) => {
      event.preventDefault()
      close()
    }
    const timer = window.setTimeout(() => {
      if (!selected()) return
      root.append(waiting)
      waiting.showModal()
    }, 160)
    function dismiss() {
      clearTimeout(timer)
      waiting.close()
      waiting.remove()
    }
    signal.addEventListener(
      'abort',
      () => {
        dismiss()
        panel = undefined
      },
      { once: true },
    )
    try {
      const tools = await loadOffice()
      dismiss()
      if (!selected()) return
      describe = tools.missionHint
      panel = tools.openOffice({
        root,
        voyage,
        tracker,
        signal,
        scene,
        close,
        route,
        active: () => selected() && active() && t.nav.paused,
        failure: () =>
          broken() ? 'Visit log unavailable' : t.destroyed || t.contact ? 'Flight has ended' : '',
      })
    } catch {
      dismiss()
      if (selected()) {
        close()
        actions.note('Missions unavailable · open Flights to retry', 'alert')
      }
    }
  }
  return {
    open,
    hint,
    stats: () => ({ ...tracker.stats(), ...panel?.stats() }),
    dispose() {
      owner.abort()
    },
  }
}
