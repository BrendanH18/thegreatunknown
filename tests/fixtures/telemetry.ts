import type { Ship, StarSystem } from '../../src/core/contracts'
import { telemetry, zeroControls } from '../../src/flight/telemetry'
import { createEphemeris } from '../../src/physics'

/** One reading from a coasting, unpaused ship. */
export function reading(
  system: StarSystem,
  ship: Ship,
  time: number,
  target: string | null = null,
) {
  const tree = createEphemeris(system)
  tree.sample(time)
  const nav = {
    warp: 1,
    paused: false,
    rails: false,
    target,
    controls: zeroControls(),
    nodes: [],
    trajectory: null,
  }
  return telemetry(tree, nav, ship).read(ship, time)
}
