import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Journal, Mission, MissionScene } from '../../src/core/contracts'
import { emptyMissions } from '../../src/core/missions'
import { emptyShipLog } from '../../src/core/ports'
import { arrivalTime } from '../../src/flight/arrival'
import { createProgression } from '../../src/game'
import { buildMissionBoard, missionHint } from '../../src/game/missionBrief'
import { cross, times } from '../../src/physics/vectors'
import { flightReliefBound } from '../../src/planet/flightGround'
import { createPilot, createShip } from '../../src/ship'
import { reading } from '../fixtures/telemetry'
import { openVoyage } from '../fixtures/voyage'

const full = { engine: 3, scanner: 3, shield: 3, jump: 3 }
const stock = { engine: 0, scanner: 0, shield: 0, jump: 1 }
const giveUp = /Don’t land|Abandon mission|No way back|Check saved flights/

beforeEach(() =>
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin'))),
)
afterEach(() => vi.unstubAllGlobals())

interface Place {
  /** Metres above the mean radius. */
  altitude: number
  /** In a circular orbit, on the pads or going straight up. */
  way: 'orbit' | 'landed' | number
  fuel: number
  gap?: number
  wallet?: Pick<Journal, 'data' | 'resources'>
}

/** A field mission to one generated world, from anywhere in its system. */
async function field(seed: number, index: number, mode: 'unknown' | 'sandbox', upgrades = full) {
  const voyage = await openVoyage('unknown', seed, new AbortController().signal)
  const system = voyage.system(voyage.home)
  voyage.dispose()
  const game = createProgression(mode, seed)
  const base = game.journal
  game.dispose()
  const planet = (n: number) => system.bodies.find(({ id }) => id.endsWith('/start/p' + n))!
  const { id: bodyId } = planet(index)
  const systemId = system.star.id
  const { mu, radius } = planet(index)
  const at = (samples: number, { altitude, way, fuel, gap, wallet }: Place, at = index) => {
    const body = planet(at)
    const r = body.radius + altitude
    const position = { x: r, y: 0, z: 0 }
    const velocity =
      way === 'orbit'
        ? { x: 0, y: Math.sqrt(body.mu / r), z: 0 }
        : cross(times(body.pole, body.spinRate), position)
    if (typeof way === 'number') velocity.x += way
    const ship = createShip(body.id, { position, velocity })
    ship.attitude = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }
    ship.fuel = fuel
    ship.landed = way === 'landed'
    const pilot = createPilot()
    pilot.refresh(ship, upgrades.engine)
    pilot.dispose()
    const flight = {
      ...reading(system, ship, arrivalTime, bodyId),
      reliefBound: flightReliefBound(body),
      ...(gap !== undefined && { clearance: gap }),
    }
    const sample = { type: 'sample', bodyId, time: arrivalTime - 10 } as const
    const active: Mission = {
      kind: 'field',
      bodyId,
      systemId,
      started: arrivalTime - 100,
      fromId: bodyId,
      reference: null,
      proofs: [0, 1].slice(0, samples).map((n) => ({ ...sample, index: n })),
    }
    const spot = { bodyId, time: sample.time, latitude: 0, altitude: 0, kind: 'vein' } as const
    const scene: MissionScene = {
      flight,
      journal: {
        ...base,
        visited: [bodyId],
        discoveries: [{ bodyId, name: 'Site', first: true, time: 0 }],
        upgrades,
        ...wallet,
      },
      shipLog: emptyShipLog(),
      samples: [0, 0.01].slice(0, samples).map((longitude) => ({ ...spot, longitude })),
      merit: 0,
      ledger: { ...emptyMissions(), active },
    }
    const board = (s: MissionScene) => buildMissionBoard(s, [], '', false)
    return {
      hint: missionHint(scene),
      held: board(scene).active!.description,
      offer: board({ ...scene, ledger: emptyMissions() }).offers.find((o) => o.kind === 'field')
        ?.description,
    }
  }
  return Object.assign(at, { g: mu / radius ** 2 })
}

it.each([
  [10, 1],
  [263, 1],
])('keeps the rest of the jump route on screen after service, seed %i', async (seed, index) => {
  const at = await field(seed, index, 'sandbox')
  const offer = at(0, { altitude: 25, way: 0, fuel: 18_000, gap: 25 }).offer
  expect(offer).toContain('jump away and back')
  // Above the terrain with a new tank, still falling back.
  const aloft = at(2, { altitude: 18_000, way: 40, fuel: 18_000 })
  expect(aloft.held).not.toMatch(giveUp)
  expect(aloft.held).toMatch(/[Jj]ump away and back.*arrives at World 1.*Refuel there and fly back/)
  expect(aloft.hint).toContain('Jump away and back')
  // The jump back arrives at World 1. Some dates there have no transfer.
  const back = at(2, { altitude: 300_000, way: 'orbit', fuel: 18_000 }, 0)
  expect(back.held).toMatch(/Autopilot → Fly to….*Check the estimate.*wait for a better window/)
  expect(back.held + back.hint).not.toMatch(giveUp)
})

it('charges a low approach only for the descent that remains', async () => {
  const at = await field(291, 3, 'sandbox')
  for (const hover of [0, 15, 45, 60, 90]) {
    // A steady 0.5 m/s descent after a hover, burning just the ship's weight.
    for (const gap of [25, 21, 15, 10, 5, 2, 0.5]) {
      const mass = 24_000 * Math.exp((-at.g * (hover + (25 - gap) / 0.5)) / 4854)
      const now = at(0, { altitude: gap, way: -0.5, fuel: mass - 6000, gap })
      expect(now.held, `${hover} s, ${gap} m`).not.toMatch(giveUp)
      expect(now.offer, `${hover} s, ${gap} m`).toBeDefined()
    }
  }
})

it('names an engine the pilot can buy on the pads', async () => {
  const at = await field(291, 3, 'unknown', stock)
  const place = { altitude: 0, way: 'landed', fuel: 16_756 } as const
  const rich = at(2, { ...place, wallet: { data: 18, resources: 6 } })
  expect(rich.hint).toBe('Flights → Upgrades → Main engine 1')
  expect(rich.held).not.toMatch(giveUp)
  expect(at(2, { ...place, wallet: { data: 0, resources: 0 } }).hint).not.toContain('Upgrades')
})

it.each([
  [2, -600],
  [43, -1932],
  [126, 0],
  [149, 0],
])(
  'gives the service climb on the pads that the offer described, seed %i',
  async (seed, altitude) => {
    const at = await field(seed, 1, 'sandbox')
    expect(at(0, { altitude: 25, way: 0, fuel: 18_000, gap: 25 }).offer).toContain('refuel')
    const { hint } = at(2, { altitude, way: 'landed', fuel: 16_616 })
    expect(hint).toBe('Launch → Level → Full throttle · Service')
  },
)

it('shows doubtful Sandbox orders with a caution and never writes off a finished one', async () => {
  const orbit = { altitude: 60_000, way: 'orbit', fuel: 18_000 } as const
  // An independent recheck flew both of these to a filed report.
  const sandbox = await field(28, 5, 'sandbox')
  expect(sandbox(0, orbit).offer).toMatch(/Even a careful pilot may run out/)
  expect(sandbox(0, orbit).held).not.toMatch(giveUp)
  const exploring = await field(37, 1, 'unknown')
  expect(exploring(0, orbit).held).not.toMatch(giveUp)
  const pads = exploring(2, { altitude: 0, way: 'landed', fuel: 5978 })
  expect(pads.hint).toBe('Tight fuel · Launch → Level → Fly by hand')
  // With next to nothing in the tank there is no doubt left.
  expect(exploring(2, { altitude: 0, way: 'landed', fuel: 300 }).hint).toMatch(giveUp)
  // High ground leaves less of the climb to do.
  const high = { altitude: 12_000, way: 'landed', fuel: 320 } as const
  expect(sandbox(2, high).hint).toBe('Launch → Level → Full throttle · Service')
  expect(sandbox(2, { ...high, altitude: 0 }).hint).toMatch(giveUp)
  // The jump back from seed 42 World 2 ends more than a tank away from it, so
  // the only advice is to refuel above the terrain and finish by hand.
  const near = await field(42, 1, 'sandbox')
  for (const place of [orbit, { altitude: 0, way: 'landed', fuel: 17_000 } as const]) {
    expect(near(0, place).offer).toMatch(/Sandbox refuelling near the top.*burn sideways/)
    expect(near(0, place).offer).not.toContain('jump')
  }
  // No tank holds the sideways burn at seed 11 World 2, which has the same trouble.
  const far = await field(11, 1, 'sandbox')
  expect(far(0, orbit).offer).toBeUndefined()
})
