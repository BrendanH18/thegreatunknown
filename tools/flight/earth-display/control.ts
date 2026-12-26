import type { Display } from '../earth-pilot/mission'
import { canAdvance } from '../low-flight/publication'

export function advancing(d: Display) {
  return (
    !d.opening &&
    !d.waiting &&
    d.picture.phase !== 'supported' &&
    canAdvance(d.picture.phase, d.paused, d.done)
  )
}

export function phase(d: Display) {
  if (d.opening) return 'loading'
  if (d.done) return d.picture.phase
  return d.waiting ?? (d.paused ? 'paused' : d.picture.phase)
}

// Only a still, current picture can grant a new burn. Keep the moving
// pilot's stop controls available during display preparation.
export function choices(d: Display, pending: boolean): readonly string[] {
  if (d.done) return []
  if (d.opening) return ['abort']
  if (pending) {
    if ('contact' in d.picture) return advancing(d) ? ['pause', 'abort'] : ['abort']
    if (d.waiting || d.paused) return ['abort']
    return d.picture.actions.filter((a) => a === 'pause' || a === 'abort')
  }
  if (d.waiting) return [d.waiting, 'abort']
  if (d.paused) return ['resume', 'abort']
  if (d.picture.phase === 'gate') return ['land', 'climb', 'pause', 'abort']
  if ('contact' in d.picture) {
    if (d.picture.phase === 'supported')
      return d.picture.departure && d.picture.permitted ? ['depart', 'abort'] : ['abort']
    return ['pause', 'abort']
  }
  return d.picture.actions.filter((a) => a !== 'brake' && a !== 'approach')
}
