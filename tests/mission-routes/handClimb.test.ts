import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Mission, MissionScene } from '../../src/core/contracts'
import { emptyMissions } from '../../src/core/missions'
import { emptyShipLog } from '../../src/core/ports'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { createProgression } from '../../src/game'
import { missionHint } from '../../src/game/missionBrief'
import { inOrbit } from '../../src/game/missionOrbit'
import { createOrbitStepper } from '../../src/physics'
import { cross, inner, norm, times, unit } from '../../src/physics/vectors'
import { createLandingMap } from '../../src/planet/landingMap'
import { flightReliefBound } from '../../src/planet/flightGround'
import { createPilot } from '../../src/ship'
import { rotate } from '../../src/ship/attitude'
import { zeroControls } from '../../src/ship/controls'
import { reading } from '../fixtures/telemetry'
import { openVoyage } from '../fixtures/voyage'

const dt = 1 / 60

beforeEach(() =>
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin'))),
)
afterEach(() => vi.unstubAllGlobals())

interface Start {
  mode: 'unknown' | 'sandbox'
  /** Metres above the ground, or above the mean surface when `high`. */
  height: number
  high?: boolean
  up: number
  fuel: number
}

/** A pilot with both samples aboard who does what the mission line says and
 * nothing else. They read the panel once a second, act on the reading before
 * last and move the nose three degrees at a time. */
async function climb(seed: number, index: number, { mode, height, high, up, fuel }: Start) {
  const voyage = await openVoyage('unknown', seed, new AbortController().signal)
  const system = voyage.system(voyage.home)
  voyage.dispose()
  const body = system.bodies.find(({ id }) => id.endsWith('/start/p' + index))!
  const bodyId = body.id
  const surface = flightSurface(seed)
  const reliefBound = flightReliefBound(body)
  const map = createLandingMap(surface)
  await map.prepare(body)
  const ship = circularStart(body, arrivalTime, 20_000, 0, 0, 90)
  const zenith = unit(ship.position)
  const ground = 20_000 - map.read(body, ship, arrivalTime).gap
  ship.position = times(zenith, body.radius + height + (high ? 0 : ground))
  const spin = times(cross(body.pole, ship.position), body.spinRate)
  ship.velocity = {
    x: spin.x + up * zenith.x,
    y: spin.y + up * zenith.y,
    z: spin.z + up * zenith.z,
  }
  const half = Math.hypot(zenith.x, zenith.y, 1 - zenith.z)
  ship.attitude = { x: zenith.y / half, y: -zenith.x / half, z: 0, w: (1 - zenith.z) / half }
  ship.fuel = fuel
  ship.hold = 'target'
  const engine = 3
  const pilot = createPilot()
  pilot.refresh(ship, engine)
  const game = createProgression(mode, seed)
  const upgrades = { engine, scanner: 3, shield: 3, jump: 3 }
  const journal = { ...game.journal, visited: [bodyId], upgrades }
  game.dispose()
  const sample = { type: 'sample', bodyId, time: arrivalTime - 10 } as const
  const active: Mission = {
    kind: 'field',
    bodyId,
    systemId: system.star.id,
    started: arrivalTime - 100,
    fromId: bodyId,
    reference: null,
    proofs: [0, 1].map((n) => ({ ...sample, index: n })),
  }
  const stepper = createOrbitStepper(system, surface)
  const controls = zeroControls()
  const trial = { seconds: 0, frameId: '', rails: false, reason: 'normal' as const }
  const nose = { x: 0, y: 0, z: 0 }
  const hints: string[] = []
  const seen: { up: number; hint: string }[] = []
  let time = arrivalTime
  let aim = zenith
  let refuels = 0
  let service = 0
  const pitch = () => {
    nose.x = nose.y = 0
    nose.z = -1
    rotate(ship.attitude, nose, nose)
    return (Math.asin(inner(nose, unit(ship.position))) * 180) / Math.PI
  }
  const point = (degrees: number, way: string) => {
    const vertical = unit(ship.position)
    const east = times(unit(cross(body.pole, vertical)), way === 'west' ? -1 : 1)
    const c = Math.cos((degrees * Math.PI) / 180)
    const s = Math.sin((degrees * Math.PI) / 180)
    aim = {
      x: c * east.x + s * vertical.x,
      y: c * east.y + s * vertical.y,
      z: c * east.z + s * vertical.z,
    }
  }
  for (let second = 0; second < 1500; second++) {
    const rate = inner(ship.position, ship.velocity) / norm(ship.position)
    const altitude = norm(ship.position) - body.radius
    const base = reading(system, ship, time, bodyId)
    const flight = {
      ...base,
      reliefBound,
      clearance: map.read(body, ship, time).gap,
      controls: { ...base.controls, throttle: controls.throttle },
    }
    const done = { refuels, seconds: second, hints, fuel: ship.fuel }
    if (inOrbit(flight)) return { ...done, end: 'orbit' }
    const scene: MissionScene = {
      flight,
      journal,
      shipLog: emptyShipLog(),
      samples: [],
      merit: 0,
      ledger: { ...emptyMissions(), active },
      landingOpen: true,
    }
    seen.push({ up: rate, hint: missionHint(scene) })
    const { hint, up: read } = seen.at(-2) ?? seen[0]!
    if (hints.at(-1) !== hint) hints.push(hint)
    const now = pitch()
    const [, way] = /(east|west)/.exec(hint) ?? []
    const tilt = /Tilt (\d+)°/.exec(hint)
    if (service) {
      // Four seconds adrift in the menus, then a full tank.
      if (!--service && altitude > reliefBound) {
        ship.fuel = 18_000
        refuels++
      }
    } else if (/Refuel/.test(hint)) {
      controls.throttle = 0
      service = 4
    } else if (/Cut|Coast/.test(hint)) {
      controls.throttle = 0
      if (tilt) point(90 - Number(tilt[1]), way!)
    } else {
      controls.throttle = 1
      if (/^Level/.test(hint)) aim = unit(ship.position)
      else if (tilt) point(90 - Number(tilt[1]), way!)
      else if (/Up 0 to \+20/.test(hint)) {
        // The first turn takes the tilt that the rule names.
        if (now > 60) point(rule(body.mu / body.radius ** 2), way!)
        else point(now + (read < 3 ? 3 : read > 17 ? -3 : 0), way!)
      } else throw new Error('No rule for ' + hint)
    }
    for (let tick = 0; tick < 60; tick++) {
      const burn = pilot.plan(ship, controls, aim, engine, null)
      stepper.advance(ship, bodyId, burn, time, dt, false, trial)
      pilot.commit(ship, trial.seconds)
      time += trial.seconds
      if ((trial.reason as string) === 'surface') return { ...done, end: 'ground' }
    }
    if (!ship.fuel) return { ...done, end: 'empty' }
  }
  return { refuels, seconds: 1500, hints, fuel: ship.fuel, end: 'lost' }
}

/** Nose above the horizon in the first turn, from the tilt in the Missions text. */
function rule(gravity: number) {
  return 90 - 5 * Math.round((Math.acos(gravity / 10) * 36) / Math.PI)
}

// Each case flies two whole climbs. That takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

it.each([
  [42, 1],
  [41, 1],
  [52, 6],
  [98, 1],
])(
  'gets a pilot who only follows the guide to orbit after service, seed %i',
  async (seed, index) => {
    for (const [height, up] of [
      [16_500, 60],
      [18_000, 0],
    ] as const) {
      const flown = await climb(seed, index, {
        mode: 'sandbox',
        height,
        high: true,
        up,
        fuel: 18_000,
      })
      expect(flown.end, JSON.stringify(flown)).toBe('orbit')
      expect(flown.refuels).toBeLessThan(3)
      expect(flown.hints.join()).not.toMatch(/low point|To orbit|Abandon/)
    }
  },
)

it('gets a careful Exploration pilot from the pads to orbit on what is left', async () => {
  const flown = await climb(37, 1, { mode: 'unknown', height: 6, up: 3, fuel: 5950 })
  expect(flown.end, JSON.stringify(flown)).toBe('orbit')
  expect(flown.hints.join(' | ')).toMatch(/Level.*Tilt \d+° east.*Cut thrust.*Nose east/)
})
