import type { Borrowed, Ship, State, Steering } from '../core/contracts'
import { createPilot } from '../ship'

/** Ten times the flight's tick. Fine for a hull that turns in seconds. */
const step = 0.1
const limit = 3600
/** Steps between yields. One step reads a dozen terrain heights. */
const batch = 4

export interface Rehearsal {
  readonly ship: Ship
  readonly time: number
  /** Measured height above the ground at the start, and the lowest on the way. */
  readonly first: number
  readonly lowest: number
}

export function copyShip(ship: Borrowed<Ship>, state: Borrowed<State> = ship): Ship {
  return {
    ...ship,
    position: { ...state.position },
    velocity: { ...state.velocity },
    attitude: { ...ship.attitude },
    angularVelocity: { ...ship.angularVelocity },
    hold: 'target',
  }
}

/** Fly a steering leg in advance with the real pilot around a point mass, until
 * it settles or `until` agrees. Null when it meets the ground or never ends. */
export function* rehearse(
  steering: Steering,
  ship: Ship,
  start: number,
  mu: number,
  level: number,
  until: () => boolean,
): Generator<void, Rehearsal | null, void> {
  const pilot = createPilot()
  const push = { x: 0, y: 0, z: 0 }
  const { position: p, velocity: v } = ship
  let first = 0
  let lowest = Infinity
  try {
    for (let i = 0; i * step < limit; i++) {
      if (i % batch === batch - 1) yield
      const time = start + i * step
      const trial = steering.plan(ship, time, step, level)
      const { clearance } = steering.status()
      if (!(clearance > 0)) return null
      if (i === 0) first = clearance
      lowest = Math.min(lowest, clearance)
      if (!trial || until()) return { ship, time, first, lowest }
      const profile = pilot.plan(ship, trial.controls, trial.target, level, null)
      profile.accelerationAt(step / 2, push)
      // Leapfrog, written out: this loop runs tens of thousands of times.
      let pull = -mu / Math.hypot(p.x, p.y, p.z) ** 3
      v.x += ((push.x + pull * p.x) * step) / 2
      v.y += ((push.y + pull * p.y) * step) / 2
      v.z += ((push.z + pull * p.z) * step) / 2
      p.x += v.x * step
      p.y += v.y * step
      p.z += v.z * step
      pull = -mu / Math.hypot(p.x, p.y, p.z) ** 3
      v.x += ((push.x + pull * p.x) * step) / 2
      v.y += ((push.y + pull * p.y) * step) / 2
      v.z += ((push.z + pull * p.z) * step) / 2
      pilot.commit(ship, step)
    }
    return null
  } finally {
    pilot.dispose()
  }
}
