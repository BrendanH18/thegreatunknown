import { expect, it } from 'vitest'
import { trimRisk } from './landingRisk'

const moon = { gravity: 1.62, vertical: 0, gap: 25 }
const hover = 0.162

it('keeps a slow drift at hover clear until a fast descent is imminent', () => {
  for (const [gap, degrees] of [
    [500, 2],
    [100, 5],
  ] as const) {
    const upright = Math.cos((degrees * Math.PI) / 180)
    expect(trimRisk({ ...moon, gap }, hover, hover, upright)).toBe(false)
    expect(trimRisk({ ...moon, gap, vertical: -0.7 }, hover, hover, upright)).toBe(true)
  }
})

it('warns before speed builds, and clears only when the trim can arrest the fall in time', () => {
  expect(trimRisk(moon, 0.03, hover, 1)).toBe(true)
  expect(trimRisk(moon, 0, hover, 1)).toBe(true)
  expect(trimRisk(moon, 0.4, 0, 1)).toBe(true)
  expect(trimRisk({ ...moon, vertical: -6 }, 0.3, hover, 1)).toBe(false)
  expect(trimRisk({ ...moon, vertical: -6, gap: 2 }, 0.3, hover, 1)).toBe(true)
})
