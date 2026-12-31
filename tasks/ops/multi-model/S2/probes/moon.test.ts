import { it } from 'vitest'
import type { Mission, MissionScene } from '../src/core/contracts'
import { emptyShipLog } from '../src/core/ports'
import { telemetry, zeroControls } from '../src/flight/telemetry'
import { createProgression } from '../src/game'
import { buildMissionBoard, missionHint } from '../src/game/missionBrief'
import { createEphemeris } from '../src/physics'
import { cross, times } from '../src/physics/vectors'
import { flightReliefBound } from '../src/planet/flightGround'
import { createPilot, createShip } from '../src/ship'
import { solarSystem } from '../src/universe'
const tree = createEphemeris(solarSystem())
const g = createProgression('sol', 1), journal = g.journal; g.dispose()
it('low fuel over station worlds', () => {
  for (const id of ['moon', 'mars', 'mercury', 'io']) for (const way of [110_000, 200_000, 'landed'] as const) for (const fuel of [600, 1500, 2500, 3700, 5000, 7000, 9000, 18000]) {
    const body = tree.sources.find((s) => s.body.id === id)!.body, r = body.radius + (way === 'landed' ? 8 : way), position = { x: r, y: 0, z: 0 }
    const ship = createShip(id, { position, velocity: way === 'landed' ? cross(times(body.pole, body.spinRate), position) : { x: 0, y: Math.sqrt(body.mu / r), z: 0 } })
    ship.attitude = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }; ship.landed = way === 'landed'; ship.fuel = fuel
    const pilot = createPilot(); pilot.refresh(ship, 0); pilot.dispose()
    const flight = { ...telemetry(tree, { controls: zeroControls(), target: id, warp: 1, paused: false, rails: false, nodes: [], trajectory: null }, ship).read(ship, 500), reliefBound: flightReliefBound(body) }
    const m: Mission = { kind: 'field', bodyId: id, systemId: 'sun', started: 0, fromId: id, reference: null, proofs: [] }
    const scene: MissionScene = { flight, journal, shipLog: emptyShipLog(), samples: [], merit: 0, ledger: { active: m, reports: [] } }
    const b = buildMissionBoard(scene, [], '', false).active!, o = buildMissionBoard({ ...scene, ledger: { active: null, reports: [] } }, [], '', false).offers.some((x) => x.kind === 'field')
    console.log(`## ${id} ${way} ${fuel} dv${Math.round(flight.ship.deltaV)} offered=${o} HUD "${missionHint(scene)}" BRIEF "${b.description.slice(100, 420)}"`)
  }
})
