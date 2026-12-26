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

  it('fits the framebuffer budgets without distorting the camera', () => {
    const budgets = { slow: 112000, low: 330000, medium: 480000, high: 921600, ultra: 921600 }
    for (const [w, h] of [
      [390, 844],
      [1280, 720],
      [4096, 2160],
    ] as const) {
      for (const quality of ['slow', 'low', 'medium', 'high', 'ultra'] as const) {
        const { width, height } = resolution(w, h, quality)
        expect(width * height).toBeLessThanOrEqual(budgets[quality])
        expect(Math.max(width, height)).toBeLessThanOrEqual(1440)
        expect(Math.abs(width / w - height / h)).toBeLessThan(1 / Math.min(w, h))
      }
    }
  })

  it('preserves desktop and phone detail without ignoring a lower player scale', () => {
    expect(resolution(1280, 720, 'high')).toEqual({ width: 1280, height: 720 })
    expect(resolution(390, 844, 'low')).toEqual({ width: 390, height: 844 })
    expect(resolution(1280, 720, 'high', 0.5)).toEqual({ width: 640, height: 360 })
    expect(() => resolution(0, 720, 'medium')).toThrow()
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
