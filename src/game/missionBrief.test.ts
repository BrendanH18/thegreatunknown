import { expect, it } from 'vitest'
import type {
  Ephemeris,
  ExcursionDisplay,
  FieldSample,
  Flight,
  Mission,
  MissionKind,
  MissionProof,
  MissionReport,
  MissionScene,
  OrbitReading,
  ReturnTarget,
  Ship,
} from '../core/contracts'
import { visit } from '../autopilot/surfaceThrust'
import { missionKinds, missionPlans, nextPort, reportLimit } from '../core/missions'
import {
  emptyShipLog,
  highOrbitAltitude,
  highOrbitFeeKg,
  pilotRange,
  portIds,
  portNames,
  portPose,
} from '../core/ports'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { makePort } from '../physics/ports'
import { add, cross, norm, times, unit } from '../physics/vectors'
import { flightReliefBound } from '../planet/flightGround'
import { createPilot, createShip } from '../ship'
import { solarSystem } from '../universe'
import { createProgression } from './index'
import { rememberEvents } from './journalCapacity'
import { buildMissionBoard, missionHint } from './missionBrief'
import { missionOffers } from './missionOffers'
import { createMissionTracker } from './missionTracker'
import { journalLimit } from './validation'

const system = solarSystem()
function orbit(bodyId = 'moon', altitude = 100_000, angle = 0): Flight {
  const tree = createEphemeris(system)
  const { body } = tree.sources.find((s) => s.body.id === bodyId)!
  const r = body.radius + altitude
  const speed = Math.sqrt(body.mu / r)
  const c = Math.cos((angle * Math.PI) / 180)
  const s = Math.sin((angle * Math.PI) / 180)
  const ship = createShip(bodyId, {
    position: { x: r * c, y: r * s, z: 0 },
    velocity: { x: -speed * s, y: speed * c, z: 0 },
  })
  return readFlight(tree, ship)
}

function readFlight(tree: Ephemeris, ship: Ship) {
  return telemetry(
    tree,
    {
      controls: zeroControls(),
      target: ship.frameId,
      warp: 1,
      paused: false,
      rails: false,
      nodes: [],
      trajectory: null,
    },
    ship,
  ).read(ship, 500)
}

const moon = { bodyId: 'moon', name: 'North Ridge', systemId: 'sun', system: 'Sol' }
const earth = { bodyId: 'earth', name: 'Blue', systemId: 'sun', system: 'Sol' }
const remote = { bodyId: 'hyg/8/1', name: 'Harbour', systemId: 'hyg/8', system: 'Far Sun' }
const places = [moon, earth, remote]
const camp: FieldSample = {
  bodyId: 'moon',
  time: -20,
  latitude: 0,
  longitude: 179.9,
  altitude: 12.2,
  kind: 'vein',
}
const second = { ...camp, time: 25, longitude: -179.85, altitude: -4.2, kind: 'ridge' } as const
const reading: OrbitReading = {
  type: 'reading',
  bodyId: 'moon',
  time: 10,
  x: 1,
  y: 0,
  z: 0,
  height: 125_400,
  speed: 1634.5,
  elevation: -16,
}
const dock = { type: 'dock', bodyId: 'moon', call: 3, time: 40 } as const
const station = {
  id: 'moon',
  pose: portPose(),
  range: 160,
  selected: true,
  docked: false,
  ready: false,
} as const
const sample = { type: 'sample', index: 1, bodyId: 'moon', time: 25 } as const
const back = { type: 'orbit', bodyId: 'moon', time: 90 } as const
function mission(kind: MissionKind, ...proofs: MissionProof[]): Mission {
  return {
    kind,
    bodyId: 'moon',
    systemId: 'sun',
    started: 0,
    fromId: kind === 'return' ? 'earth' : 'moon',
    reference: kind === 'transect' ? 0 : null,
    proofs,
  }
}

function scene(active: Mission | null = null, flight = orbit()): MissionScene {
  const game = createProgression('sandbox', 1)
  const journal = {
    ...game.journal,
    visited: places.map((p) => p.bodyId),
    discoveries: places.map(({ bodyId, name }) => ({ bodyId, name, first: true, time: -110 })),
  }
  game.dispose()
  return {
    flight,
    journal,
    shipLog: emptyShipLog(),
    samples: [camp, second],
    merit: 5,
    ledger: { active, reports: [] },
  }
}

function board(s: MissionScene, targets: readonly ReturnTarget[] = places) {
  return buildMissionBoard(s, targets, '', false)
}

// Hull up on the equator at longitude zero.
const upright = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }

function landed(fuel: number, altitude = 8, bodyId = 'moon', engine = 0): Flight {
  const tree = createEphemeris(system)
  const { body } = tree.sources.find((s) => s.body.id === bodyId)!
  const position = { x: body.radius + altitude, y: 0, z: 0 }
  const ship = createShip(bodyId, {
    position,
    velocity: cross(times(body.pole, body.spinRate), position),
  })
  ship.attitude = { ...upright }
  ship.landed = true
  ship.fuel = fuel
  const pilot = createPilot()
  pilot.refresh(ship, engine)
  pilot.dispose()
  return { ...readFlight(tree, ship), reliefBound: flightReliefBound(body) }
}

it.each([
  ['sol', 13, 'Low fuel'],
  ['sandbox', 0, 'Out of fuel'],
] as const)(
  'finishes the %s Moon survey on the pads with %i kg and no launch',
  (mode, fuel, warning) => {
    const tracker = createMissionTracker()
    const game = createProgression(mode, 1, undefined, tracker)
    const { journal } = game
    const shipLog = emptyShipLog()
    let flight = orbit()
    const live = () => ({
      flight,
      journal,
      shipLog,
      samples: [],
      merit: tracker.merit,
      ledger: tracker.ledger,
    })
    game.advance(flight, 0)
    tracker.accept(mission('survey'), { ...flight, paused: true }, journal, shipLog, [])
    expect(tracker.ledger.active?.proofs).toEqual([])
    flight = landed(fuel, 8, 'moon', journal.upgrades.engine)
    game.advance(flight, 0)
    expect(flight.ship.dryMass).toBe(6000)
    expect(Math.floor(flight.ship.deltaV)).toBe(fuel ? 9 : 0)
    expect(missionHint({ ...live(), landingOpen: true })).toBe(warning + ' · Close panel → Scan')
    expect(missionHint({ ...live(), landingOpen: true, flight: { ...flight, target: null } })).toBe(
      warning + ' · Close panel → Target',
    )
    expect(missionHint({ ...live(), flight: { ...flight, target: null } })).toContain('Target')
    expect(missionHint(live())).toBe(warning + ' · Scan from here')
    expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
    flight = { ...flight, time: flight.time + 4 }
    game.advance(flight, 4)
    tracker.observe(flight, journal, shipLog, [])
    expect(missionHint(live())).toBe(warning + ' · Collect from here')
    expect(missionHint({ ...live(), landingOpen: true })).toBe(warning + ' · Close panel → Collect')
    expect(game.act({ type: 'collect' }, flight).accepted).toBe(true)
    tracker.observe(flight, journal, shipLog, [])
    expect(missionHint(live())).toContain('File report')
    expect(flight.ship).toMatchObject({ landed: true, fuel })
    tracker.dispose()
    game.dispose()
  },
)

it('offers only reachable surface actions and keeps sampling ahead of departure', () => {
  const dry = landed(0)
  const game = createProgression('sol', 1)
  const valley = landed(13, -100)
  game.advance(valley, 0)
  expect(game.act({ type: 'scan' }, valley).accepted).toBe(false)
  expect(missionHint({ ...scene(mission('survey'), valley), journal: game.journal })).toBe(
    'Low fuel · Check saved flights',
  )
  game.dispose()
  expect(missionHint(scene(mission('voyage'), dry))).toBe('Out of fuel · Check saved flights')
  expect(missionHint(scene(mission('baseline'), dry))).toBe('Out of fuel · Check saved flights')
  expect(missionHint(scene(mission('field'), dry))).toContain('Step outside')
  expect(missionHint(scene(mission('delivery', sample), dry))).toContain('Out of fuel')
  expect(missionHint(scene(mission('return'), landed(13, 8, 'earth')))).toContain('Low fuel')
  expect(missionHint(scene(mission('return'), landed(16000, 8, 'earth')))).toContain(
    'Launch → Level',
  )
})

function exploration(active: Mission, flight: Flight, jump = 0): MissionScene {
  const crew = scene(active, flight)
  return {
    ...crew,
    merit: 0,
    journal: {
      ...crew.journal,
      mode: 'sol',
      upgrades: { engine: 0, scanner: 0, shield: 0, jump },
    },
  }
}

function currentStep(crew: MissionScene) {
  const active = board(crew).active!
  const step = active.steps[active.completed]!
  expect(step.detail).toBe(missionHint(crew))
  expect(step.detail!.length).toBeLessThanOrEqual(48)
  return step
}

it.each([
  // Not even a perfect burn lifts these two into orbit.
  ['mars', 1500, 'No way back to orbit from here'],
  ['mars', 5000, 'No way back to orbit from here'],
  ['mars', 10000, 'Tight fuel · Launch → Level → Fly by hand'],
  ['io', 3000, 'Tight fuel · Launch → Level → Fly by hand'],
  ['io', 3300, 'Tight fuel · Launch → Level → Fly by hand'],
] as const)(
  'keeps a stock %s crew on the pads with %i kg when To orbit refuses',
  (bodyId, fuel, leave) => {
    const flight = landed(fuel, 8, bodyId)
    const job = { ...mission('survey'), bodyId, fromId: bodyId }
    const scan = exploration(job, flight)
    expect(currentStep(scan).detail).toBe('Low fuel · Scan from here')
    const proof = { type: 'discover', bodyId, time: 10 } as const
    const dust = exploration({ ...job, proofs: [proof] }, flight)
    expect(currentStep(dust)).toMatchObject({
      detail: 'Low fuel · Collect from here',
      hint: expect.stringMatching(/Collect.*ground/),
    })
    const field = { ...mission('transect', { ...sample, bodyId }), bodyId, fromId: bodyId }
    expect(currentStep(exploration(field, flight)).detail).toBe(leave)
    if (bodyId === 'mars') {
      const dock = exploration({ ...job, kind: 'shakedown' }, flight)
      expect(currentStep(dock).detail).toBe('Low fuel · Check saved flights')
      expect(currentStep(dock).hint).not.toContain('Launch')
    }
  },
)

it('prefers an available surface survey even with fuel for the assisted Mars climb', () => {
  const job = { ...mission('survey'), bodyId: 'mars', fromId: 'mars' }
  const flight = landed(18000, 821, 'mars')
  const crew = exploration(job, flight)
  expect(currentStep(crew).detail).toBe('Scan from here')
  const other = { ...crew, flight: { ...flight, target: null }, landingOpen: true }
  expect(currentStep(other).detail).toBe('Close panel → Target')
  expect(board(other).active?.route).toBeUndefined()
  expect(currentStep(exploration({ ...job, kind: 'shakedown' }, flight)).detail).toBe(
    'Launch · Auto → To orbit',
  )
})

it.each([-186, -222, -289])('prices a short Rate climb for the Moon survey at %i m', (height) => {
  const flight = landed(1000, height)
  const proof = { type: 'discover', bodyId: 'moon', time: 10 } as const
  for (const job of [mission('survey'), mission('survey', proof)]) {
    const step = currentStep(exploration(job, flight))
    expect(step.detail).toContain(`Rate to ${10 - height} m Pad gap`)
    expect(step.hint).toMatch(/Vertical.*10 m\/s.*Zero rates.*Collect.*Approach.*Settle/)
    if (job.proofs.length) expect(step.hint).not.toContain('Scan')
  }
})

it.each([600, 1000, 2600])('routes Two bearings through Sandbox Service with %i kg', (fuel) => {
  const crew = scene(mission('baseline'), landed(fuel, 490, 'moon', 3))
  const step = currentStep(crew)
  expect(step.detail).toMatch(/Launch.*Level.*Service/)
  expect(step.hint).toMatch(/Up 300 m\/s.*Pad gap 15 km.*1×.*Service → Refuel/)
  expect(step.hint).not.toContain('To orbit')
})

it('offers a hover for a final reading only when the bearings are already far enough apart', () => {
  const flight = landed(1000, -222)
  const nearby = mission('baseline', reading)
  const distant = mission('baseline', { ...reading, x: 0, y: 1 })
  expect(currentStep(exploration(nearby, flight)).detail).toContain('Check saved flights')
  for (const job of [mission('return'), distant]) {
    const step = currentStep(exploration(job, flight))
    expect(step.hint).toContain('Scan at 1×')
    expect(step.hint).not.toContain('Collect')
  }
})

function lifting(
  fuel: number,
  altitude: number,
  up: number,
  throttle: number,
  bodyId = 'moon',
  engine = 3,
): Flight {
  const f = landed(fuel, altitude, bodyId, engine)
  const velocity = { ...f.ship.velocity, x: f.ship.velocity.x + up }
  const ship = { ...f.ship, velocity, landed: false }
  return {
    ...readFlight(createEphemeris(system), ship),
    reliefBound: f.reliefBound!,
    controls: { ...f.controls, throttle },
  }
}

it('guides the next control while the landing panel still covers Scan and Service', () => {
  const guide = (flight: Flight, job = mission('baseline'), landingOpen = true) =>
    currentStep({ ...scene(job, flight), landingOpen }).detail
  expect(guide(lifting(980, -205, 3, 0.05), mission('survey'))).toContain('Vertical')
  expect(guide(lifting(910, 10, 10, 0.05), mission('survey'))).toContain('Zero rates')
  expect(guide(lifting(890, 42, 0, 0.05), mission('survey'))).toBe('Close panel → Scan')
  expect(guide(lifting(580, 496, 3, 0.05))).toContain('Full throttle to Up 300 m/s')
  expect(guide(lifting(5000, 496, 3, 0.05), mission('shakedown'))).toBe('Auto → To orbit')
  expect(guide(lifting(180, 1750, 301, 1))).toContain('Cut thrust')
  expect(guide(lifting(180, 4000, 285, 0))).toContain('Coast clear')
  expect(guide(lifting(180, 15500, 210, 0))).toContain('Close panel → Service')
  expect(guide(lifting(180, 15500, 210, 0), mission('baseline'), false)).toContain(
    'Service → Refuel',
  )
  expect(guide(lifting(18000, 15500, 210, 0))).toContain('Scan at 1×')
  expect(guide(lifting(13, 10, 3, 0.05))).not.toContain('Full throttle')
})

it('keeps the Second camp coast to Service when the pilot closes the panel early', () => {
  const job = mission('transect', sample)
  const start = scene(job, landed(600, 490, 'moon', 3))
  // Low enough for To orbit to take over once the tank is full.
  expect(currentStep(start).hint).toContain('Up 230 m/s')
  const coast = scene(job, lifting(181, 4000, 285, 0))
  for (const landingOpen of [true, false])
    expect(currentStep({ ...coast, landingOpen })).toMatchObject({
      detail: 'Coast clear · Service → Refuel',
      hint: expect.stringContaining('Flights → New & saved flights → Service → Refuel'),
    })
  expect(currentStep(scene(job, lifting(181, 15500, 210, 0))).detail).toContain('Service → Refuel')
  expect(currentStep(scene(job, lifting(181, 4000, 20, 0))).detail).not.toContain('Coast clear')
  expect(currentStep(scene(job, lifting(181, 4000, -285, 0))).detail).not.toContain('Service')
})

it.each([
  ['mars', 5000, 821, 'shakedown'],
  ['mars', 9000, 821, 'shakedown'],
  ['moon', 3000, 490, 'shakedown'],
  ['io', 3000, 152, 'baseline'],
] as const)(
  'spends First light earnings on %s with %i kg before leaving the pads',
  (bodyId, fuel, altitude, kind) => {
    const tracker = createMissionTracker()
    const game = createProgression('sol', 1, undefined, tracker)
    const { journal } = game
    const shipLog = emptyShipLog()
    let flight = landed(fuel, altitude, bodyId)
    const order = { bodyId, systemId: 'sun' }
    game.advance(flight, 0)
    tracker.accept({ ...order, kind: 'survey' }, flight, journal, shipLog, [])
    expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
    flight = { ...flight, time: flight.time + 4 }
    game.advance(flight, 4)
    tracker.observe(flight, journal, shipLog, [])
    expect(game.act({ type: 'collect' }, flight).accepted).toBe(true)
    tracker.observe(flight, journal, shipLog, [])
    expect(tracker.file(flight.time)).toContain('Report filed')
    expect(tracker.accept({ ...order, kind }, flight, journal, shipLog, [])).toContain('accepted')
    const crew = {
      flight,
      journal,
      shipLog,
      samples: [],
      merit: tracker.merit,
      ledger: tracker.ledger,
    }
    expect(currentStep(crew)).toMatchObject({
      detail: 'Flights → Upgrades → Jump drive 1',
      hint: expect.stringMatching(/Review jump drive → Buy upgrade.*1000 kg.*both jumps/),
    })
    expect(currentStep({ ...crew, landingOpen: true }).detail).toBe(
      'Flights → Upgrades → Jump drive 1',
    )
    expect(game.act({ type: 'upgrade', item: 'jump' }, flight).accepted).toBe(true)
    expect(currentStep(crew).detail).toMatch(/Launch.*Level.*Jump/)
    tracker.dispose()
    game.dispose()
  },
)

it('prices all upgrades, both fares and the event log before offering Ground truth a way back', () => {
  const bodyId = 'mars'
  const point = { ...sample, bodyId }
  const job = { ...mission('field', { ...point, index: 0 }, point), bodyId, fromId: bodyId }
  const crew = exploration(job, landed(3000, 821, bodyId))
  const funded = { ...crew.journal, data: 2, resources: 1 }
  const launch = { ...crew, flight: landed(5000, 821, bodyId), journal: funded }
  expect(currentStep(launch).detail).toBe('Flights → Upgrades → Jump drive 1')
  const full = { ...funded, visited: new Array<string>(journalLimit).fill(bodyId) }
  expect(missionHint({ ...launch, journal: full })).toContain('Check saved flights')
  function advice(data: number, resources: number, jump = 0, events = 4) {
    const journal = {
      ...crew.journal,
      data,
      resources,
      upgrades: { ...crew.journal.upgrades, jump },
    }
    rememberEvents(journal, journalLimit - events)
    return currentStep({ ...crew, journal })
  }
  expect(advice(4, 2).detail).toContain('Check saved flights')
  expect(advice(6, 2).detail).toContain('Check saved flights')
  expect(advice(6, 3).hint).toMatch(/Jump drive 2.*500 kg/)
  expect(advice(4, 2, 1).detail).toBe('Flights → Upgrades → Jump drive 2')
  expect(advice(4, 2, 1, 2).detail).toContain('Check saved flights')
  expect(advice(4, 2, 1, 1).detail).toContain('Check saved flights')
  expect(advice(4, 2, 2, 1).detail).toContain('Check saved flights')
  expect(advice(4, 2, 2).detail).toMatch(/Launch.*Jump/)
  const tight = { ...crew, flight: landed(2650, 821, bodyId) }
  const journal = {
    ...crew.journal,
    data: 6,
    resources: 3,
    upgrades: { ...crew.journal.upgrades, jump: 2 },
  }
  expect(currentStep({ ...tight, journal }).hint).toMatch(/Jump drive 3.*334 kg/)
  expect(currentStep({ ...tight, journal: { ...journal, data: 5 } }).detail).toContain(
    'Check saved flights',
  )
  const relay = { ...tight.shipLog.outfit, payload: 'relay' } as const
  expect(
    currentStep({ ...tight, journal, shipLog: { ...tight.shipLog, outfit: relay }, merit: 5 })
      .detail,
  ).toMatch(/Launch.*Jump/)
})

it('reserves only the inbound fare and event for a return to another system', () => {
  const job = { ...mission('return'), bodyId: remote.bodyId, systemId: remote.systemId }
  const crew = exploration(job, landed(2600, 821, 'mars'), 1)
  const journal = { ...crew.journal, data: 4, resources: 2 }
  rememberEvents(journal, journalLimit - 1)
  expect(currentStep({ ...crew, journal }).hint).toMatch(/Jump drive 2.*250 kg.*return jump/)
  rememberEvents(journal, journalLimit)
  expect(currentStep({ ...crew, journal }).detail).toContain('Check saved flights')
})

it.each(['engine', 'shield'] as const)(
  'only offers a valid %s trade-in for Jump drive 1',
  (item) => {
    const bodyId = 'mars'
    const job = { ...mission('shakedown'), bodyId, fromId: bodyId }
    const game = createProgression('sol', 1)
    const flight = landed(5000, 821, bodyId)
    game.advance(flight, 0)
    expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
    game.advance(flight, 4)
    expect(game.act({ type: 'collect' }, flight).accepted).toBe(true)
    expect(game.act({ type: 'upgrade', item }, flight).accepted).toBe(true)
    const { journal } = game
    const crew = {
      ...exploration(job, landed(5000, 821, bodyId, journal.upgrades.engine)),
      journal,
    }
    expect(currentStep(crew).hint).toMatch(/Jump drive 1.*Review trade-in → Confirm trade-in/)
    // Main engine 1 covers the climb, a delayed Cut and both fares.
    // A trade removes that engine before the first burn.
    const low = { ...crew, flight: landed(3450, 821, bodyId, journal.upgrades.engine) }
    expect(currentStep(low).detail).toContain('Check saved flights')
    if (item === 'engine')
      expect(
        currentStep({ ...low, journal: { ...journal, data: 2, resources: 1 } }).hint,
      ).toContain('Buy upgrade')
    expect(game.act({ type: 'upgrade', item: 'jump', tradeIn: item }, flight).accepted).toBe(true)
    expect(currentStep({ ...crew, flight }).detail).toMatch(/Launch.*Jump/)
    game.dispose()
  },
)

it.each(['enceladus', 'mimas', 'miranda', 'deimos'])(
  'guides a first bearing where To orbit has no room on %s',
  (bodyId) => {
    const job = { ...mission('baseline'), bodyId, fromId: bodyId }
    const step = currentStep(exploration(job, landed(18000, 8, bodyId)))
    expect(step.detail).toMatch(/Launch.*Scan at 1×/)
    expect(currentStep(exploration(job, landed(18000, 8, bodyId), 1))).toEqual(step)
    expect(step.hint).toContain('first bearing')
    if (bodyId === 'deimos') expect(step.hint).toMatch(/Rate.*3 m\/s.*Pad gap.* m choose Cut/)
    else {
      expect(step.hint).toContain(bodyId === 'mimas' ? 'Up 30 m/s' : 'Up 100 m/s')
      expect(step.hint).toMatch(/Level.*Cut at Up.*Pad gap.*km/)
    }
    const repeat = { ...job, proofs: [{ ...reading, bodyId }] }
    for (const drive of [0, 1]) {
      const afterLanding = currentStep(exploration(repeat, landed(17500, 8, bodyId), drive))
      expect(afterLanding.detail).toMatch(/Launch.*Orbit/)
      expect(afterLanding.hint).toContain('First bearing recorded')
      expect(afterLanding.hint).not.toMatch(/Jump|Buy|Scan/)
    }
    expect(currentStep(exploration(job, landed(0, 8, bodyId))).detail).toContain(
      'Check saved flights',
    )
  },
)

it('keeps a high-latitude Mimas departure local even with a drive fitted', () => {
  const bodyId = 'mimas'
  const job = { ...mission('baseline'), bodyId, fromId: bodyId }
  const flight = landed(18000, 8, bodyId)
  const { pole, radius } = flight.primary.body
  const site = { ...flight, ship: { ...flight.ship, position: times(pole, radius + 8) } }
  const first = currentStep(exploration(job, site, 1))
  expect(first.detail).toContain('First bearing only')
  expect(first.hint).toMatch(/Cut at .*Scan at 1×.*Approach/)
  const repeat = { ...job, proofs: [{ ...reading, bodyId, ...pole }] }
  const step = currentStep(exploration(repeat, site, 1))
  expect(step.detail).toContain('No survey course')
  expect(step.hint).not.toMatch(/Jump|Buy|Coast/)
  expect(currentStep(exploration(job, landed(1, 8, bodyId), 1)).detail).toContain(
    'Check saved flights',
  )
})

it.each([
  ['mimas', 450],
  ['miranda', 600],
] as const)(
  'reserves braking fuel for a late Cut on %s and recognises an escape',
  (bodyId, fuel) => {
    const job = { ...mission('baseline'), bodyId, fromId: bodyId }
    expect(currentStep(exploration(job, landed(fuel, 8, bodyId))).detail).toContain(
      'First bearing only',
    )
    const repeat = { ...job, proofs: [{ ...reading, bodyId }] }
    const step = currentStep(exploration(repeat, lifting(45, 6500, 250, 0, bodyId)))
    expect(step.detail).toContain('Leaving this moon')
    expect(step.hint).not.toContain('descent')
  },
)

it('keeps assisted ascent available while rising for a second Moon bearing', () => {
  const job = mission('baseline', reading)
  expect(
    currentStep({ ...exploration(job, lifting(17500, 15, 3, 0.1)), landingOpen: true }).detail,
  ).toContain('Auto → To orbit')
})

it('keeps Galaxy on a vertical Triton coast without taking over a survey orbit', () => {
  const bodyId = 'triton'
  const job = { ...mission('baseline'), bodyId, fromId: bodyId }
  const guide = (flight: Flight, landingOpen = false) =>
    currentStep({ ...exploration(job, flight, 1), landingOpen }).detail
  expect(guide(lifting(3000, 150, 3, 0.05, bodyId, 0), true)).toBe('Auto → To orbit')
  const coast = lifting(1010, 260_000, 400, 0, bodyId, 0)
  expect(guide(coast)).toBe('Galaxy · Check both jump fares')
  const burn = { time: coast.time + 30, prograde: 100, normal: 0, radial: 0 }
  expect(guide({ ...coast, nodes: [burn] })).not.toContain('Galaxy')
  expect(guide(orbit(bodyId, 260_000))).toBe('Scan at 1× for a new reading')
})

it('follows the Enceladus Level climb through Cut, the coast and the actual reading', () => {
  const bodyId = 'enceladus'
  const job = { ...mission('baseline'), bodyId, fromId: bodyId }
  const guide = (flight: Flight, landingOpen = true) =>
    currentStep({ ...exploration(job, flight), landingOpen })
  expect(guide(landed(18000, -40, bodyId)).hint).toMatch(/Up 100 m\/s.*Pad gap 4 km/)
  expect(guide(lifting(17900, 10, 10, 1, bodyId, 0)).detail).toContain(
    'Full throttle to Up 100 m/s',
  )
  expect(guide(lifting(17455, 500, 100, 1, bodyId, 0)).detail).toContain('Cut thrust')
  expect(guide(lifting(17455, 1000, 99, 0, bodyId, 0)).detail).toContain('Coast clear')
  const clear = lifting(17455, 4360, 95, 0, bodyId, 0)
  expect(guide(clear).detail).toBe('Close panel → Scan at 1×')
  expect(guide({ ...clear, target: null }).detail).toBe('Close panel → Target')
  expect(guide(clear, false).detail).toBe('Scan at 1× for a new reading')
  expect(missionHint(exploration(job, clear, 1))).toBe('Scan at 1× for a new reading')
  const tracker = createMissionTracker({ active: job, reports: [] })
  expect(tracker.finishReading(clear)).toMatch(/First bearing recorded.*Orbit/)
  expect(tracker.requestReading(clear)).not.toContain('Coast')
  const repeat = tracker.ledger.active!
  const turn = currentStep(exploration(repeat, clear, 1))
  expect(turn.detail).toContain('Survey course')
  expect(turn.hint).toMatch(/Fill draft.*Add burn.*execute.*Scan at 1×/)
  const descent = lifting(17455, 3000, -85, 0, bodyId, 0)
  expect(currentStep(exploration(repeat, descent)).hint).toMatch(/Approach.*Settle/)
  const planned = { ...clear, nodes: [{ time: 750, normal: 100, prograde: 0, radial: 0 }] }
  expect(missionHint(exploration(repeat, planned))).toContain('Review planned burn')
  tracker.dispose()
})

it.each(['enceladus', 'mimas'])('brakes a partial survey turn relative to %s', (bodyId) => {
  const descent = lifting(17000, 4200, -2, 0, bodyId, 0)
  const { ship, primary } = descent
  const east = unit(cross(primary.body.pole, ship.position))
  function falling(speed: number, up = -2) {
    const velocity = add(add(ship.velocity, east, speed), unit(ship.position), up + 2)
    const flight = readFlight(createEphemeris(system), { ...ship, velocity })
    return { ...flight, reliefBound: descent.reliefBound! }
  }
  const job = { ...mission('baseline', { ...reading, bodyId }), bodyId, fromId: bodyId }
  // Eastbound, the ground moves with us. Westbound it moves against us.
  const fast = falling(-81)
  expect(norm(fast.ship.velocity)).toBeLessThan(80)
  const slow = falling(74.99)
  expect(norm(slow.ship.velocity)).toBeGreaterThan(80)
  const crew = exploration(job, fast)
  const first = currentStep(crew)
  expect(first.detail).toBe('Landing controls → Zero rates')
  expect(('Impact risk · ' + first.detail).length).toBeLessThanOrEqual(48)
  expect(first.hint).toMatch(/Rate → Zero rates.*75 m.s.*Auto → Approach.*first reading/)
  const open = { ...crew, landingOpen: true }
  expect(currentStep(open).detail).toBe('Rate → Zero rates')
  expect(currentStep({ ...open, flight: falling(79) }).detail).toBe('Rate → Zero rates')
  expect(currentStep({ ...open, flight: slow }).detail).toBe('Auto → Approach')
  expect(currentStep({ ...open, flight: { ...fast, clearance: 4501 } }).detail).toContain(
    'Prepare to land',
  )
  // An early Zero rates can hold height just above the approach zone.
  // The slight climb is the controller correcting the descent.
  const high = lifting(16000, 6560, 0.001, 0.005, bodyId, 0)
  const early = { ...open, flight: high, zeroRates: true }
  expect(currentStep(early).detail).toBe('Cut · Coast to 4.5 km')
  expect(currentStep({ ...early, landingOpen: false }).detail).toContain('Landing controls → Cut')
  expect(currentStep({ ...early, flight: { ...high, clearance: 4500 } }).detail).toBe(
    'Auto → Approach',
  )
  expect(currentStep({ ...early, zeroRates: false }).detail).toBe('Cut thrust → Orbit')
  // Rate can also reach a clear orbit while braking an almost complete
  // turn. Closing the panel alone would leave the assist running.
  const safe = orbit(bodyId, 4200, 60)
  expect(currentStep({ ...early, flight: safe }).detail).toBe('Cut · Keep orbit')
  expect(currentStep({ ...open, flight: safe }).detail).toContain('Close panel → Scan')
  expect(currentStep({ ...open, flight: { ...safe, target: null } }).detail).toContain(
    'Close panel → Target',
  )
  const wide = { ...job, proofs: [{ ...reading, bodyId, x: 0, y: 1 }] }
  const braking = {
    ...exploration(wide, falling(87, 0.001)),
    landingOpen: true,
    zeroRates: true,
  }
  const cue = currentStep(braking)
  expect(cue.detail).toBe('Drift goal ≤75 m/s')
  expect(cue.hint).toContain('minutes')
  expect(cue.hint).toContain('Scan at 1×')
  expect(first.hint).not.toContain('Scan at 1×')
  expect(('Mission · ' + cue.detail + ' · Pace 4×').length).toBeLessThanOrEqual(40)
  expect(currentStep({ ...braking, flight: slow }).detail).toBe('Auto → Approach')
  const coasting = { ...braking, flight: falling(75.8), zeroRates: false, approaching: true }
  expect(currentStep(coasting).detail).toBe('Approach in progress')
  expect(currentStep({ ...braking, flight: falling(0, 0) }).detail).toContain('Scan')
  expect(currentStep(exploration(job, orbit(bodyId, 4200))).detail).toContain('Coast')
})

it('keeps two fitted jump fares after the Mars climb and rejects an unaffordable boost', () => {
  const job = { ...mission('shakedown'), bodyId: 'mars', fromId: 'mars' }
  const drive = (fuel: number, jump = 1) => exploration(job, landed(fuel, 821, 'mars'), jump)
  expect(currentStep(drive(4000)).hint).toMatch(/Up 1.000 km\/s.*Galaxy.*away and back/)
  expect(currentStep(drive(3000)).detail).toContain('Check saved flights')
  expect(currentStep(drive(3000, 2)).detail).toContain('Jump')
  expect(currentStep(scene(job, landed(1500, 821, 'mars', 3))).detail).toContain(
    'Check saved flights',
  )
  expect(currentStep(scene(job, landed(4000, 821, 'mars', 3))).detail).toContain('Service')
  const io = { ...mission('transect', { ...sample, bodyId: 'io' }), bodyId: 'io', fromId: 'io' }
  expect(currentStep(exploration(io, landed(3000, 152, 'io'), 1)).detail).toBe(
    'Tight fuel · Launch → Level → Fly by hand',
  )
  // A return jump arrives at Earth. No tank covers the flight back to Io.
  expect(currentStep(exploration(io, landed(2700, 152, 'io'), 1))).toMatchObject({
    detail: 'Can’t reach orbit here · Abandon mission',
    hint: expect.stringContaining('arrives at Earth'),
  })
  expect(currentStep(exploration(io, landed(1200, 152, 'io'), 1)).detail).toBe(
    'No way back to orbit from here',
  )
  const earth = { ...job, bodyId: 'earth', fromId: 'earth' }
  expect(currentStep(scene(earth, landed(12000, 8, 'earth', 3))).hint).toContain('Up 1.200 km/s')
})

it('budgets the assisted climb, including the steering reserve and installed engine', () => {
  const job = mission('transect', sample)
  const marginal = exploration(job, landed(3000))
  // To orbit refuses, but a pilot flying by hand might still make it.
  expect(missionHint(marginal)).toBe('Tight fuel · Launch → Level → Fly by hand')
  expect(board(marginal).active?.steps[1]?.hint).toContain('Export a backup')
  expect(missionHint(exploration(job, landed(1500)))).toBe('No way back to orbit from here')
  expect(missionHint(scene(job, landed(3300)))).toBe('Launch · Auto → To orbit')
  expect(missionHint(scene(job, landed(3000, 8, 'moon', 3)))).toBe('Launch · Auto → To orbit')
})

it('uses the host offers, shared plan and current search state without issuing commands', () => {
  const s = scene()
  const { local, returns } = missionOffers(s, places)
  const notice = 'Keep flying'
  const b = buildMissionBoard(s, places, notice, true)
  expect(b).toMatchObject({ active: null, merit: 5, searching: true, notice, reports: [] })
  expect(b.offers).toMatchObject(local)
  expect(b.returns).toMatchObject(returns)
  expect(missionHint(s)).toBe('')
  const fresh = { ...s, journal: { ...s.journal, discoveries: [] } }
  const survey = board(fresh, []).offers.find((item) => item.kind === 'survey')!
  const jobs = [survey, ...b.offers, b.returns[0]!]
  expect(new Set(jobs.map((j) => j.kind))).toEqual(new Set(missionKinds))
  expect(new Set(jobs.map((j) => j.description)).size).toBe(missionKinds.length)
  for (const job of jobs) {
    const { title, reward, steps } = missionPlans[job.kind]
    expect(job).toMatchObject({ title, reward, completed: 0 })
    expect(job.steps).toHaveLength(steps.length)
    expect(job.steps.every((step) => step.label && step.hint && !step.detail)).toBe(true)
    expect(job).not.toHaveProperty('result')
  }
  expect(survey.steps[0]?.hint).toContain('Scan')
  expect(survey.steps[1]?.hint).toContain('500 km')
  expect(
    board(scene(null, orbit('earth'))).offers.find((j) => j.kind === 'field')?.description,
  ).toContain('one tank')
})

function fieldAt(bodyId: string, flight: Flight, mode: 'sol' | 'sandbox', jump = 1) {
  const point = { ...sample, bodyId }
  const s = scene(
    { ...mission('field', { ...point, index: 0 }, point), bodyId, fromId: bodyId },
    flight,
  )
  const engine = mode === 'sandbox' ? 3 : 0
  return {
    ...s,
    journal: {
      ...s.journal,
      mode,
      visited: [bodyId],
      discoveries: [{ bodyId, name: bodyId, first: true, time: -110 }],
      upgrades: { engine, scanner: 0, shield: 0, jump },
    },
  }
}

it('offers Titan fieldwork only with a climb that can leave its air', () => {
  const offered = (s: MissionScene) =>
    board({ ...s, ledger: { active: null, reports: [] } }).offers.find((o) => o.kind === 'field')
  const sandbox = fieldAt('titan', orbit('titan', 400_000), 'sandbox', 3)
  expect(offered(sandbox)?.description).toContain('cannot return to orbit on one tank')
  expect(offered(sandbox)?.description).toContain('Throttle 20% to 120 km, then full')
  const flight = orbit('titan', 400_000)
  const arrived = { ...flight, ship: { ...flight.ship, fuel: 8000 } }
  const crew = fieldAt('titan', arrived, 'sol')
  expect(offered(crew)).toBeUndefined()
  // An old save can already hold the mission. It stays readable and can
  // be abandoned, but warns the pilot before the descent.
  const active = { ...crew.ledger.active!, proofs: [] }
  const held = { ...crew, ledger: { active, reports: [] } }
  expect(board(held).active?.description).toContain('Don’t land')
  expect(missionHint(held)).toBe('Don’t land · No way back to orbit')
  expect(board(held).offers.map((o) => o.kind)).toContain('baseline')
  expect(currentStep({ ...crew, flight: landed(8000, 8, 'titan') })).toMatchObject({
    detail: 'No way back to orbit from here',
    hint: expect.stringContaining('merit stay'),
  })
  // The return jump arrives at Earth, a long way from Titan. A serviced
  // ship can burn into orbit from the top of its climb instead.
  expect(offered(sandbox)?.description).toContain('burn sideways at Ap')
  expect(offered(sandbox)?.description).not.toContain('jump away')
  const serviced = { ...sandbox, flight: landed(18_000, 8, 'titan', 3) }
  expect(currentStep(serviced).detail).toBe('Launch → Level · Throttle 20% to 120 km')
})

it('prices the landing as well as the launch before offering fieldwork', () => {
  const describeField = (bodyId: string, mode: 'sol' | 'sandbox') => {
    const s = fieldAt(bodyId, orbit(bodyId, 300_000), mode, mode === 'sol' ? 0 : 3)
    return board({ ...s, ledger: { active: null, reports: [] } }).offers.find(
      (o) => o.kind === 'field',
    )?.description
  }
  for (const id of ['mars', 'io', 'europa', 'ganymede', 'callisto', 'triton', 'pluto', 'rhea'])
    for (const mode of ['sol', 'sandbox'] as const) {
      expect(describeField(id, mode), id).toBeTruthy()
      expect(describeField(id, mode), id).not.toContain('cannot return')
    }
  expect(describeField('moon', 'sol')).not.toContain('cannot return')
  // The landing leaves a stock tank short of the climb back to orbit.
  expect(describeField('mercury', 'sol')).toContain('Fit Engine 2')
  expect(describeField('mercury', 'sol')).not.toContain('jump')
  expect(describeField('mercury', 'sandbox')).not.toContain('cannot return')
  // A station elsewhere in Sol can fill a low tank before the descent.
  const low = orbit('ganymede', 300_000)
  const crew = fieldAt('ganymede', { ...low, ship: { ...low.ship, fuel: 9000 } }, 'sol', 1)
  expect(
    board({ ...crew, ledger: { active: null, reports: [] } }).offers.find((o) => o.kind === 'field')
      ?.description,
  ).toContain('Refuel at a station first')
  // No engine lifts a full ship out of this air.
  expect(describeField('venus', 'sandbox')).toBeUndefined()
})

it.each([
  ['moon', 'Refuel at Far Lantern before descent', 'refuel at Far Lantern'],
  ['mars', 'No return to orbit on this fuel · See Missions', 'Refuel at a station first'],
] as const)('sends a low tank above %s to its station before the landing', (id, hud, brief) => {
  const at = (fuel: number, altitude: number) => {
    const flight = orbit(id, altitude)
    const crew = fieldAt(id, { ...flight, ship: { ...flight.ship, fuel } }, 'sol', 0)
    const active = { ...mission('field'), bodyId: id, fromId: id }
    return { ...crew, samples: [], landingOpen: false, ledger: { active, reports: [] } }
  }
  for (const altitude of [200_000, 250_000]) {
    for (const fuel of [600, 2500]) {
      const crew = at(fuel, altitude)
      expect(missionHint(crew)).toBe(hud)
      expect(board(crew).active!.description).toContain('cannot return to orbit on the fuel aboard')
      expect(board(crew).active!.description).toContain(brief)
    }
    expect(missionHint(at(18_000, altitude))).toMatch(/^Land /)
    expect(board(at(18_000, altitude)).active!.description).not.toContain('cannot return')
    // The station is here, so the work stays on offer.
    const offers = board({ ...at(600, altitude), ledger: { active: null, reports: [] } }).offers
    expect(offers.some((o) => o.kind === 'field')).toBe(true)
  }
})

it('prices only what is left once the ship is down or close to it', () => {
  const field = (flight: Flight, mode: 'sol' | 'sandbox') => {
    const s = fieldAt(flight.primary.body.id, flight, mode, 3)
    return board({ ...s, ledger: { active: null, reports: [] } }).offers.some(
      (o) => o.kind === 'field',
    )
  }
  // Nothing serves a ship on the ground. These can't even leave it.
  expect(field(landed(500, 8, 'titan', 3), 'sandbox')).toBe(false)
  expect(field(landed(110, 8, 'moon', 3), 'sandbox')).toBe(false)
  expect(field(landed(110), 'sol')).toBe(false)
  // The landing is paid for. To orbit and the climb take these home.
  expect(field(landed(3300, 8, 'moon', 3), 'sandbox')).toBe(true)
  expect(field(landed(3300, 8, 'moon'), 'sol')).toBe(true)
  expect(field(landed(17_500, 8, 'titan', 3), 'sandbox')).toBe(true)
  // Close to the ground there is no descent from orbit left to brake.
  const low = (fuel: number) => lifting(fuel, 500, -5, 0.2, 'moon', 0)
  expect(field(low(4500), 'sol')).toBe(true)
  expect(field(low(600), 'sol')).toBe(false)
  expect(field(lifting(18_000, 25, 0, 0, 'earth', 3), 'sandbox')).toBe(true)
  expect(field(landed(16_245, 8, 'earth', 3), 'sandbox')).toBe(true)
})

it.each(['moon', 'callisto'])('keeps a plain offer after settling on %s', (bodyId) => {
  // Descend prices a simpler climb than To orbit. An offer from a low hover
  // must not vanish on the pads once To orbit prices the launch.
  const offered = (flight: Flight) => {
    const s = fieldAt(bodyId, flight, 'sol', 0)
    const { offers } = board({ ...s, ledger: { active: null, reports: [] } })
    return offers.find((o) => o.kind === 'field')
  }
  let plain = 0
  for (let fuel = 2500; fuel <= 6500; fuel += 100) {
    const flight = lifting(fuel, 25, 0, 0.2, bodyId, 0)
    const offer = offered(flight)
    if (!offer || /cannot return|Refuel/.test(offer.description)) continue
    plain++
    const { mu, radius } = flight.primary.body
    const left = (6000 + fuel) * Math.exp((-visit * mu) / radius ** 2 / 4413) - 6000
    expect(offered(landed(left, 0, bodyId)), String(fuel)).toBeTruthy()
  }
  expect(plain).toBeGreaterThan(5)
})

it('names To orbit only at a speed it accepts', () => {
  const s = (flight: Flight) => fieldAt(flight.primary.body.id, flight, 'sandbox', 3)
  for (const bodyId of ['moon', 'callisto', 'europa']) {
    const at = (up: number) => missionHint(s(lifting(17_500, 3000, up, 0, bodyId)))
    expect(at(88), bodyId).toBe('Slow to 60 m/s, then Auto → To orbit')
    expect(at(60.5), bodyId).toBe('Slow to 60 m/s, then Auto → To orbit')
    expect(at(59.5), bodyId).toBe('Auto → To orbit · Clear the terrain')
    // To orbit also refuses a tipped or turning ship.
    const slow = lifting(17_500, 3000, 53, 0, bodyId)
    for (const patch of [
      { attitude: { x: 0, y: 0, z: 0, w: 1 } },
      { angularVelocity: { x: 0.4, y: 0, z: 0 } },
    ])
      expect(missionHint(s({ ...slow, ship: { ...slow.ship, ...patch } })), bodyId).toBe(
        'Landing controls → Level, then Auto → To orbit',
      )
  }
})

it('keeps the gentle climb out of Titan until the air is thin', () => {
  for (const altitude of [20_000, 50_087, 80_000, 110_000]) {
    const flight = lifting(9000 - altitude / 25, altitude, 100, 0.2, 'titan')
    const s = { ...fieldAt('titan', flight, 'sandbox', 3), landingOpen: true }
    expect(missionHint(s), String(altitude)).toBe('Level · Throttle 20% to 120 km')
  }
})

it.each(['deimos', 'mimas', 'enceladus', 'miranda'])(
  'plans the orbit by hand on %s, where To orbit has no room',
  (bodyId) => {
    const pads = fieldAt(bodyId, landed(18_000, 8, bodyId), 'sol', 0)
    const step = currentStep(pads)
    expect(step.detail).toMatch(/^Launch .*→ Orbit$/)
    expect(step.hint).toContain('Survey course')
    const flight = orbit(bodyId, 1000)
    const { position } = flight.ship
    const up = times(unit(position), 3)
    const rising = {
      ...flight,
      reliefBound: 100,
      ship: { ...flight.ship, velocity: up },
      orbit: { ...flight.orbit, periapsis: 1 },
    }
    for (const landingOpen of [true, false])
      expect(missionHint({ ...fieldAt(bodyId, rising, 'sol', 0), landingOpen })).not.toContain(
        'To orbit',
      )
  },
)

it('names the next field action when landing controls are already open', () => {
  const low = orbit('moon', 35)
  const field = mission('field')
  const flying = scene(field, low)
  expect(missionHint(flying)).toBe('Land via Flights → Landing controls')
  expect(missionHint({ ...flying, landingOpen: true })).toBe(
    'Land on clear ground to collect a sample',
  )
  const landed = scene(field, { ...low, ship: { ...low.ship, landed: true } })
  expect(missionHint(landed)).toBe('Landing controls → Step outside')
  expect(missionHint({ ...landed, landingOpen: true })).toBe('Step outside')
})

it('guides an Earth field crew through powered ascent to a suborbital jump', () => {
  const point = { ...sample, bodyId: 'earth' }
  const field = { ...mission('field', { ...point, index: 0 }, point), bodyId: 'earth' }
  const deck = orbit('earth', 10)
  expect(missionHint(scene(field, { ...deck, ship: { ...deck.ship, landed: true } }))).toContain(
    'Launch → Level',
  )
  const top = deck.primary.body.atmosphere!.top
  expect(missionHint(scene(field, orbit('earth', top)))).toContain('Full throttle past 120 km')
  const empty = { ...deck, ship: { ...deck.ship, fuel: 0 } }
  expect(missionHint(scene(field, empty))).toContain('Out of fuel')
  const above = orbit('earth', top + 500)
  const coast = { ...above, orbit: { ...above.orbit, periapsis: 1 } }
  const thrust = { ...coast, controls: { ...coast.controls, throttle: 1 } }
  expect(missionHint(scene(field, thrust))).toContain('Cut thrust')
  const clear = scene(field, coast)
  expect(missionHint(clear)).toContain('Refuel if needed')
  expect(missionHint({ ...clear, journal: { ...clear.journal, mode: 'sol' } })).toContain('Galaxy')
})

it('sends a crew leaving Venus above the air to jump, but leaves Mars to its climb', () => {
  const ascent = (bodyId: string, height: number, patch: Partial<Flight> = {}) => {
    const point = { ...sample, bodyId }
    const field = { ...mission('field', { ...point, index: 0 }, point), bodyId, fromId: bodyId }
    const { top } = orbit(bodyId).primary.body.atmosphere!
    const flight = orbit(bodyId, top + height)
    const ship = { ...flight.ship, attitude: upright }
    return scene(field, { ...flight, ship, orbit: { ...flight.orbit, periapsis: 1 }, ...patch })
  }
  const clear = ascent('venus', 10_000)
  expect(clear.flight.density).toBe(0)
  expect(missionHint(clear)).toBe('Refuel if needed · Jump away and back')
  expect(missionHint({ ...clear, journal: { ...clear.journal, mode: 'sol' } })).toBe(
    'Galaxy · Jump away and back',
  )
  const { controls, ship } = clear.flight
  expect(
    missionHint(ascent('venus', 10_000, { controls: { ...controls, throttle: 1 } })),
  ).toContain('Cut thrust')
  expect(missionHint(ascent('venus', 0))).toBe('Level · Full throttle past 200 km')
  expect(missionHint(ascent('venus', 0, { ship: { ...ship, fuel: 0 } }))).toContain('Out of fuel')
  expect(missionHint(ascent('mars', 10_000))).toContain('Raise the low point')
})

it('withholds orders whose arrivals or first scan no longer fit in the event log', () => {
  const kinds = (free: number, surveyed: boolean) => {
    const s = scene()
    const journal = surveyed ? s.journal : { ...s.journal, discoveries: [] }
    rememberEvents(journal, journalLimit - free)
    const { local, returns } = missionOffers({ ...s, journal }, places)
    return [...local, ...returns].map((o) => (o.kind === 'return' ? o.bodyId : o.kind))
  }
  const local = ['baseline', 'shakedown', 'field', 'delivery', 'transect', 'circuit']
  expect(kinds(0, true)).toEqual([...local, 'earth'])
  expect(kinds(1, true)).toEqual([...local, 'earth', remote.bodyId])
  expect(kinds(2, true)).not.toContain('voyage')
  expect(kinds(3, true)).toEqual([...local, 'voyage', 'earth', remote.bodyId])
  expect(kinds(0, false)).not.toContain('survey')
  expect(kinds(1, false)).toContain('survey')
})

it('sends early campaign pilots to the Moon for fieldwork until they have a way back from Earth', () => {
  const initial = scene(null, orbit('earth', 400000))
  const game = createProgression('sol', 1)
  const journal = { ...game.journal, visited: ['earth', 'moon'] }
  const crew = { ...initial, journal }
  const options = board(crew).offers
  expect(options.map((j) => j.kind)).toEqual(['survey', 'shakedown', 'circuit'])
  expect(options.at(-1)?.description).toContain('Lunar field missions')
  const lunar = { ...crew, flight: orbit('moon', 4378000) }
  const jobs = board(lunar).offers
  expect(jobs.find((j) => j.kind === 'delivery')?.description).toContain('104 km')
  expect(jobs.some((j) => j.kind === 'field')).toBe(true)
  const expedition = { ...lunar, ledger: { active: mission('field'), reports: [] } }
  expect(missionHint(expedition)).toContain('104 km')
  expect(
    missionHint({
      ...expedition,
      flight: { ...lunar.flight, ship: { ...lunar.flight.ship, fuel: 4100 } },
    }),
  ).toContain('Far Lantern')
  expect(
    missionHint({
      ...expedition,
      shipLog: { ...expedition.shipLog, berth: { bodyId: 'moon', time: 20 } },
    }),
  ).toContain('Service ship')
  expect(missionHint({ ...expedition, flight: { ...lunar.flight, station } })).toContain(
    'Move clear',
  )
  const drive = { ...crew, journal: { ...journal, upgrades: { ...journal.upgrades, jump: 1 } } }
  expect(board(drive).offers.find((j) => j.kind === 'field')?.description).toContain(
    'jump away and back',
  )
  expect(board(initial).offers.find((j) => j.kind === 'field')?.description).toContain('Sandbox')
  game.dispose()
})

it('tracks a real first scan and dust, keeping the report separate from filing and later renames', () => {
  const game = createProgression('sol', 1)
  const flight = orbit()
  game.advance(flight, 0)
  const live = (active: Mission) => ({ ...scene(active, flight), journal: game.journal, merit: 0 })
  expect(missionHint(live(mission('survey')))).toContain('Scan')
  expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
  game.advance(flight, 4)
  const discover = { type: 'discover', bodyId: 'moon', time: 500 } as const
  const pending = live(mission('survey', discover))
  expect(missionHint(pending)).toContain('Collect')
  expect(missionHint({ ...pending, flight: orbit('moon', 500_001) })).toContain('Approach')
  expect(board(pending, []).active?.completed).toBe(1)
  expect(game.act({ type: 'collect' }, { ...flight, time: 508 }).accepted).toBe(true)
  const done = mission('survey', discover, { ...discover, type: 'dust', time: 508 })
  expect(missionHint(live(done))).toContain('File report')
  expect(board(live(done), []).active).toMatchObject({
    completed: 2,
    result: expect.stringContaining('8 s'),
  })
  expect(game.act({ type: 'rename', id: 'moon', name: 'Later name' }, flight).accepted).toBe(true)
  const filed = board(
    { ...live(done), ledger: { active: null, reports: [{ ...done, filed: 510 }] } },
    [],
  )
  expect(filed.reports[0]).toMatchObject({ filed: 510, destination: 'Later name' })
  expect(filed.offers.some((j) => j.kind === 'survey')).toBe(false)
  game.dispose()
})

it('uses the surveyed world for voyage dust while flying over a different primary', () => {
  const flight = orbit('earth', 400_000)
  const target = flight.sources.find((s) => s.body.id === 'saturn')!
  const active = {
    ...mission('voyage', { type: 'discover', bodyId: 'saturn', time: 100 }),
    bodyId: remote.bodyId,
    fromId: remote.bodyId,
    systemId: remote.systemId,
  }
  const s = scene(active, { ...flight, target })
  expect(missionHint(s)).toBe('Collect dust within 820 km')
  expect(board(s).active?.steps[1]?.hint).toContain('820 km')
})

it('withholds deep-air surveys until the scanner reaches a safe orbit and guides old orders', () => {
  const initial = orbit('saturn', 1_100_000)
  const body = initial.primary.body
  const primary = {
    ...initial.primary,
    body: { ...body, atmosphere: { ...body.atmosphere!, top: 995_000 } },
  }
  const flight = {
    ...initial,
    primary,
    target: primary,
    sources: initial.sources.map((s) => (s === initial.primary ? primary : s)),
  }
  const game = createProgression('sol', 1)
  game.advance(flight, 0)
  const crew = { ...scene(null, flight), merit: 0, journal: game.journal }
  expect(board(crew).offers.some((j) => j.kind === 'survey')).toBe(false)
  const active = { ...mission('survey'), bodyId: body.id, fromId: body.id }
  expect(missionHint({ ...crew, ledger: { active, reports: [] } })).toContain('Upgrade scanner')
  const equipped = { ...crew, merit: 2 }
  expect(board(equipped).offers.some((j) => j.kind === 'survey')).toBe(true)
  game.dispose()
})

it('shows separation about the primary, keeps raw thresholds and uses recorded readings after flight', () => {
  const active = mission('baseline', reading)
  const pass = (angle: number, warp = 1) =>
    scene(active, { ...orbit('moon', 100_000, angle), warp })
  expect(missionHint(pass(44.999))).toContain('Just under 45°')
  expect(missionHint(pass(30))).toContain('30° of 45°')
  expect(missionHint(pass(45))).toContain('Scan at 1×')
  expect(missionHint(pass(270, 1000))).toContain('90° · Return to 1×')
  expect(board(pass(30)).active?.steps[1]).toMatchObject({
    hint: expect.stringMatching(/Coast.*time warp.*1×.*Scan/),
    detail: expect.stringContaining('of 45°'),
  })
  const next = { ...reading, time: 100, x: 0, y: 0, z: -1, elevation: 4 }
  const completed = board(scene(mission('baseline', reading, next), orbit('earth'))).active!
  expect(completed.result).toMatch(/90.0°.*-16.0°.*4.0°/)
  expect(completed.steps[0]?.detail).toMatch(/125.4 km.*1634.5 m\/s.*16.0° below/)
  expect(completed.steps[1]?.detail).toContain('4.0° above')
  expect(completed.route).toBeUndefined()
})

it('checks scan conditions, fitted equipment and rank before suggesting a reading', () => {
  const active = mission('baseline')
  const s = scene(active)
  const ready = {
    ...s,
    shipLog: { ...s.shipLog, outfit: { finish: 'ivory', payload: 'spectrometer' } },
  } as const
  expect(missionHint({ ...ready, flight: orbit('moon', 6_900_001) })).toContain('6900 km')
  expect(missionHint({ ...ready, flight: orbit('moon', 6_900_000) })).toContain('Scan at 1×')
  for (const patch of [{ density: 1 }, { clearance: 0 }])
    expect(missionHint(scene(active, { ...s.flight, ...patch }))).toContain('Climb')
  const top = orbit('earth').primary.body.atmosphere!.top
  const earthPass = { ...active, bodyId: 'earth', fromId: 'earth' }
  expect(missionHint(scene(earthPass, orbit('earth', top)))).toContain('Climb')
  expect(missionHint(scene(active, { ...s.flight, target: null }))).toContain('Target')
  expect(missionHint(scene(active, { ...s.flight, station }))).toContain('Close station')
  expect(
    missionHint(scene(active, { ...s.flight, ship: { ...s.flight.ship, integrity: 0 } })),
  ).toBe('')
})

it('uses the first port to find the system when the second port is unvisited', () => {
  const call = { type: 'dock', bodyId: 'earth', call: 1, time: 1 } as const
  const circuit = { ...mission('circuit', call), bodyId: 'earth', fromId: 'earth' }
  const local = scene(circuit, orbit('earth'))
  const star = local.flight.sources[0]!
  const away = {
    ...local,
    flight: {
      ...local.flight,
      sources: [{ ...star, body: { ...star.body, id: remote.systemId, name: remote.system } }],
    },
  }
  expect(board(away, []).active?.route).toBeUndefined()
  expect(board(away, [earth]).active?.route).toEqual({
    label: 'Find Sol in Galaxy',
    bodyId: 'earth',
    systemId: 'sun',
  })
  expect(board(local, [earth]).active?.route?.bodyId).toBe('moon')
})

it('uses exact local and remote destinations, drops unavailable links and measures time since discovery', () => {
  const s = scene(null, orbit('earth'))
  const [local, distant] = board(s).returns
  expect(local).toMatchObject({ destination: 'North Ridge', catalogueName: 'Moon' })
  expect(local?.route).toEqual({ label: 'Target North Ridge', bodyId: 'moon', systemId: 'sun' })
  expect(local?.steps[0]?.hint).toContain('Fly to… → Moon')
  expect(local?.steps[0]?.hint).not.toContain('jump')
  expect(distant?.steps[0]?.hint).toContain('Galaxy')
  expect(distant?.route).toEqual({
    label: 'Find Far Sun in Galaxy',
    bodyId: remote.bodyId,
    systemId: remote.systemId,
  })
  const order = { ...mission('return'), bodyId: remote.bodyId, systemId: remote.systemId }
  const away = scene(order, s.flight)
  expect(buildMissionBoard(away, [moon], '', true).active?.route).toBeUndefined()
  const fresh = board(away, [{ ...remote, name: 'West Bay', catalogueName: 'World 3' }]).active!
  expect(fresh).toMatchObject({
    destination: 'West Bay',
    catalogueName: 'World 3',
    system: remote.system,
    route: distant?.route,
  })
  expect(missionHint(away)).toContain('Galaxy')
  const cooling = { ...away, journal: { ...away.journal, cooldown: 0.25 } }
  expect(missionHint(cooling)).toBe('Drive cooling · 1 s in flight')
  expect(board(cooling).active?.route).toEqual(distant?.route)
  const sameName = { ...moon, name: 'Harbour' }
  expect(board(away, [sameName]).active?.route).toBeUndefined()
  const missing = { ...remote, systemId: 'sun', system: 'Sol' }
  const stale = scene({ ...order, systemId: 'sun' }, s.flight)
  expect(board(stale, [missing]).active?.route).toBeUndefined()
  const returned = board(scene(mission('return', reading))).active!
  expect(returned.result).toMatch(/16.0° below.*2 min 0 s since discovery/)
  const report = { ...mission('return', reading), filed: 20 }
  const filed = board({ ...s, ledger: { active: null, reports: [report] } })
  expect(filed.reports[0]?.catalogueName).toBe('Moon')
  expect(filed.reports[0]?.route).toEqual(local?.route)
  expect(filed.returns.some((j) => j.bodyId === report.bodyId)).toBe(false)
})

it('directs a capture, handles a stock retry, and logs the instrument at departure', () => {
  const approach = scene(mission('shakedown'))
  expect(missionHint(approach)).toContain('Far Lantern')
  for (const [range, ready, hint] of [
    [2000, false, 'Quote transfer'],
    [160, false, 'Guided approach'],
    [8, true, 'Capture'],
  ] as const)
    expect(
      missionHint({
        ...approach,
        flight: {
          ...approach.flight,
          station: { ...station, range, ready, selected: range <= pilotRange },
        },
      }),
    ).toContain(hint)
  const left = scene(mission('shakedown', dock))
  expect(missionHint(left)).toContain('Dock again')
  const shipLog = { ...left.shipLog, berth: { bodyId: 'moon', time: 40 } } as const
  expect(missionHint({ ...left, shipLog })).toContain('Fit Spectrometer or Relay')
  for (const payload of ['spectrometer', 'relay'] as const) {
    expect(
      missionHint({ ...left, shipLog: { ...shipLog, outfit: { ...shipLog.outfit, payload } } }),
    ).toContain('Depart with')
    const done = mission('shakedown', dock, { type: 'depart', bodyId: 'moon', payload, time: 44 })
    const brief = board(scene(done)).active!
    expect(brief.steps[0]?.detail).toContain('Visit 3')
    expect(brief.result).toContain(payload === 'relay' ? '20%' : '50%')
  }
})

it('follows every ordered port pair and times the two captures independently of filing', () => {
  for (const id of portIds) {
    const other = nextPort[id]
    const first = { ...dock, bodyId: id }
    const active = { ...mission('circuit', first), bodyId: id, fromId: id }
    const s = scene(active, orbit(id, id === 'jupiter' ? highOrbitAltitude : undefined))
    expect(board(s).active?.route?.bodyId).toBe(other)
    expect(missionHint(s)).toContain(portNames[other])
    const done = { ...active, proofs: [first, { ...dock, bodyId: other, time: 3701 }] }
    const arrived = scene(done, orbit(other))
    expect(missionHint(arrived)).toBe('Flights → Missions → File report')
    expect(
      missionHint({
        ...arrived,
        shipLog: { ...arrived.shipLog, berth: { bodyId: other, time: 3701 } },
      }),
    ).toBe('Missions → File report')
    expect(board(arrived).active?.result).toContain(
      `${portNames[id]} to ${portNames[other]} in 1 h 1 min`,
    )
  }
})

it.each(['sol', 'sandbox'] as const)(
  'guides the %s circuit through Stormwatch’s high orbit departure',
  (mode) => {
    const bodyId = 'jupiter'
    const port = makePort(system, bodyId)!
    const low = orbit(bodyId, port.radius - system.bodies.find((b) => b.id === bodyId)!.radius)
    const start = scene(null, low)
    const game = createProgression(mode, 1)
    game.advance(low, 0)
    const crew = { ...start, journal: game.journal, merit: 2 }
    const offer = board(crew).offers.find((job) => job.kind === 'circuit')!
    expect(offer.description).toContain('500 kg')
    expect(offer.description).toContain('6,000,000 km')
    expect(offer.description).toContain('Service ship → Quote high orbit → Confirm departure')
    expect(offer.description).toContain('maximum warp')
    expect(offer.description).toContain('Fast →')
    expect(offer.steps.map((step) => step.label)).toEqual([
      'Dock at Stormwatch',
      'Dock at Shepherd',
    ])

    const first = { ...dock, bodyId }
    const active = { ...mission('circuit', first), bodyId, fromId: bodyId }
    const released = { ...crew, ledger: { active, reports: [] } }
    const berthed = {
      ...released,
      shipLog: { ...crew.shipLog, berth: { bodyId, time: first.time } },
    } as const
    expect(
      missionHint({ ...berthed, flight: { ...low, ship: { ...low.ship, fuel: 1100 } } }),
    ).toContain('Service ship')
    expect(missionHint(berthed)).toBe('Quote high orbit → Confirm departure')
    expect(board(berthed).active?.route).toBeUndefined()
    expect(missionHint(released)).toContain('Dock again at Stormwatch')
    expect(board(released).active?.route).toBeUndefined()
    expect(board(released).active?.steps[1]?.hint).toContain('After the lift')
    expect(
      missionHint({
        ...released,
        flight: { ...low, station: { ...station, id: bodyId, ready: true } },
      }),
    ).toBe('Capture at Stormwatch')

    const high = { ...released, flight: orbit(bodyId, highOrbitAltitude) }
    expect(missionHint(high)).toBe('Fly to Saturn · Dock at Shepherd')
    expect(board(high).active?.description).not.toContain('Quote high orbit')
    expect(board(high).active?.route?.bodyId).toBe('saturn')
    const arrived = { ...released, flight: orbit('saturn', 3_494_000) }
    expect(missionHint(arrived)).toContain('Space stations')
    expect(board(arrived).active?.steps[1]?.hint).toContain('transfer or tow')
    game.dispose()
  },
)

it.each(['callisto', 'ganymede'])('sends the samples from %s back with the station tug', (moon) => {
  const bodyId = 'jupiter'
  const port = makePort(system, bodyId)!
  const low = orbit(bodyId, port.radius - system.bodies.find((b) => b.id === bodyId)!.radius)
  const samples = [0, 1].map((index) => ({ ...sample, bodyId: moon, index }))
  const active = { ...mission('field', ...samples), bodyId: moon, fromId: moon }
  const crew = { ...scene(active, low), landingOpen: false }
  const plan = board(crew).active!.description
  expect(plan).toContain('Dock at Stormwatch')
  expect(plan).toContain('Quote high orbit → Confirm departure')
  expect(plan + missionHint(crew)).not.toContain('Abandon')
  expect(missionHint(crew)).toBe('Space stations · Dock at Stormwatch')
  const berth = { bodyId, time: sample.time } as const
  expect(missionHint({ ...crew, shipLog: { ...crew.shipLog, berth } })).toBe(
    'Quote high orbit → Confirm departure',
  )
  // The tug leaves the rest of the way to an ordinary transfer.
  const high = { ...crew, flight: orbit(bodyId, highOrbitAltitude) }
  expect(board(high).active!.description).toContain('Autopilot → Fly to…')
  expect(board(high).active!.description).not.toContain('Stormwatch')
})

it.each(['io', 'europa'])(
  'never sends the samples from %s up with a tug that cannot help',
  (moon) => {
    const samples = [0, 1].map((index) => ({ ...sample, bodyId: moon, index }))
    const active = { ...mission('field', ...samples), bodyId: moon, fromId: moon }
    const jupiter = system.bodies.find((b) => b.id === 'jupiter')!
    const at = (altitude: number) => {
      const crew = scene(active, orbit('jupiter', altitude))
      const upgrades = { ...crew.journal.upgrades, engine: 3 }
      const journal = { ...crew.journal, upgrades, mode: 'sol' as const }
      return { ...crew, journal, landingOpen: false }
    }
    const low = at(makePort(system, 'jupiter')!.radius - jupiter.radius)
    const high = at(highOrbitAltitude)
    for (const crew of [low, high]) {
      expect(board(crew).active!.description).not.toContain('high orbit')
      expect(missionHint(crew)).not.toContain('Stormwatch')
    }
    // Io is within reach of the station's own orbit, so refuel there first.
    expect(board(high).active!.description).not.toContain('Abandon')
    expect(board(low).active!.description).toContain(
      moon === 'io' ? 'Autopilot → Fly to…' : 'out of range on one tank',
    )
  },
)

it.each([
  ['mercury', 0, false],
  ['mercury', 3, false],
  ['venus', 0, false],
  ['venus', 3, false],
  ['pluto', 2, false],
  ['pluto', 3, true],
] as const)('sends samples for %s to the tug with engine %d: %s', (bodyId, engine, helps) => {
  const samples = [0, 1].map((index) => ({ ...sample, bodyId, index }))
  const active = { ...mission('field', ...samples), bodyId, fromId: bodyId }
  const jupiter = system.bodies.find((b) => b.id === 'jupiter')!
  const at = (altitude: number, mode: 'sol' | 'sandbox', fee = 0) => {
    const flight = orbit('jupiter', altitude)
    const ship = { ...flight.ship, fuel: flight.ship.fuel - fee }
    const crew = scene(active, { ...flight, ship })
    const upgrades = { ...crew.journal.upgrades, engine }
    return { ...crew, journal: { ...crew.journal, upgrades, mode }, landingOpen: false }
  }
  for (const mode of ['sol', 'sandbox'] as const) {
    const low = at(makePort(system, 'jupiter')!.radius - jupiter.radius, mode)
    expect(board(low).active!.description.includes('Quote high orbit')).toBe(helps)
    expect(missionHint(low).includes('Stormwatch')).toBe(helps)
    const far = 'out of range on one tank'
    if (bodyId !== 'pluto') expect(board(low).active!.description).toContain(far)
    // From up there the tug has nothing more to give.
    const high = at(highOrbitAltitude, mode, highOrbitFeeKg)
    expect(board(high).active!.description).not.toContain('Stormwatch')
    expect(board(high).active!.description).toContain(
      bodyId === 'pluto' ? ' Use Autopilot → Fly to… → Pluto. Check the estimate' : far,
    )
  }
})

function onFoot(longitude: number, patch: Partial<ExcursionDisplay> = {}): Flight {
  const f = orbit()
  return {
    ...f,
    ship: { ...f.ship, landed: true },
    excursion: {
      walker: { ...camp, heading: 0, distance: 15 },
      speed: 0,
      shipDistance: 20,
      shipBearing: 180,
      canBoard: false,
      selected: 0,
      sites: [
        {
          ...camp,
          longitude,
          name: 'Glass vein',
          finding: 'Only in the field log',
          sampled: false,
        },
      ],
      stakes: [],
      distance: 0,
      bearing: 0,
      canSample: true,
      message: '',
      ...patch,
    },
  }
}

it('distinguishes nearby sites, a qualifying new camp across the date line and a real return to orbit', () => {
  const offer = board(scene()).offers.find((j) => j.kind === 'transect')!
  expect(offer.steps[0]?.hint).toContain('179.850000° W')
  const active = mission('transect')
  const close = scene(active, onFoot(-179.9))
  expect(missionHint(close)).toContain('Too close')
  const hint = board(close).active?.steps[0]?.hint
  expect(hint).toMatch(/0.000000° N, 179.900000° E.*Field log/)
  expect(missionHint(scene(active, onFoot(-179.85)))).toBe('Collect sample')
  const pending = mission('transect', sample)
  expect(missionHint(scene(pending, onFoot(-179.85)))).toMatch(/Board within 8.5 m/)
  expect(missionHint(scene(pending, onFoot(-179.85, { canBoard: true })))).toContain(
    'Board the ship',
  )
  expect(board(scene(pending)).active).not.toHaveProperty('result')
  // The live walk shows the finding that a saved proof must not quote.
  const done = board(scene(mission('transect', sample, back), onFoot(-179.85))).active!
  expect(done.result).toMatch(/0.250°.*16.4 m lower/)
  expect(done.steps[0]?.detail).toMatch(/#2 ridge.*-4.2 m/)
  expect(done.steps[0]?.detail).toContain('179.900000° E')
  expect(done.steps[0]?.detail).not.toContain('Only in the field log')
})

it('uses the two saved site heights for fieldwork and the sample-to-capture interval for delivery', () => {
  const first = { ...sample, index: 0, time: 5 }
  const s = scene(mission('field', first), onFoot(60, { canSample: false }))
  expect(missionHint(s)).toContain('2.5 m')
  const launch = { ...s.flight, excursion: null }
  expect(missionHint(scene(mission('field', first, sample), launch))).toContain('Launch')
  const result = board(scene(mission('field', first, sample, back))).active!
  expect(result.steps[2]?.hint).toContain('clear of terrain and air')
  expect(result.result).toMatch(/16.4 m lower.*orbit/)
  const delivery = board(scene(mission('delivery', sample, dock))).active!
  expect(delivery.result).toMatch(/Far Lantern.*15 s/)
})

it('changes the voyage route from an open choice to the new world and then the original anchor', () => {
  const start = scene(mission('voyage'))
  expect(board(start).active?.route).toBeUndefined()
  expect(missionHint(start)).toContain('Survey targets')
  const discover = { type: 'discover', bodyId: remote.bodyId, time: 30 } as const
  const dust = { ...discover, type: 'dust', time: 45 } as const
  const first = board(scene(mission('voyage', discover))).active!
  expect(first.route?.systemId).toBe(remote.systemId)
  expect(first.steps[1]?.hint).toContain('Harbour')
  const returning = scene(mission('voyage', discover, dust), orbit('earth'))
  expect(board(returning).active?.route).toEqual({
    label: 'Target North Ridge',
    systemId: 'sun',
    bodyId: 'moon',
  })
  const home = board(scene(mission('voyage', discover, dust, { ...reading, time: 7510 }))).active!
  expect(home.result).toContain('2 h 5 min')
  expect(home.steps[1]?.detail).toContain('Harbour')
  expect(home.steps[2]?.detail).toContain('1634.5 m/s')
})

it('keeps hints independent of journal size and reads only the indexed camp on foot', () => {
  const blocked = {
    get() {
      throw Error('History walk in a live hint')
    },
  }
  const guarded = (s: MissionScene): MissionScene => ({
    ...s,
    ledger: { active: s.ledger.active, reports: new Proxy([], blocked) },
    journal: {
      ...s.journal,
      discoveries: new Proxy([], blocked),
      sampled: new Proxy([], blocked),
      visited: new Proxy([], blocked),
    },
    samples: new Proxy([second, camp, second], {
      get: (items, key) => (key === 'length' || key === '1' ? items[key] : blocked.get()),
    }),
  })
  for (const kind of missionKinds) {
    const m = mission(kind)
    const text = missionHint(guarded(scene(m.reference === null ? m : { ...m, reference: 1 })))
    expect(text.length).toBeGreaterThan(0)
    expect(text.length).toBeLessThanOrEqual(48)
  }
  const walk = { ...mission('transect'), reference: 1 }
  expect(missionHint(guarded(scene(walk, onFoot(-179.9))))).toContain('Too close')
})

it('indexes long histories once and keeps every eligible return and newest-first report reachable', () => {
  let reads = 0
  const s = scene()
  const targets = Array.from({ length: journalLimit }, (_, i) => {
    const id = i ? 'world/' + i : 'moon'
    return {
      get bodyId() {
        if (++reads > journalLimit * 24) throw Error('repeated target searches')
        return id
      },
      name: 'Site ' + i,
      systemId: i ? remote.systemId : 'sun',
      system: i ? remote.system : 'Sol',
    }
  })
  const visited = targets.map((t) => t.bodyId)
  const discoveries = targets.map((t) => ({
    bodyId: t.bodyId,
    name: t.name,
    time: -10,
    first: true,
  }))
  const reports = Array.from({ length: reportLimit }, (_, i): MissionReport => {
    const bodyId = visited[i + 1]!
    return {
      ...mission('return', { ...reading, bodyId, time: i }),
      bodyId,
      systemId: remote.systemId,
      fromId: 'moon',
      started: i,
      filed: i,
    }
  })
  const journal = { ...s.journal, visited, discoveries }
  const open = board(
    { ...s, journal, ledger: { active: null, reports: reports.slice(0, -1) } },
    targets,
  )
  expect(open.returns).toHaveLength(journalLimit - reportLimit)
  expect(open.returns.at(-1)?.route?.bodyId).toBe(visited.at(-1))
  const full = board({ ...s, journal, ledger: { active: null, reports } }, targets)
  expect(full.returns).toHaveLength(0)
  expect(full.reports).toHaveLength(reportLimit)
  expect(full.reports[0]?.filed).toBe(reportLimit - 1)
  expect(full.reports.at(-1)?.filed).toBe(0)
  expect(reports[0]?.filed).toBe(0)
})
