import { describe, expect, it } from 'vitest'
import { pace, resolution } from '../../tools/flight/return-view/pace'
import { canWatch } from '../../tools/flight/earth-display/instruments.mjs'

describe('Earth return controls', () => {
  it('keeps real-time grants at 60 Hz across refresh rates and drops hidden time', () => {
    for (const rate of [30, 60, 90, 120]) {
      const clock = pace(false)
      let count = 0
      for (let i = 0; i <= rate; i++) count += clock.grant((1000 * i) / rate)
      expect(count).toBe(60)
      clock.reset()
      expect(clock.grant(90000)).toBe(0)
      expect(clock.grant(91000)).toBe(8)
    }
  })

  it('gives fast assist one bounded work slice per frame, even after a long stall', () => {
    const clock = pace(true)
    expect(clock.grant(0)).toBe(64)
    expect(clock.grant(90000)).toBe(64)
    expect(() => clock.grant(Infinity)).toThrow(RangeError)
  })

  it('fits both framebuffer budgets without distorting the camera', () => {
    for (const [w, h] of [
      [390, 844],
      [1280, 720],
      [4096, 2160],
    ] as const) {
      for (const reduced of [true, false]) {
        const { width, height } = resolution(w, h, reduced)
        expect(width * height).toBeLessThanOrEqual(reduced ? 112000 : 480000)
        expect(Math.max(width, height)).toBeLessThanOrEqual(1440)
        expect(Math.abs(width / w - height / h)).toBeLessThan(1 / Math.min(w, h))
      }
    }
  })

  it('offers sunset only on confirmed ground support', () => {
    const picture = { phase: 'supported', ship: { landed: true } }
    const page = { picture, paused: false, done: false }
    expect(canWatch(page)).toBe(true)
    expect(canWatch({ ...page, paused: true })).toBe(false)
    expect(canWatch({ ...page, done: true })).toBe(false)
    expect(canWatch({ ...page, picture: { ...picture, phase: 'settling' } })).toBe(false)
    expect(canWatch({ ...page, picture: { ...picture, ship: { landed: false } } })).toBe(false)
  })
})
