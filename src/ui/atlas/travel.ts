import type { AtlasSample, JumpQuote, Star } from '../../core/contracts'
import { ly } from './geometry'

export function validStar(star: Star) {
  return (
    typeof star?.id === 'string' &&
    !!star.id.trim() &&
    typeof star.name === 'string' &&
    !!star.name.trim() &&
    typeof star.spectralClass === 'string' &&
    Number.isFinite(star.absoluteMagnitude) &&
    Number.isFinite(star.temperature) &&
    star.temperature >= 0 &&
    Number.isFinite(star.mass) &&
    star.mass > 0 &&
    [star.position?.x, star.position?.y, star.position?.z].every(
      (v) => Number.isFinite(v) && Math.abs(v) <= 327680 * ly,
    )
  )
}

export function properties(star: Star) {
  const source = star.id === 'sun' ? 'Sol' : star.id.startsWith('hyg/') ? 'HYG' : 'Model'
  const temperature = star.temperature ? Math.round(star.temperature) + ' K · ' : ''
  const mass = star.mass.toExponential(2) + ' kg'
  return `${source} · ${star.spectralClass || 'Unknown spectrum'} · ${star.id === 'sun' ? '' : 'Est. '}${temperature}${mass}`
}

function kg(n: number) {
  if (n > 0 && n < 0.01) return 'under 0.01 kg'
  const rounded = +n.toFixed(2)
  return (rounded === n ? '' : '≈') + rounded + ' kg'
}

// Keep the exact quote for confirmation. Rounding must never decide affordability.
export function preview(sample: AtlasSample, id: string) {
  let q: JumpQuote | null
  try {
    q = sample.quote(id)
  } catch {
    return { message: 'Quote unavailable · Select again to retry' }
  }
  if (q === null) return { message: 'Checking jump…' }
  const block =
    q?.blocked === null
      ? ''
      : (typeof q?.blocked === 'string' && q.blocked.trim()) || 'Jump unavailable'
  if (
    !q ||
    [q.fuelKg, q.availableKg, q.cooldownSeconds, q.afterJumpSeconds].some(
      (n) => !Number.isFinite(n) || n < 0,
    )
  )
    return { message: block || 'Invalid jump quote' }
  const cooling = q.cooldownSeconds > 0
  const message =
    block || (cooling ? 'Drive cooling' : q.fuelKg > q.availableKg ? 'Insufficient fuel' : '')
  const fuel =
    block && !q.fuelKg
      ? ''
      : `Cost ${kg(q.fuelKg)} · Aboard ${kg(q.availableKg)}\nCooldown ${Math.ceil(q.cooldownSeconds)} s now · ${q.afterJumpSeconds} s after jump`
  const left = q.availableKg - q.fuelKg
  const warning =
    !message && !q.freeService && id !== 'sun' && left < q.fuelKg
      ? `You could be stranded\n${kg(left)} left · ${kg(q.fuelKg - left)} short of another jump at this price. No station there.`
      : ''
  return { message, fuel, warning, quote: q }
}
