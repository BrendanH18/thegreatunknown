import { flightDate, isPreview } from '../core/cloudProtocol'
import type { SaveDetails } from '../game/saveDetails'

// These are the three independent save slots. The two Exploration starts
// keep their original archive identifiers even after leaving their home star.
export const flightNames = {
  sol: 'Exploration · Earth',
  unknown: 'Exploration · The Great Unknown',
  sandbox: 'Sandbox',
}

export function saveDescription(details: SaveDetails, now = new Date()) {
  const { preview } = details
  const savedAt = flightDate(details)
  const parts: string[] = []
  if (isPreview(preview)) {
    const n = preview.surveyed
    parts.push(preview.location, n + (n === 1 ? ' world surveyed' : ' worlds surveyed'))
  }
  if (savedAt && Number.isSafeInteger(savedAt) && savedAt > 0 && savedAt < 8.64e15) {
    const date = new Date(savedAt)
    const day =
      date.toDateString() === now.toDateString()
        ? 'today'
        : date.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })
    const time = date.toLocaleTimeString('en-CA', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    parts.push('Saved ' + day + ' at ' + time)
  } else parts.push('Save date unavailable')
  return parts.join(' · ')
}
