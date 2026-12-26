import type { FieldSample } from './contracts'

/** Sampling and suit limits, in metres unless noted. */
export const samplingRadius = 2.5
export const boardingRadius = 8.5
export const gearRadius = 5.1
export const radioRange = 1000
export const sampleLimit = 2048
export const sampleKinds = ['vein', 'fragment', 'core', 'ridge'] as const

export function coordinates(s: FieldSample, separator = ', ') {
  const lat = Math.abs(s.latitude).toFixed(6) + (s.latitude < 0 ? '° S' : '° N')
  const lon = Math.abs(s.longitude).toFixed(6) + (s.longitude < 0 ? '° W' : '° E')
  return lat + separator + lon
}
