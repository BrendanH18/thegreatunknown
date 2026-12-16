import type { Body } from '../core/contracts'

// Planck radiance relative to 6600 K at the same wavelength. The
// wavelength prefactor cancels. The sky normalizes Y to preserve V.
export function band(nm: number, kelvin: number) {
  const t = 14387769 / nm
  return Math.expm1(t / 6600) / Math.expm1(t / kelvin)
}

// Surface and chart colours are bounded sRGB, so normalize by the
// brightest linear channel instead. Preserve the authored solar palette.
export function bodyTint(body: Body) {
  if (body.kind !== 'star' || body.id === 'sun' || !(body.temperature > 0)) return body.color
  return starTint(body.temperature)
}

export function starTint(temperature: number) {
  const k = Math.max(1500, Math.min(50000, temperature))
  const r = band(610, k)
  const g = band(550, k)
  const b = band(465, k)
  const peak = Math.max(r, g, b)
  function channel(value: number) {
    const x = value / peak
    return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))
  }
  return (channel(r) << 16) | (channel(g) << 8) | channel(b)
}
