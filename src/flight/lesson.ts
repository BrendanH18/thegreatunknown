import type { Progression, Session } from '../core/contracts'
import { collarOffset, stationFenderBack, stationFenderRadius } from '../core/ports'
import { type firstOrbit, guestOrbit } from '../game/firstOrbit'
import { complete } from '../game/guide'
import { createTutorial, type LessonSignals } from '../game/tutorial'
import type { LessonAdapter } from '../ui'
import type { Ticks } from './ticks'

const fenderRange = Math.hypot(stationFenderRadius, collarOffset - stationFenderBack)

export interface LessonCampaign {
  live: boolean
  firstOrbit?: ReturnType<typeof firstOrbit>
}

// One observer belongs to one flight. A hidden candidate cannot read or
// change the player's invitation. Only dismissal and completion persist.
export function flightLesson(
  t: Ticks,
  game: Progression,
  session: Session,
  campaign: LessonCampaign,
) {
  const tutorial = createTutorial()
  const preference = campaign.firstOrbit ?? guestOrbit
  const committed = { ...session }
  const signals: LessonSignals = { scanning: false, draft: null, canExecute: false }
  let mode: 'offer' | 'replay' | 'active' | undefined
  let completed = false
  let disposed = false
  let rebounds = 0

  function sample(event?: LessonSignals['event']) {
    if (disposed || !campaign.live || mode !== 'active') return null
    // The HUD can lag the integrator by a fraction of a tick. Never overwrite
    // its borrowed presentation object or derive an outcome from a toast.
    committed.flight = t.current()
    signals.turnTooLate = t.planning.display.turnTooLate
    const contacts = t.ports?.display.rebounds ?? 0
    if (contacts > rebounds) signals.stationContact = true
    rebounds = contacts
    // The fender can stop guidance even when the station deck is closed.
    // Retire its warning once the ship is outside the whole swept volume.
    const station = committed.flight.station
    if (signals.stationContact && (!station || station.range > fenderRange))
      signals.stationContact = false
    committed.panel = session.panel
    committed.scanProgress = game.scanProgress
    if (event) signals.event = event
    else if (signals.event) delete signals.event
    const hint = tutorial.observe(committed, signals)
    // A verified complete burn earned the result even if the pilot
    // reloads before opening the optional comparison.
    if ((hint?.stage === 'check' || hint?.stage === 'done') && !completed) {
      completed = true
      preference.remember()
    }
    return hint
  }

  const render: LessonAdapter = (editor, edge) => {
    if (disposed || !campaign.live || session.journal.objective === complete) return null
    // Only invite in the committed Earth frame. An accepted lesson still
    // owns its warnings and result, even while the HUD shows another frame.
    const atEarth = t.ship.frameId === 'earth'
    if (!atEarth && mode !== 'active') return null
    if (mode === undefined) {
      mode = preference.opening()
      if (mode === 'active') tutorial.replay()
    }
    if (edge === 'dismiss') {
      mode = 'replay'
      tutorial.dismiss()
      preference.remember()
    } else if ((edge === 'replay' || (edge === 'review' && mode !== 'active')) && atEarth) {
      mode = 'active'
      tutorial.replay()
      signals.scanning = Boolean(game.stats().scanning)
    }
    if (mode === 'offer') return tutorial.invitation(session, !!editor.draft)
    if (mode === 'replay') return atEarth ? mode : null
    signals.draft = editor.draft
    signals.newBurn = !!editor.newBurn
    signals.canExecute = editor.canExecute
    const hint = sample(edge === 'compared' || edge === 'review' ? edge : undefined)
    // A mission reading temporarily replaces Collect with Scan and can
    // require a long coast. Leave that control and its cue to the mission.
    if (
      session.reading &&
      (hint?.stage === 'scan' ||
        hint?.stage === 'scanning' ||
        hint?.stage === 'collect' ||
        hint?.stage === 'coast')
    )
      return null
    return hint
  }

  return {
    render,
    changed(event: 'added' | 'updated' | 'armed') {
      if (mode !== 'active') return
      signals.draft = null
      signals.canExecute = false
      sample(event)
    },
    guidance() {
      if (mode !== 'active') return
      sample(t.planning.display.guidance ? undefined : t.planning.outcome)
    },
    // A new scan has zero progress until the next frame. Only ask for a
    // fresh stats object on user actions, never for every running tick.
    scanning() {
      if (mode === 'active') signals.scanning = Boolean(game.stats().scanning)
    },
    advanced(seconds: number) {
      if (seconds > 0 || t.nav.paused) signals.scanning = game.scanProgress > 0
    },
    dispose() {
      disposed = true
      tutorial.dispose()
    },
  }
}
