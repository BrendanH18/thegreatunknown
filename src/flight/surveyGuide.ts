import type { Authority, Journal, Progression, Session, Voyage } from '../core/contracts'
import { campaignHint, type CampaignHint } from '../game/campaignHint'
import { createSurveyGuidance } from '../ui/surveyGuidance'
import type { Ticks } from './ticks'

interface Reading {
  owners: WeakSet<Authority | Journal>
  time: number
  primary: string
  target: string | undefined
  paused: boolean
  scanning: boolean
  hint: CampaignHint | null
}

// Read only at the panel request and at menu changes. Never keep a borrowed
// Flight, planner, journal or selected catalogue entry as a snapshot.
export function readSurvey(
  ticks: Pick<Ticks, 'contact' | 'destroyed' | 'current'>,
  game: Progression,
  session: Session,
  voyage: Pick<Voyage, 'authority' | 'home'>,
  problem: () => string,
  request?: Reading,
): Reading | undefined {
  try {
    const { authority, home } = voyage
    const { journal } = game
    if (
      ticks.contact ||
      ticks.destroyed ||
      session.panel !== (request ? 'menu' : 'flight') ||
      session.journal !== journal ||
      (journal.mode !== 'sol' && journal.mode !== 'unknown') ||
      authority.mode !== journal.mode ||
      authority.seed !== journal.seed ||
      authority.homeId !== home.id ||
      (request && (!request.owners.has(authority) || !request.owners.has(journal)))
    )
      return
    const flight = ticks.current()
    const { ship, time } = flight
    if (ship.landed || !(ship.integrity > 0) || !Number.isFinite(time)) return
    const primary = ship.frameId
    const target = flight.target?.body.id
    if (
      request &&
      (!flight.paused ||
        request.time !== time ||
        request.primary !== primary ||
        request.target !== target)
    )
      return
    const stats = game.stats()
    if (typeof stats.scanning !== 'string' || typeof stats.journalProblem !== 'string') return
    const scanProgress = game.scanProgress
    const scanning = !!stats.scanning || scanProgress > 0
    if (request && scanning) return
    // Re-evaluate the same decision, including the pilot's own pause. The
    // menu itself pauses and clears controls. Never promote a changed offer.
    const paused = request?.paused ?? flight.paused
    const hint = campaignHint(
      { ...session, flight: { ...flight, paused }, panel: 'flight', scanProgress },
      { home, scanning, journalProblem: problem() || stats.journalProblem },
    )
    if (!hint) return
    if (request?.scanning) return { ...request, hint: null }
    if (request && JSON.stringify(request.hint) !== JSON.stringify(hint)) return
    // A load can reproduce the same seed, time, target and hint. A jump
    // can even keep its authority. Neither continues the old journal.
    const owners = request?.owners ?? new WeakSet([authority, journal])
    return { owners, time, primary, target, paused, scanning, hint }
  } catch {
    // Optional advice must not interrupt a panel request or archive work.
    return
  }
}

export function mountSurvey(root: HTMLElement) {
  const menu = root.querySelector('.flight-menu[open]')
  const status = menu?.querySelector(':scope > .notice')
  const back = menu?.querySelector<HTMLElement>('.back')
  if (!status || !back) return
  const host = document.createElement('div')
  status.after(host)
  const guide = createSurveyGuidance(host, back)
  return {
    update(reading?: Reading) {
      guide.update(
        reading?.hint ?? null,
        reading?.scanning
          ? 'Opening this menu cancelled the scan. Return to flight to scan again.'
          : '',
      )
    },
    dispose() {
      guide.dispose()
      host.remove()
    },
  }
}
