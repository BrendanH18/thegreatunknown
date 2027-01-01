import { configuration, selectedPlayer } from '../cloud/clerk'
import type { FlightPlayer } from '../cloud/player'
import type { FlightStart } from '../core/flightStart'

// Like the pending launch, the interrupted program belongs to one tab's
// history entry. It is only a notice, never a request to start guidance.
function pilot(player: FlightPlayer) {
  if (!player.current()) return
  if (!player.signedIn) return 'guest'
  const config = configuration()
  const id = config && selectedPlayer(config)
  if (config && id) return config.origin + '/' + id
}

export function rememberTrip(player: FlightPlayer, { mode, seed }: FlightStart, title: string) {
  try {
    const entry = { ...history.state }
    const owner = title && pilot(player)
    if (owner) entry.interruptedTrip = { mode, seed, owner, title }
    else delete entry.interruptedTrip
    history.replaceState(entry, '')
  } catch {
    // An unavailable history must not interfere with guidance or saving.
  }
}

export function takeTrip(player: FlightPlayer, { mode, seed }: FlightStart) {
  try {
    if (!history.state?.interruptedTrip) return
    const { interruptedTrip: trip, ...entry } = history.state
    history.replaceState(entry, '')
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (
      navigation?.type === 'reload' &&
      trip.mode === mode &&
      trip.seed === seed &&
      trip.owner &&
      trip.owner === pilot(player) &&
      typeof trip.title === 'string' &&
      trip.title.length <= 120
    )
      return trip.title as string
  } catch {
    // Resume normally when this tab cannot supply a reliable hint.
  }
}
