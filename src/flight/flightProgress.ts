import type { FlightPlayer } from '../cloud/player'
import type { Progression } from '../core/contracts'
import type { trackFlight } from './journeyRecord'
import type { Ticks } from './ticks'

// Only call after adoption. A candidate scene can be abandoned at any point.
// Compare committed state, not gestures, draw calls or the ticking clock.
export function flightProgress(
  player: FlightPlayer,
  t: Ticks,
  { journal }: Progression,
  log: ReturnType<typeof trackFlight>,
  failed: () => void,
  checkpoint: boolean,
  recovered?: string,
  shared = false,
) {
  let dirty = false
  let disposed = false
  let warned = false
  let checkpoints = 0
  let fuel = t.ship.fuel
  // A landing approach aims the ship and spends fuel to hover before
  // the pilot has touched a control. Keep that preview clean.
  let initialHover = t.landing?.hovering
  let hold = t.ship.hold
  let landed = t.ship.landed
  let target = t.nav.target
  let nodes = t.nav.nodes
  let warp = t.nav.warp
  let ports = t.ports?.log
  let mission = t.missions?.revision
  let sites = t.landing?.field.samples.length
  let distance = t.landing?.field.display?.walker.distance
  let heading = t.landing?.field.display?.walker.heading
  let discoveries = journal.discoveries
  let visits = journal.visited
  let samples = journal.sampled
  let upgrades = journal.upgrades

  // Preserve the original link during a preview or cold retry. Once this
  // flight can be saved, reloading should offer it instead of a fresh orbit.
  function consumeSpot() {
    if (shared && location.search) history.replaceState(history.state, '', '/play' + location.hash)
  }

  function edited() {
    if (dirty) return
    dirty = true
    initialHover = false
    window.addEventListener('beforeunload', warn)
    if (!player.autosave.reserved) {
      void player.autosave.prepare()
      consumeSpot()
    }
  }

  function warn(event: BeforeUnloadEvent) {
    if (player.leaving()) return
    preserve()
    event.preventDefault()
    event.returnValue = true
  }

  function preserve() {
    if (!dirty || disposed || !player.current() || player.autosave.reserved) return
    // The exact same flight restrictions apply as for Save flight. Never
    // replace the last good checkpoint with an impact or an unfinished burn.
    try {
      const record = log.snapshot()
      void player.autosave
        .write(record)
        .then((written) => {
          if (written) checkpoints++
        })
        .catch(() => {
          if (!disposed && dirty && !warned) {
            warned = true
            failed()
          }
        })
    } catch {
      // No restorable state at this instant. Keep the previous copy.
    }
  }

  function visibility() {
    if (document.hidden) preserve()
  }

  function observe() {
    const field = t.landing?.field
    const walker = field?.display?.walker
    const milestone =
      landed !== t.ship.landed ||
      ports !== t.ports?.log ||
      mission !== t.missions?.revision ||
      sites !== field?.samples.length ||
      discoveries !== journal.discoveries ||
      upgrades !== journal.upgrades ||
      samples !== journal.sampled ||
      visits !== journal.visited
    if (
      !milestone &&
      distance === walker?.distance &&
      heading === walker?.heading &&
      ((initialHover && t.landing?.hovering) || (fuel === t.ship.fuel && hold === t.ship.hold)) &&
      target === t.nav.target &&
      nodes === t.nav.nodes &&
      warp === t.nav.warp
    )
      return
    landed = t.ship.landed
    ports = t.ports?.log
    mission = t.missions?.revision
    sites = field?.samples.length
    distance = walker?.distance
    heading = walker?.heading
    fuel = t.ship.fuel
    hold = t.ship.hold
    target = t.nav.target
    nodes = t.nav.nodes
    warp = t.nav.warp
    discoveries = journal.discoveries
    visits = journal.visited
    samples = journal.sampled
    upgrades = journal.upgrades
    edited()
    if (milestone) preserve()
  }

  document.addEventListener('visibilitychange', visibility)
  if (recovered) {
    player.autosave.claim(recovered, journal.mode)
    edited()
  } else if (checkpoint) {
    edited()
    preserve()
  }

  return {
    observe,
    preserve,
    async saved() {
      dirty = false
      warned = false
      window.removeEventListener('beforeunload', warn)
      await player.autosave.clear(journal.mode).catch(() => {})
      consumeSpot()
    },
    stats: () => ({ unsaved: dirty, checkpoints }),
    dispose() {
      disposed = true
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('beforeunload', warn)
    },
  }
}
