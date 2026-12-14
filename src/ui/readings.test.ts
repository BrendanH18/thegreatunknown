import { expect, it } from 'vitest'
import { key, measure } from './readings'

it('uses SI units across ground, orbital and interplanetary regimes', () => {
  expect(measure(-3.25)).toBe('-3.25 m')
  expect(measure(0, true)).toBe('0.00 m/s')
  expect(measure(42.7, true)).toBe('42.7 m/s')
  expect(measure(7668.09, true)).toBe('7.668 km/s')
  expect(measure(408270)).toBe('408.3 km')
  expect(measure(384400000)).toBe('384400 km')
  expect(measure(149597870700)).toBe('149.6 Gm')
  expect(measure(NaN)).toBe('—')
})

it('uses applied physical bindings including punctuation and absent defaults', () => {
  expect(key({}, 'scan', 'F')).toBe('F')
  expect(key({ scan: 'KeyQ' }, 'scan', 'F')).toBe('Q')
  expect(key({ scan: 'BracketRight' }, 'scan', 'F')).toBe(']')
  expect(key({ pause: 'Space' }, 'pause', 'Escape')).toBe('Space')
})
