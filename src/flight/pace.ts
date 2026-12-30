import type { Ticks } from './ticks'

const maxSteps = 96
const budgetMs = 4

function pace(t: Ticks) {
  if (t.ports?.active) return t.ports.pace
  if (t.autopilot?.display.fastCoast === 'active') return maxSteps
  return t.landing?.pace ?? 1
}

/** Repeat the same input, physics and log callbacks. Never lengthen a
 * solver step. Each step can drop the allowed pace, including the first
 * one if the pilot pressed a key between frames. */
export function pacedSteps(
  t: Ticks,
  step: (dt: number) => void,
  switched: (() => void) | undefined,
  dt: number,
) {
  const count = pace(t)
  const fast = t.autopilot?.display.fastCoast === 'active' ? t.autopilot : null
  const stop = fast ? performance.now() + budgetMs : 0
  for (let i = 0; i < count; i++) {
    step(dt)
    switched?.()
    if (fast && i && t.stats().accepted > 0) fast.stats.fastCoastSteps++
    if (
      t.nav.paused ||
      pace(t) < count ||
      t.stats().accepted === 0 ||
      (fast && performance.now() >= stop)
    )
      break
  }
}
