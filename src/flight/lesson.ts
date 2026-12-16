import type { Progression, Session } from '../core/contracts'
import { complete } from '../game/guide'
import { createTutorial, type LessonSignals } from '../game/tutorial'
import type { LessonAdapter } from '../ui'
import type { Ticks } from './ticks'

const preference = 'tgu.firstOrbit.dismissed.v1'

// One observer belongs to one flight. A hidden candidate cannot read or
// change the player's invitation. Only dismissal survives a scene change.
export function flightLesson(
  t: Ticks,
  game: Progression,
  session: Session,
  campaign: { live: boolean },
) {
  const tutorial = createTutorial()
  const committed = { ...session }
  const signals: LessonSignals = { scanning: false, draft: null, canExecute: false }
  let mode: 'offer' | 'replay' | 'active' | undefined
  let disposed = false

  function sample(event?: LessonSignals['event']) {
    if (disposed || !campaign.live || mode !== 'active') return null
    // The HUD can lag the integrator by a fraction of a tick. Never overwrite
    // its borrowed presentation object or derive an outcome from a toast.
    committed.flight = t.current()
    committed.panel = session.panel
    committed.scanProgress = game.scanProgress
    if (event) signals.event = event
    else if (signals.event) delete signals.event
    return tutorial.observe(committed, signals)
  }

  const render: LessonAdapter = (editor, edge) => {
    if (disposed || !campaign.live || session.journal.objective === complete) return null
    // Only invite in the committed Earth frame. An accepted lesson still
    // owns its warnings and result, even while the HUD shows another frame.
    const atEarth = t.ship.frameId === 'earth'
    if (!atEarth && mode !== 'active') return null
    if (mode === undefined) {
      mode = 'offer'
      try {
        if (localStorage.getItem(preference) === '1') mode = 'replay'
      } catch {
        // Storage is optional, including on the first frame.
      }
    }
    if (edge === 'dismiss') {
      mode = 'replay'
      tutorial.dismiss()
      try {
        localStorage.setItem(preference, '1')
      } catch {
        // Dismissal still applies for this session.
      }
    } else if (edge === 'replay' && atEarth) {
      mode = 'active'
      tutorial.replay()
      signals.scanning = Boolean(game.stats().scanning)
    }
    if (mode !== 'active') return atEarth ? mode : null
    signals.draft = editor.draft
    signals.canExecute = editor.canExecute
    return sample(edge === 'compared' ? 'compared' : undefined)
  }

  return {
    render,
    changed(event: 'added' | 'armed') {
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
