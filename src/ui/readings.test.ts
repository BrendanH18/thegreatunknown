import { expect, it, vi } from 'vitest'
import { adaptAutopilotPath, countdown, key, measure } from './readings'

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

it('uses the same units for both ends of a circular orbit near a unit boundary', () => {
  for (const offset of [-0.0001, 0, 0.0001]) {
    expect(measure(1e9 + offset)).toBe('1.000 Gm')
    expect(measure(1000 + offset)).toBe('1.000 km')
  }
  expect(measure(1e9 - 501)).toBe('999999 km')
  expect(measure(999.94)).toBe('999.9 m')
  expect(measure(-999.99, true)).toBe('-1.000 km/s')
})

it('uses applied physical bindings including punctuation and absent defaults', () => {
  expect(key({}, 'scan', 'F')).toBe('F')
  expect(key({ scan: 'KeyQ' }, 'scan', 'F')).toBe('Q')
  expect(key({ scan: 'BracketRight' }, 'scan', 'F')).toBe(']')
  expect(key({ pause: 'Space' }, 'pause', 'Escape')).toBe('Space')
})

it('counts whole seconds to zero and drops to hours beyond a hundred days', () => {
  expect(countdown(59.2)).toBe('T− 00:01:00')
  expect(countdown(0.01)).toBe('T− 00:00:01')
  expect(countdown(0)).toBe('T− 00:00:00')
  expect(countdown(-5)).toBe('T− 00:00:00')
  expect(countdown(86399)).toBe('T− 23:59:59')
  expect(countdown(86399.5)).toBe('T− 1 d 00:00:00')
  expect(countdown(100 * 86400 - 1)).toBe('T− 99 d 23:59:59')
  expect(countdown(11178 * 86400 + 7.9 * 3600)).toBe('T− 11178 d 07 h')
  expect(countdown(NaN)).toBe('—')
  expect(countdown(Infinity)).toBe('—')
})

it('adapts Autopilot menu paths for nested and desktop toolbars without doubling Maps', () => {
  expect(adaptAutopilotPath('Autopilot → Fly to… → Moon', true)).toBe(
    'Maps → Autopilot → Fly to… → Moon',
  )
  expect(adaptAutopilotPath('Check Autopilot → Fly to… → Earth', true)).toBe(
    'Check Maps → Autopilot → Fly to… → Earth',
  )
  expect(adaptAutopilotPath('Autopilot · Review course in Fly to…', true)).toBe(
    'Maps → Autopilot · Review course in Fly to…',
  )
  expect(adaptAutopilotPath('Autopilot · Check a stop at Jupiter', true)).toBe(
    'Maps → Autopilot · Check a stop at Jupiter',
  )
  expect(adaptAutopilotPath('Check Autopilot for Pe near 150 km', true)).toBe(
    'Check Maps → Autopilot for Pe near 150 km',
  )
  expect(
    adaptAutopilotPath('Two-body tug · Skip the coast, then use Autopilot → Fly to…', true),
  ).toBe('Two-body tug · Skip the coast, then use Maps → Autopilot → Fly to…')
  expect(adaptAutopilotPath('Maps → Autopilot → Coast to → Apoapsis.', true)).toBe(
    'Maps → Autopilot → Coast to → Apoapsis.',
  )
  expect(adaptAutopilotPath('Preview in Autopilot. Engage to depart.', true)).toBe(
    'Preview in Maps → Autopilot. Engage to depart.',
  )
  expect(adaptAutopilotPath('Autopilot engaged · steer to take over', true)).toBe(
    'Autopilot engaged · steer to take over',
  )
  expect(adaptAutopilotPath('Autopilot · warp up to 10000×', true)).toBe(
    'Autopilot · warp up to 10000×',
  )
  expect(adaptAutopilotPath('Autopilot → Fly to… → Moon', false)).toBe('Autopilot → Fly to… → Moon')
  // Whatever a narrow toolbar rewrites, a wide one gets back.
  for (const text of [
    'Preview in Autopilot. Engage to depart.',
    'Autopilot · Review course in Fly to…',
    'Check Autopilot for Pe near 150 km',
  ])
    expect(adaptAutopilotPath(adaptAutopilotPath(text, true), false)).toBe(text)
  expect(adaptAutopilotPath('Maps → Autopilot → Coast to → Apoapsis.', false)).toBe(
    'Autopilot → Coast to → Apoapsis.',
  )
})

it('reuses a single MediaQueryList and skips matchMedia when text has no Autopilot', () => {
  const original = globalThis.matchMedia
  const mql = {
    matches: true,
    media: '(max-width: 1319px), (max-height: 510px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList
  const spy = vi.fn(() => mql)
  globalThis.matchMedia = spy
  try {
    for (let i = 0; i < 60; i++) {
      expect(adaptAutopilotPath('Scan Earth')).toBe('Scan Earth')
    }
    expect(spy).toHaveBeenCalledTimes(0)
    for (let i = 0; i < 60; i++) {
      expect(adaptAutopilotPath('Autopilot → Fly to… → Moon')).toBe(
        'Maps → Autopilot → Fly to… → Moon',
      )
    }
    expect(spy).toHaveBeenCalledTimes(1)
  } finally {
    globalThis.matchMedia = original
  }
})
