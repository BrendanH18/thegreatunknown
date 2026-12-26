import type { Authority, Mode, StarSystem } from '../core/contracts'
import { zeroControls } from '../flight/telemetry'
import type { createEphemeris } from '../physics'
import { createShip } from '../ship'

/** Sol and one remote star. Only Earth and the Moon have a surface to land on. */
export function solAuthority(sol: StarSystem, other: string, mode: Mode = 'sol'): Authority {
  return {
    mode,
    seed: 42,
    generatorVersion: 1,
    homeId: 'sun',
    star: async (id) => (id === 'sun' ? sol.star : null),
    bodies: async (ids) =>
      ids.map((id) => ({
        id,
        systemId: id === other ? other : 'sun',
        landable: id === 'earth' || id === 'moon',
      })),
  }
}

/** A fresh ship and neutral navigation in a circular orbit at 400 km. */
export function circularOrbit(tree: ReturnType<typeof createEphemeris>, id: string) {
  const body = tree.sources.find((s) => s.body.id === id)!.body
  const r = body.radius + 400_000
  const ship = createShip(id, {
    position: { x: r, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(body.mu / r), z: 0 },
  })
  const nav = {
    controls: zeroControls(),
    target: id,
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  return { ship, nav }
}
