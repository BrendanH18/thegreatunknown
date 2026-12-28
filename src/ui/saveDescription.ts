import { flightDate, isFutureFlight, isPreview, type CloudSave } from '../core/cloudProtocol'
import type { Mode } from '../core/contracts'
import type { SaveDetails } from '../game/saveDetails'

// These are the three independent save slots. The two Exploration starts
// keep their original archive identifiers even after leaving their home star.
export const flightNames = {
  sol: 'Exploration · Earth',
  unknown: 'Exploration · The Great Unknown',
  sandbox: 'Sandbox',
}

export const matchingPreviews =
  'Matching previews can hide differences in progress. Check where each save came from.'

type Copy = SaveDetails & Pick<CloudSave, 'sourceSavedAt'> & { seed?: number | null }

// Compare only copies of the same slot. Keep the original device date even
// when a cloud upload arrived later, and leave undated backups undated.
export function choiceDescription(
  mode: Mode,
  save: Copy,
  others: Copy[],
  now = new Date(),
  future?: boolean,
) {
  const time = flightDate(save)
  const seconds =
    time !== undefined &&
    others.some((other) => {
      const otherTime = flightDate(other)
      return otherTime !== undefined && Math.floor(time / 60_000) === Math.floor(otherTime / 60_000)
    })
  const { seed } = save
  const distant =
    mode === 'unknown' && seed != null && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff
  return saveDescription(save, now, seconds, future) + (distant ? ' · Seed ' + seed : '')
}

export function saveDescription(
  details: Copy,
  now = new Date(),
  seconds = false,
  future?: boolean,
) {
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
      ...(seconds && { second: '2-digit' }),
      hourCycle: 'h23',
    })
    parts.push('Saved ' + day + ' at ' + time)
    if (future ?? isFutureFlight(savedAt, now.getTime())) parts.push('Future date')
  } else parts.push('Save date unavailable')
  return parts.join(' · ')
}
