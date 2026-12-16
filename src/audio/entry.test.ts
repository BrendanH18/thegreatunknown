import { expect, test, vi } from 'vitest'
import { createEntry } from '../flight/entry'
import { createShip } from '../ship'
import { entryMonitor } from './entry'

function rig() {
  const ship = createShip('earth', {
    position: { x: 6400000, y: 0, z: 0 },
    velocity: { x: 0, y: 7600, z: 0 },
  })
  ship.heat = 0.75
  const entry = createEntry(ship, { temperatureK: 1200, shieldKg: 24, integrity: 1 })
  const source = { sample: vi.fn(entry.sample), read: vi.fn(entry.read) }
  const { state, observe } = entryMonitor(source)
  Object.assign(entry.trial, { bodyId: 'earth', density: 0.01, speed: 7600, dynamicPa: 288800 })
  return { entry, source, state, observe }
}

test('rejected and recycled trials have no authority, even during a held warning', () => {
  const { entry, source, state, observe } = rig()
  observe(0, 'earth', true, 0)
  expect(entry.prepare(1 / 60, 0).shieldKgS).toBeGreaterThan(0)
  entry.cancel()
  expect(() => entry.prepare(1 / 60, 5)).toThrow()
  observe(0, 'earth', true, 3)
  expect(source.sample).toHaveBeenCalledTimes(1)
  expect(state.pressure).toBe(0)
  expect(state.alert).toBe('')
  entry.prepare(1 / 60, 0)
  entry.commit()
  observe(1, 'earth', true, 4)
  expect(state.pressure).toBe(288800)
  expect(state.alert).toBe('') // already hot at the initial checkpoint
  entry.dispose()
})

test('warn once per escalation, suppress a burst, rearm only after sustained recovery', () => {
  const { source, state, observe } = rig()
  const shield = { ...source.read(), hullWarning: '' as const, temperatureK: 300, heat: 0 }
  source.read.mockReturnValue(shield)
  source.sample.mockReturnValue({
    bodyId: 'earth',
    density: 1,
    dynamicPa: 500,
    speed: 32,
    pressurePa: 1,
    dissipationW: 1,
  })
  let tick = 0
  function next(now: number, change: Partial<typeof shield>) {
    Object.assign(shield, change)
    observe(++tick, 'earth', true, now)
    return state.alert
  }
  expect(next(0, {})).toBe('')
  expect(next(1, { shieldWarning: 'ablating', shieldKgS: 1 })).toBe('hot')
  expect(next(1.1, { shieldWarning: 'low', shieldKg: 4 })).toBe('')
  expect(state.suppressed).toBe(1)
  expect(next(2, {})).toBe('')
  expect(next(3, { shieldWarning: 'depleted', shieldKg: 0, shieldKgS: 0 })).toBe('depleted')
  expect(next(5, { shieldWarning: '', shieldKg: 24 })).toBe('')
  expect(next(6, { shieldWarning: 'ablating' })).toBe('')
  next(7, { shieldWarning: '' })
  next(9.1, {})
  expect(next(9.2, { shieldWarning: 'ablating' })).toBe('hot')
})

test('foreground, sector, invalid and retired readings cannot replay an edge', () => {
  const { source, state, observe } = rig()
  observe(1, 'earth', true, 0)
  observe(2, 'earth', false, 1)
  observe(2, 'earth', true, 2)
  expect(state.valid).toBe(false)
  expect(source.sample).toHaveBeenCalledTimes(1)
  observe(3, 'earth', true, 3)
  expect(state.alert).toBe('')
  source.sample.mockReturnValue({
    bodyId: 'earth',
    density: 1,
    dynamicPa: 500,
    speed: 32,
    pressurePa: 1,
    dissipationW: 1,
  })
  observe(4, 'mars', true, 4)
  expect(state.valid).toBe(false)
  observe(5, 'earth', true, 5)
  expect(state.valid).toBe(true)
  observe(4, 'earth', true, 6)
  expect(state.valid).toBe(false)
  source.read.mockImplementationOnce(() => {
    throw Error('retired')
  })
  observe(6, 'earth', true, 7)
  expect(state.valid).toBe(false)
  source.read.mockReturnValue({ ...source.read(), heat: NaN })
  observe(7, 'earth', true, 8)
  expect(state.valid).toBe(false)
  expect(state.alert).toBe('')
})
