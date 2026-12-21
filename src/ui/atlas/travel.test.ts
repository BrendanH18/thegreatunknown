import { expect, it } from 'vitest'
import type { AtlasSample, JumpQuote } from '../../core/contracts'
import { preview, properties, validStar } from './travel'

const current = {
  id: 'sun',
  name: 'Sun',
  spectralClass: 'G2V',
  absoluteMagnitude: 4.83,
  mass: 1.99e30,
  temperature: 5772,
  position: { x: 0, y: 0, z: 0 },
}
const ready = Object.freeze({
  fuelKg: 500 / 3,
  availableKg: 500 / 3,
  cooldownSeconds: 0,
  afterJumpSeconds: 20,
  blocked: null,
})
function offer(changes: Partial<JumpQuote> = {}) {
  const quote = Object.freeze({ ...ready, ...changes })
  const sample: AtlasSample = {
    current,
    stars: [current],
    description: '',
    revision: 1,
    visited: new Set(),
    quote: (id) => (id === 'hyg/2' ? quote : null),
  }
  return preview(sample, 'hyg/2')
}

it('keeps exact affordability even when displayed costs and balances round together', () => {
  expect(offer()).toMatchObject({ message: '', quote: ready })
  expect(offer().fuel).toContain('≈166.67 kg')
  expect(offer({ availableKg: 166.666 }).message).toContain('Insufficient')
  const paused = offer({ blocked: 'Paused', cooldownSeconds: 0.01 })
  expect(paused.message).toBe('Paused')
  expect(paused.fuel).toContain('1 s now · 20 s after jump')
  const ranked = offer({ fuelKg: 320 / 3, afterJumpSeconds: 12.8 })
  expect(ranked.fuel).toContain('≈106.67 kg')
  expect(ranked.fuel).toContain('12.8 s after jump')
  expect(ranked.quote?.fuelKg).toBe(320 / 3)
})

it('omits a placeholder price and cooldown for observation and locked drives', () => {
  for (const blocked of ['Observation only', 'Unlock the jump drive first']) {
    const result = offer({ blocked, fuelKg: 0, cooldownSeconds: 15 })
    expect(result.message).toBe(blocked)
    expect(result.fuel).toBe('')
  }
})

it('fails closed on malformed prices, durations and empty blocking reasons', () => {
  for (const field of ['fuelKg', 'availableKg', 'cooldownSeconds', 'afterJumpSeconds']) {
    for (const invalid of [NaN, Infinity, -1]) {
      expect(offer({ [field]: invalid }).message).toMatch(/Invalid/)
    }
  }
  expect(offer({ blocked: '  ' }).message).toMatch(/unavailable/)
  expect(offer({ blocked: 'Drive locked', fuelKg: Infinity }).message).toBe('Drive locked')
})

it('keeps zero-temperature compact objects visible and rejects invalid inputs before plotting', () => {
  const compact = { ...current, id: 'gen/1/0,12,0/8', spectralClass: 'BH', temperature: 0 }
  expect(validStar(compact)).toBe(true)
  expect(properties(compact)).toContain('Model')
  expect(properties(compact)).not.toContain('0 K')
  expect(validStar({ ...current, name: ' ' })).toBe(false)
  expect(validStar({ ...current, mass: 0 })).toBe(false)
  expect(validStar({ ...current, position: { x: NaN, y: 0, z: 0 } })).toBe(false)
})
