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
function offer(changes: Partial<JumpQuote> = {}, destination = 'hyg/2') {
  const quote = Object.freeze({ ...ready, ...changes })
  const sample: AtlasSample = {
    current,
    stars: [current],
    description: '',
    revision: 1,
    visited: new Set(),
    quote: (id) => (id === destination ? quote : null),
  }
  return preview(sample, destination)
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

it('compares unrounded fuel against two fitted fares and explains even a tiny shortage', () => {
  const fuelKg = 320 / 3
  expect(offer({ fuelKg, availableKg: 2 * fuelKg }).warning).toBe('')
  const marginal = offer({ fuelKg, availableKg: 2 * fuelKg - 0.001 })
  expect(marginal.warning).toContain('≈106.67 kg left · under 0.01 kg short')
  expect(offer({ fuelKg: 160, availableKg: 230 }).warning).toContain('70 kg left · 90 kg short')
  expect(offer().warning).toContain('0 kg left · ≈166.67 kg short')
})

it('omits stranding warnings for Sol, free service and unavailable jumps', () => {
  expect(offer({}, 'sun').warning).toBe('')
  for (const changes of [
    { freeService: true },
    { fuelKg: 0, availableKg: 0 },
    { blocked: 'Cut thrust before jumping' },
    { cooldownSeconds: 0.01 },
    { availableKg: 166.666 },
  ])
    expect(offer(changes).warning).toBe('')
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
