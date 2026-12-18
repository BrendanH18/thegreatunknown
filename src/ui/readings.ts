import type { Bindings, Binding } from '../core/contracts'

export function key(bindings: Bindings, action: Binding, fallback: string) {
  const code = bindings[action] ?? fallback
  switch (code) {
    case 'BracketLeft':
      return '['
    case 'BracketRight':
      return ']'
    case 'Comma':
      return ','
    case 'Backquote':
      return '`'
    default:
      return code.replace(/^(Key|Digit)/, '')
  }
}

/** Time to the next event. Past 100 days the hours alone show it running. */
export function countdown(seconds: number) {
  if (!Number.isFinite(seconds)) return '—'
  const whole = Math.max(0, Math.ceil(seconds))
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const days = Math.floor(whole / 86400)
  const hours = two((whole / 3600) % 24)
  if (days >= 100) return `T− ${days} d ${hours} h`
  return `T− ${days ? days + ' d ' : ''}${hours}:${two((whole / 60) % 60)}:${two(whole % 60)}`
}

export function measure(value: number, rate = false) {
  if (!Number.isFinite(value)) return '—'
  const n = Math.abs(value)
  const suffix = rate ? '/s' : ''
  if (n < 1000) return value.toFixed(n < 10 ? 2 : 1) + ' m' + suffix
  if (n < 1e9) return (value / 1000).toFixed(n < 1e4 ? 3 : n < 1e6 ? 1 : 0) + ' km' + suffix
  return (value / 1e9).toPrecision(4) + ' Gm' + suffix
}
