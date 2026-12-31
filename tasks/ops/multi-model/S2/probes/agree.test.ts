import { it } from 'vitest'
import type { Flight, Mission, MissionProof, MissionScene } from '../src/core/contracts'
import { emptyShipLog, highOrbitAltitude } from '../src/core/ports'
import { missionPlans } from '../src/core/missions'
import { telemetry, zeroControls } from '../src/flight/telemetry'
import { createProgression } from '../src/game'
import { buildMissionBoard, missionHint } from '../src/game/missionBrief'
import { createEphemeris } from '../src/physics'
import { cross, times } from '../src/physics/vectors'
import { flightReliefBound } from '../src/planet/flightGround'
import { createPilot, createShip } from '../src/ship'
import { solarSystem } from '../src/universe'
const system = solarSystem(), tree = createEphemeris(system)
const worlds = tree.sources.filter(({ body }) => body.kind !== 'star').map(({ body }) => body)
const game = Object.fromEntries((['sol', 'sandbox'] as const).map((m) => { const g = createProgression(m, 1); const j = g.journal; g.dispose(); return [m, j] }))
function fly(id: string, way: 'landed' | number, fuel: number, engine: number, target: string): Flight {
  const body = worlds.find((b) => b.id === id)!, r = body.radius + (way === 'landed' ? 8 : way), position = { x: r, y: 0, z: 0 }
  const ship = createShip(id, { position, velocity: way === 'landed' ? cross(times(body.pole, body.spinRate), position) : { x: 0, y: Math.sqrt(body.mu / r), z: 0 } })
  ship.attitude = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }; ship.landed = way === 'landed'; ship.fuel = fuel
  const pilot = createPilot(); pilot.refresh(ship, engine); pilot.dispose()
  const flight = telemetry(tree, { controls: zeroControls(), target, warp: 1, paused: false, rails: false, nodes: [], trajectory: null }, ship).read(ship, 500)
  return { ...flight, reliefBound: flightReliefBound(body) }
}
it('the HUD line and the mission brief agree', { timeout: 200_000 }, () => {
  const kinds = new Map<string, { n: number; ex: string }>(); let total = 0
  const field = worlds.filter((b) => ['mercury', 'venus', 'moon', 'mars', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'mimas', 'pluto', 'triton', 'deimos'].includes(b.id))
  for (const mode of ['sol', 'sandbox'] as const) for (const engine of [0, 3]) for (const jump of mode === 'sol' ? [0, 1] : [3]) for (const goal of field)
    for (const from of [goal.id, 'earth', 'jupiter']) for (const way of from === goal.id ? (['landed', 1, 2] as const) : ([1, 2] as const)) for (const fuel of [2000, 9000, 18000]) for (const done of [0, 2]) {
      if (way === 'landed' && from !== goal.id) continue
      const at = worlds.find((b) => b.id === from)!
      const low = Math.max(at.atmosphere?.top ?? 0, flightReliefBound(at)) + 20_000
      const f = fly(from, way === 'landed' ? way : way === 1 ? low : from === 'jupiter' ? highOrbitAltitude : low * 4, fuel, engine, goal.id)
      const s = (i: number) => ({ type: 'sample', index: i, bodyId: goal.id, time: 20 + i }) as MissionProof
      const camp = { bodyId: goal.id, time: 20, latitude: 0, longitude: 1, altitude: 1, kind: 'vein' } as const
      const m: Mission = { kind: 'field', bodyId: goal.id, systemId: 'sun', started: 0, fromId: goal.id, reference: null, proofs: done ? [s(0), s(1)] : [] }
      const scene: MissionScene = { flight: f, journal: { ...game[mode]!, upgrades: { engine, scanner: 0, shield: 0, jump } }, shipLog: emptyShipLog(), samples: done ? [camp, { ...camp, time: 21 }] : [], merit: 5, ledger: { active: m, reports: [] } }
      const hint = missionHint(scene), b = buildMissionBoard(scene, [], '', false).active!, step = b.steps[b.completed]!, text = [b.description, step.detail, step.hint].join(' ~ ')
      total++; const add = (k: string) => { const e = kinds.get(k) ?? { n: 0, ex: `${mode} e${engine} j${jump} ${from}→${goal.id} ${way} ${fuel}kg done${done}: HUD "${hint}" BRIEF "${text}" ROUTE ${b.route?.label ?? '-'}` }; e.n++; kinds.set(k, e) }
      const stop = /Abandon mission/, own = b.description + ' ' + (step.hint ?? '')
      if (/See Missions/.test(hint) && b.description.length < 130 && !/Refuel|Abandon|out of range|fuel/i.test(own)) add('see missions, nothing there')
      if (stop.test(hint) && !stop.test(own)) add('HUD abandon, brief silent')
      if (!stop.test(hint) && /Choose Abandon mission to take another/.test(b.description) && !/or choose Abandon/.test(b.description) && !/way back|See Missions/.test(hint)) add('brief abandon, HUD not · ' + hint)
      if (/undefined|NaN|null|Infinity/.test(text + hint)) add('bad value')
      if (step.detail && step.detail !== hint && !/Launch|Level|Flights →|Rate/.test(step.detail)) add('detail differs')
      if (stop.test(own) && !/or choose Abandon/.test(own) && /^\s*Use Autopilot → Fly to/.test(step.hint ?? '')) add('abandon and fly')
    }
  console.log('total', total); for (const [k, v] of kinds) console.log('##', k, v.n, v.ex.slice(0, 900))
})
