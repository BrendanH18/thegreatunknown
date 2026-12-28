import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { cockpit, system } from '../../tests/autopilot/flight'
import { highOrbit } from '../../tests/autopilot/stormwatch'
import { parked, type Pilot } from '../../tests/autopilot/transferFlight'
import { approachTo, finish, situationAt } from '../autopilot/arrival.fixture'
import { createTransfer } from '../autopilot/transfer'
import type { FlightRecord } from '../core/contracts'
import { portPose, stagingRange } from '../core/ports'
import { arrivalTime } from '../flight/arrival'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createProgression } from '../game'
import { apsisSpeed, kepler } from '../physics/kepler'
import { planMeeting } from '../physics/meeting'
import { makePort, seatShip } from '../physics/ports'
import { add, times, unit, vec } from '../physics/vectors'
import { sample } from '../render/precision/route'
import { createShip } from '../ship'
import { engineExhaust } from '../ship/burn'
import { solarSystem } from '../universe'
import { jumpReserve, reserveWarning, transferAlternative, transferReserve } from './jumpReserve'

function pilot(jump: number, engine = 0, fuel = 18_000) {
  const { journal, flight } = sample(400_000).session
  return {
    journal: {
      ...journal,
      mode: 'unknown' as const,
      upgrades: { ...journal.upgrades, engine, jump },
    },
    flight: { ...flight, ship: { ...flight.ship, dryMass: 6000, fuel } },
  }
}

it.each([0, 1, 2, 3])('keeps exactly one basic jump at engine level %i', (engine) => {
  const reserve = jumpReserve(pilot(1, engine))
  const exhaust = (450 + 15 * engine) * 9.80665
  const limit = exhaust * Math.log1p(17_500 / 6500)
  expect(reserveWarning(reserve, limit)).toBe('')
  expect(reserveWarning(reserve, limit + 0.01)).toMatch(
    /Low fuel.*500 kg.*jump.*Free refuelling at Sol stations/,
  )
  expect(reserveWarning(reserve, exhaust * Math.log(4) - 25)).toContain('Low fuel')
})

it('ignores locked drives, coast requests and incomplete edits', () => {
  expect(reserveWarning(jumpReserve(pilot(0)), 6000)).toBe('')
  const low = jumpReserve(pilot(1, 0, 480))
  expect(reserveWarning(low, 0)).toBe('')
  expect(reserveWarning(low, NaN)).toBe('')
  expect(reserveWarning(low, 1)).toContain('Low fuel')
})

it('distinguishes the 500 kg reserve from the fitted fare after rank and relay savings', () => {
  const { flight, journal } = pilot(2)
  const outfit = { payload: 'relay', finish: 'graphite' } as const
  const reserve = jumpReserve({ flight: { ...flight, outfit, merit: 30 }, journal })
  const spendTo = (kg: number) => 450 * 9.80665 * Math.log(24_000 / (6000 + kg))
  expect(reserveWarning(reserve, spendTo(501))).toBe('')
  expect(reserveWarning(reserve, spendTo(161))).toMatch(/Low reserve.*500 kg.*160 kg/)
  expect(reserveWarning(reserve, spendTo(159))).toMatch(/Low fuel.*160 kg/)
})

const shortfall = { needsFuel: true, shortfallDeltaV: 100 } as const

it('only suggests a fuel stop for a priced shortfall and directs Sandbox to its own service', () => {
  const { flight, journal } = pilot(0, 0, 1000)
  const primary = situationAt('moon', flight.ship, 100).tree.sources.find(
    (s) => s.body.id === 'moon',
  )!
  const lunar = { ...flight, primary, orbit: { ...flight.orbit, apoapsis: 2_000_000 } }
  const sandbox = { flight: lunar, journal: { ...journal, mode: 'sandbox' as const } }
  const pilotAtMoon = { flight: lunar, journal }
  for (const session of [pilotAtMoon, sandbox]) {
    expect(transferAlternative(session, 'mars', {})).toBe('')
    expect(transferAlternative(session, 'earth', {})).toBe('')
    expect(transferAlternative(session, 'earth', { needsFuel: true })).toBe('')
  }
  expect(transferAlternative(pilotAtMoon, 'earth', shortfall)).toContain('Far Lantern')
  expect(transferAlternative(sandbox, 'earth', shortfall)).toContain('Service → Refuel')
})

it.each([
  ['mars', 11_000, 'ready'],
  ['jupiter', 1000, 'refused'],
  ['saturn', 1000, 'refused'],
] as const)('compares the Sandbox %s advice with a full-tank quote', (targetId, fuel, state) => {
  const { journal } = createProgression('sandbox', 1)
  const fromEarth = (fuel: number) =>
    cockpit(parked('earth', arrivalTime, { fuel }), { level: journal.upgrades.engine })
  const c = fromEarth(fuel)
  const request = { program: 'transfer', targetId } as const
  const draft = c.quote(request)
  expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
  if (targetId === 'mars') {
    expect(draft.reason).toBe('Needs 5,190 m/s · 4,980 available after margins')
    expect(draft.shortfallDeltaV).toBeGreaterThan(199)
    expect(draft.shortfallDeltaV).toBeLessThan(210)
  }
  const advice = transferAlternative({ flight: c.flight(), journal }, targetId, draft)
  expect(advice.includes('Service → Refuel')).toBe(state === 'ready')
  expect(c.ship.fuel).toBe(fuel)
  expect(fromEarth(18_000).quote(request).state).toBe(state)
})

it('uses fitted mass and engine, less the cost of repeating a high departure', () => {
  const { ship, time } = highOrbit(0).voyage.snapshot
  const c = cockpit({ ship: { ...ship, fuel: 11_000 }, time }, { level: 3 })
  const { flight, journal } = c.play.read()
  const start = { flight: { ...flight, ship: { ...flight.ship, dryMass: 5980 } }, journal }
  const gain = engineExhaust(3) * (Math.log1p(17_500 / 6000) - Math.log1p(11_000 / 5980))
  const advise = (shortfallDeltaV: number) =>
    transferAlternative(start, 'mars', { needsFuel: true, shortfallDeltaV })
  expect(advise(gain - 0.01)).toMatch(/fuel and high orbit at Stormwatch.*Review/)
  expect(advise(gain + 0.01)).toMatch(/moon survey.*Stormwatch.*Quote high orbit/)
  // Refuelling in place would work, but docking changes the departure.
  expect(
    transferAlternative(start, 'io', { needsFuel: true, shortfallDeltaV: gain + 1 }),
  ).toContain('Stormwatch changes your orbit')
  const sandbox = { flight: start.flight, journal: createProgression('sandbox', 1).journal }
  const inPlace = engineExhaust(3) * Math.log((5980 + 18_000) / (5980 + 11_000))
  expect(
    transferAlternative(sandbox, 'mars', { needsFuel: true, shortfallDeltaV: inPlace - 0.01 }),
  ).toContain('Service → Refuel')
})

it.each([
  [280_000, -3600, 1100.5, 'Staying at Mars needs 1,497 m/s · 1,100 m/s left', true],
  [280_000, 3600, 1100.5, 'Too little fuel to brake at Mars', true],
  [280_000, 130_000, 1100.5, 'Flying past Mars too fast to stop', false],
  [-100_000, -3600, 70.5, 'Clearing Mars needs 109 m/s · 70 m/s left', true],
  [-100_000, -300, 70.5, 'Too late to climb clear of Mars', false],
] as const)(
  'checks arrival advice at Mars (%i m, %i s)',
  (height, seconds, budget, reason, fuel) => {
    const { journal } = createProgression('sandbox', 1)
    const level = journal.upgrades.engine
    const { mu, radius } = solarSystem().bodies.find((body) => body.id === 'mars')!
    const r = radius + height
    const low = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + 4000 ** 2)) }
    const ship = createShip('mars', kepler(low, mu, seconds))
    ship.fuel = ship.dryMass * Math.expm1(budget / engineExhaust(level))
    const c = cockpit({ ship, time: 3e7 }, { level })
    const draft = c.quote({ program: 'transfer', targetId: 'mars' })
    expect(draft).toMatchObject({ state: 'refused', reason })
    expect(!!draft.needsFuel).toBe(fuel)
    const advice = transferAlternative({ flight: c.flight(), journal }, 'mars', draft)
    expect(advice).toBe(fuel ? ' · Flights → New & saved flights → Service → Refuel.' : '')
    expect(transferAlternative(c.play.read(), 'mars', draft)).toBe('')
  },
)

it('retains a priced correction refusal while still approaching Mars in solar orbit', () => {
  const { state, time } = approachTo('mars', 6e7, 2500, 0, 120)
  const ship = createShip('sun', state)
  ship.fuel = 10
  const c = cockpit({ ship, time })
  expect(c.quote({ program: 'transfer', targetId: 'mars' })).toMatchObject({
    state: 'refused',
    reason: 'Correcting course to Mars needs 26 m/s · 7 m/s left',
    needsFuel: true,
  })
})

function stormwatchRecord(name: string) {
  const file = 'tasks/ops/gameplay-repair/G16/evidence/' + name + '.json'
  return JSON.parse(readFileSync(file, 'utf8')) as FlightRecord
}

it.each(['callisto', 'ganymede', 'europa', 'io'])(
  'only suggests the Stormwatch lift for tested high-orbit departures to %s',
  (targetId) => {
    const { ship, time, journal } = stormwatchRecord('ordinary-release').voyage.snapshot
    const level = journal.upgrades.engine
    const low = cockpit({ ship, time }, { level })
    const request = { program: 'transfer', targetId } as const
    const draft = low.quote(request)
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    expect(draft.shortfallDeltaV).toBeGreaterThan(5000)
    const session = { flight: low.flight(), journal }
    const advice = transferAlternative(session, targetId, draft)
    const high = cockpit(highOrbit(0).voyage.snapshot, { level })
    const lifted = high.quote(request)
    if (targetId === 'callisto' || targetId === 'ganymede') {
      expect(advice).toMatch(
        /Dock at Stormwatch.*Flights → Space stations.*Service ship → Quote high orbit.*Recheck/,
      )
      expect(lifted.state).toBe('ready')
      expect(lifted.quote?.fuelAfter).toBeGreaterThan(1000)
    } else {
      expect(advice).toBe('')
      expect(lifted.state).toBe('refused')
      expect(
        transferAlternative({ flight: high.flight(), journal }, targetId, lifted),
      ).not.toContain('Stormwatch')
    }
  },
)

it.each([
  ['europa', 200_000_000],
  ['io', 1_000_000_000],
] as const)('warns that station service loses the current course to %s', (targetId, height) => {
  const start = (fuel: number) =>
    cockpit(parked('jupiter', arrivalTime + 12_000, { height, fuel, over: [0, 0, 90] }), {
      level: 3,
    })
  const c = start(9000)
  const request = { program: 'transfer', targetId } as const
  const draft = c.quote(request)
  expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
  expect(start(18_000).quote(request).state).toBe('ready')
  const sandbox = { flight: c.flight(), journal: createProgression('sandbox', 1).journal }
  expect(transferAlternative(sandbox, targetId, draft)).toContain('Service → Refuel')

  // Both releases in the earned Stormwatch saves leave the pilot short.
  for (const name of ['ordinary-release', 'high-orbit']) {
    const departure = cockpit(stormwatchRecord(name).voyage.snapshot, { level: 3 })
    expect(departure.quote(request)).toMatchObject({ state: 'refused', needsFuel: true })
  }
  const advice = transferAlternative(c.play.read(), targetId, draft)
  expect(advice).toMatch(/Stormwatch changes your orbit.*full tank.*fall short/)
  expect(advice).not.toMatch(/Check for fuel|Quote high orbit/)
})

// Use the quoted tow arrival, then allow two minutes for approach and
// construct the serviced ship at the moving berth.
function afterService(c: Pilot) {
  const port = makePort(system, c.ship.frameId)!
  const level = c.game.journal.upgrades.engine
  const approach = planMeeting(system, port, c.ship, c.now(), level)
  if (!approach.ok) throw new Error(approach.message)
  expect(approach.trip.tow).toBeDefined()
  const time = approach.trip.arrival + 120
  const pose = portPose()
  port.sample(time, pose)
  const ship = createShip(port.bodyId, pose)
  seatShip(ship, pose)
  return { port, ship, time }
}

it.each([
  ['hyperion', 3000, 'refused'],
  ['tethys', 1000, 'refused'],
  ['dione', 1000, 'refused'],
  ['rhea', 1000, 'refused'],
  ['titan', 1000, 'ready'],
  ['iapetus', 1000, 'ready'],
  ['phoebe', 1000, 'ready'],
] as const)(
  'checks the Shepherd fuel advice against a fresh quote to %s',
  (targetId, fuel, state) => {
    const start = (fuel: number) =>
      cockpit(parked('saturn', 12_000, { height: 600_000_000, fuel, over: [0, 0, 90] }), {
        level: 3,
      })
    const c = start(fuel)
    const request = { program: 'transfer', targetId } as const
    const draft = c.quote(request)
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    expect(start(18_000).quote(request).state).toBe('ready')
    const sandbox = { flight: c.flight(), journal: createProgression('sandbox', 1).journal }
    expect(transferAlternative(sandbox, targetId, draft)).toContain('Service → Refuel')

    const next = cockpit(afterService(c), { level: 3 }).quote(request)
    expect(next.state).toBe(state)
    const advice = transferAlternative(c.play.read(), targetId, draft)
    if (state === 'ready') expect(advice).toMatch(/Check for fuel at Shepherd.*Review/)
    else {
      expect(next.needsFuel).toBe(true)
      expect(advice).toMatch(/Shepherd changes your orbit.*full tank.*fall short/)
      expect(advice).not.toContain('Check for fuel')
    }
  },
)

it.each([
  ['titan', 100_000_000, 0],
  ['iapetus', 100_000_000, 3],
  ['phoebe', 300_000_000, 0],
] as const)(
  'rechecks %s from Shepherd when a full tank here falls short',
  (targetId, height, level) => {
    const start = (fuel: number) =>
      cockpit(parked('saturn', arrivalTime, { height, fuel, over: [0, 0, 90] }), { level })
    const request = { program: 'transfer', targetId } as const
    const c = start(3000)
    const full = start(18_000)
    const draft = c.quote(request)
    const refilled = full.quote(request)
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    expect(refilled).toMatchObject({ state: 'refused', needsFuel: true })
    const next = cockpit(afterService(c), { level }).quote(request)
    expect(next.state).toBe('ready')
    expect(next.quote?.underway).toBe(false)
    const advice = transferAlternative(c.play.read(), targetId, draft)
    expect(advice).toMatch(
      /Shepherd.*Flights → Space stations.*Service ship → Depart → Move clear.*Recheck/,
    )
    expect(transferAlternative(full.play.read(), targetId, refilled)).toBe(advice)
    if (level === 3) {
      const sandbox = { flight: c.flight(), journal: createProgression('sandbox', 1).journal }
      expect(transferAlternative(sandbox, targetId, draft)).toBe(advice)
    }
  },
)

it.each([
  ['iapetus', 27_429_804],
  ['phoebe', 54_441_036],
] as const)('does not send a serviced ship back to Shepherd for %s', (targetId, time) => {
  const port = makePort(system, 'saturn')!
  const pose = portPose()
  const departure = (time: number) => {
    port.sample(time, pose)
    const position = add(pose.position, pose.out, stagingRange)
    const ship = createShip(port.bodyId, { ...pose, position })
    ship.fuel = 17_950
    return cockpit({ ship, time })
  }
  const c = departure(time)
  const request = { program: 'transfer', targetId } as const
  const quote = c.quote(request)
  expect(quote).toMatchObject({ state: 'refused', needsFuel: true })
  // This test cockpit omits stations. Supply the nearby port as live flight does.
  const station = {
    id: port.bodyId,
    pose,
    range: stagingRange,
    selected: false,
    docked: false,
    ready: false,
  }
  const { flight, journal } = c.play.read()
  const advice = transferAlternative({ flight: { ...flight, station }, journal }, targetId, quote)
  expect(advice).toMatch(/near Shepherd.*time.*recheck/i)
  expect(advice).not.toMatch(/Dock|Space stations/)
  expect(departure(time + 6 * 86_400).quote(request).state).toBe('ready')
})

it('keeps the Shepherd detour out of unpriced, unsafe and incoming flight advice', () => {
  const c = cockpit(parked('saturn', arrivalTime, { height: 100_000_000, fuel: 3000 }))
  const { flight, journal } = c.play.read()
  const { orbit, primary } = flight
  const titan = flight.sources.find(({ body }) => body.id === 'titan')!
  const station = { id: 'saturn', pose: portPose(), range: 100, ready: false } as const
  const refusal = { needsFuel: true, shortfallDeltaV: 6000 } as const
  const advice = (change: Partial<typeof flight>) =>
    transferAlternative({ flight: { ...flight, ...change }, journal }, 'titan', refusal)
  expect(advice({})).toContain('Shepherd')
  expect(transferAlternative(c.play.read(), 'titan', {})).toBe('')
  expect(transferAlternative(c.play.read(), 'titan', { needsFuel: true })).toBe('')
  for (const target of ['tethys', 'dione', 'rhea', 'hyperion', 'saturn'])
    expect(transferAlternative(c.play.read(), target, refusal)).not.toContain('Shepherd')
  for (const apoapsis of [null, primary.soi, titan.body.orbit!.periapsis])
    expect(advice({ orbit: { ...orbit, apoapsis } })).not.toContain('Shepherd')
  const near = titan.body.orbit!.periapsis - 3 * titan.soi
  expect(advice({ orbit: { ...orbit, periapsis: near, apoapsis: near } })).not.toContain('Shepherd')
  expect(advice({ orbit: { ...orbit, periapsis: primary.body.radius } })).not.toContain('Shepherd')
  expect(advice({ station: { ...station, selected: true, docked: false } })).not.toContain(
    'Shepherd',
  )
  expect(advice({ station: { ...station, selected: false, docked: true } })).not.toContain(
    'Shepherd',
  )
})

it.each([
  ['callisto', 0],
  ['callisto', 1],
  ['callisto', 2],
  ['ganymede', 3],
] as const)('checks the Stormwatch tow, lift and new %s quote at engine %i', (targetId, level) => {
  const stretched = targetId === 'ganymede'
  const start = parked('jupiter', arrivalTime + 12_000, {
    height: stretched ? 3_000_000 : 360_000_000,
    fuel: stretched ? 11_000 : 12_000,
    over: [0, 0, 90],
  })
  if (stretched) {
    const { mu, radius } = system.bodies.find((body) => body.id === 'jupiter')!
    const speed = apsisSpeed(mu, radius + 3_000_000, radius + 300_000_000)
    start.ship.velocity = times(unit(start.ship.velocity), speed)
  }
  const c = cockpit(start, { level })
  const request = { program: 'transfer', targetId } as const
  const draft = c.quote(request)
  expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
  const full = cockpit({ ...start, ship: { ...start.ship, fuel: 18_000 } }, { level })
  expect(full.quote(request)).toMatchObject({ state: 'refused', needsFuel: true })

  const { port, ship, time } = afterService(c)
  const lift = planMeeting(system, port, ship, time, level, 'highOrbit')
  if (!lift.ok) throw new Error(lift.message)
  const { trip } = lift
  const released = createShip(port.bodyId, trip)
  released.fuel = ship.fuel - trip.fuel
  const high = cockpit({ time: trip.arrival, ship: released }, { level })
  expect(high.quote(request).state).toBe('ready')
  expect(transferAlternative(c.play.read(), targetId, draft)).toMatch(
    /Dock at Stormwatch.*Service ship → Quote high orbit.*Recheck/,
  )
})

it('keeps the full-tank warning on unsafe or incoming paths and close encounters with Io', () => {
  const c = cockpit(parked('jupiter', arrivalTime + 12_000, { height: 360_000_000, fuel: 12_000 }))
  const { flight, journal } = c.play.read()
  const { orbit, ship, primary } = flight
  const io = flight.sources.find(({ body }) => body.id === 'io')!
  const position = times(unit(io.frame.position), orbit.periapsis)
  const advice = (change: Partial<typeof flight>) =>
    transferAlternative({ flight: { ...flight, ...change }, journal }, 'callisto', {
      needsFuel: true,
      shortfallDeltaV: 2000,
    })
  const warning = ' · Even a full tank falls short of this estimate.'
  expect(advice({ ship: { ...ship, position } })).toBe(warning)
  expect(advice({ orbit: { ...orbit, apoapsis: null } })).toBe(warning)
  expect(advice({ orbit: { ...orbit, periapsis: primary.body.radius } })).toBe(warning)
  const crossing = { ...orbit, periapsis: primary.body.radius + 4_000_000, eccentricity: 0.7 }
  expect(advice({ orbit: crossing })).toBe(warning)
})

it('keeps navigation failures, in-place refills and depleted high orbits separate from a lift', () => {
  const { ship, time, journal } = stormwatchRecord('ordinary-release').voyage.snapshot
  const level = journal.upgrades.engine
  const low = cockpit({ ship, time }, { level }).flight()
  const advice = (flight: typeof low) =>
    transferAlternative({ flight, journal }, 'callisto', shortfall)
  expect(transferAlternative({ flight: low, journal }, 'callisto', {})).toBe('')
  expect(transferAlternative({ flight: low, journal }, 'callisto', { needsFuel: true })).toBe('')
  expect(advice({ ...low, orbit: { ...low.orbit, apoapsis: null } })).not.toContain('Stormwatch')
  const fuel = 1000
  const flight = cockpit({ ship: { ...ship, fuel }, time }, { level }).flight()
  expect(advice(flight)).toMatch(/Stormwatch.*Service ship → Quote high orbit/)
  const sandbox = { flight, journal: createProgression('sandbox', 1).journal }
  expect(transferAlternative(sandbox, 'callisto', shortfall)).toContain('Service → Refuel')
  const high = highOrbit(0).voyage.snapshot
  const depleted = cockpit({ ship: { ...high.ship, fuel }, time: high.time }, { level }).flight()
  expect(
    transferAlternative({ flight: depleted, journal }, 'callisto', {
      needsFuel: true,
      shortfallDeltaV: 9000,
    }),
  ).not.toContain('Stormwatch')
})

it.each(['ordinary-release', 'high-orbit'])(
  'responds to the actual Earth refusal from Stormwatch %s',
  (name) => {
    const record = stormwatchRecord(name)
    const { ship, time, journal } = record.voyage.snapshot
    const start = {
      ...situationAt(ship.frameId, ship, time, ship.fuel),
      level: journal.upgrades.engine,
    }
    const program = createTransfer({ program: 'transfer', targetId: 'earth' }, solarSystem().bodies)
    const result = finish(program.quote(start))
    expect(result).toMatchObject({ ok: false, needsFuel: true })
    if (result.ok) throw new Error('Expected an Earth refusal')
    start.tree.sample(time)
    const flight = telemetry(
      start.tree,
      {
        controls: zeroControls(),
        target: 'earth',
        warp: 1,
        paused: false,
        rails: false,
        nodes: [],
        trajectory: null,
      },
      ship,
    ).read(ship, time)
    const p = createProgression('sol', journal.seed, journal)
    const session = { flight, journal: p.journal }
    for (let attempt = 0; attempt < 2; attempt++) {
      p.advance(flight, 0)
      expect(p.journal.objective).toMatch(/Galaxy.*another star.*Sol/)
      const advice = transferAlternative(session, 'earth', result)
      expect(advice).toMatch(/Maps → Galaxy.*another star.*Sol.*500 kg each way/)
      expect(advice).not.toMatch(/refuel|Stormwatch|high orbit/)
    }
    expect(transferAlternative(session, 'earth', {})).toBe('')
    expect(transferAlternative(session, 'mars', {})).toBe('')
    expect(transferAlternative(session, 'saturn', {}).includes('Stormwatch')).toBe(
      name === 'ordinary-release',
    )
    const sandbox = { ...session, journal: createProgression('sandbox', 1).journal }
    expect(transferAlternative(sandbox, 'earth', result)).toContain('another star')

    // Low fuel also prevents escape from high orbit. In Sandbox only the
    // ordinary release needs a lift. The other ship can refuel in place.
    const low = cockpit(
      { ship: { ...ship, fuel: 1000 }, time },
      { level: sandbox.journal.upgrades.engine },
    )
    const draft = low.quote({ program: 'transfer', targetId: 'saturn' })
    expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
    const hint = transferAlternative(
      { flight: low.flight(), journal: sandbox.journal },
      'saturn',
      draft,
    )
    expect(hint).toContain(name === 'ordinary-release' ? 'dock at Stormwatch' : 'Service → Refuel')
  },
)

it('checks both fares and the fitted drive before offering Earth instead of another planet', () => {
  const { ship, time } = highOrbit(0).voyage.snapshot
  const { flight, journal } = cockpit({ ship, time }).play.read()
  const outfit = { payload: 'relay', finish: 'graphite' } as const
  const advice = (fuel: number, data = 0, resources = 0) =>
    transferAlternative(
      {
        flight: { ...flight, ship: { ...ship, fuel }, outfit, merit: 30 },
        journal: { ...journal, upgrades: { ...journal.upgrades, jump: 1 }, data, resources },
      },
      'venus',
      { needsFuel: true, shortfallDeltaV: 9000 },
    )
  expect(advice(640)).toMatch(/Earth instead.*Galaxy.*another star.*Sol.*320 kg each way/)
  expect(advice(639.99)).toMatch(/two jumps.*Stormwatch/)
  expect(advice(639.99)).not.toMatch(/back to Sol|high orbit|Callisto/)
  expect(advice(320, 4, 2)).toMatch(/Earth instead.*Jump drive 2.*back to Sol/)
  expect(advice(320, 4, 1)).not.toContain('Jump drive 2')
  expect(advice(319.99, 4, 2)).not.toContain('Jump drive 2')
})

it('checks which moon can still fund the first drive without offering an unpriced detour', () => {
  const { ship, time } = highOrbit(0).voyage.snapshot
  const { flight, journal } = cockpit({ ship, time }).play.read()
  const discoveries = [{ bodyId: 'callisto', time, name: 'Callisto', first: true as const }]
  const partial = { ...journal, discoveries }
  const advice = (data: number, sampled: string[]) =>
    transferAlternative({ flight, journal: { ...partial, data, sampled } }, 'mars', shortfall)
  expect(advice(2, [])).toMatch(/Callisto.*Collect dust/)
  expect(advice(2, [])).not.toContain('Scan')
  expect(advice(1, [])).toMatch(/Ganymede.*two fares.*Scan and collect dust/)
  expect(advice(0, ['callisto'])).toContain('Ganymede')
  expect(advice(0, ['callisto', 'ganymede'])).toContain('earlier checkpoint')
  expect(transferAlternative({ flight, journal }, 'mars', { needsFuel: true })).toBe('')
  expect(transferAlternative({ flight, journal }, 'callisto', shortfall)).not.toContain('Callisto')
  const inbound = { ...flight, orbit: { ...flight.orbit, apoapsis: null } }
  expect(transferAlternative({ flight: inbound, journal }, 'mars', shortfall)).toBe('')
})

it('uses each fitted fare, local survey and station only while it can help after refusal', () => {
  const { flight, journal } = pilot(0, 0, 1139.31)
  const sources = situationAt('earth', flight.ship, 100).tree.sources
  const at = (id: string, fuel = flight.ship.fuel) => {
    const primary = sources.find((s) => s.body.id === id)!
    const r = primary.body.radius + (id === 'saturn' ? 290e6 : 386_000)
    const orbit = { ...flight.orbit, periapsis: r, apoapsis: r + 20e6 }
    return { ...flight, primary, sources, orbit, ship: { ...flight.ship, frameId: id, fuel } }
  }
  const fresh = { ...journal, mode: 'sol' as const }
  const venus = at('venus')
  const exchange = {
    ...fresh,
    upgrades: { ...fresh.upgrades, engine: 1 },
    discoveries: [{ bodyId: 'venus', name: 'Venus', time: 0, first: true }],
    sampled: ['venus'],
    data: 1,
    resources: 1,
  }
  const weak = {
    ...venus,
    orbit: { ...venus.orbit, apoapsis: 0.55 * venus.primary.soi },
  }
  expect(transferAlternative({ flight: weak, journal: exchange }, 'earth', shortfall)).toContain(
    'Check the course',
  )
  expect(transferAlternative({ flight: venus, journal: exchange }, 'earth', shortfall)).toContain(
    'Trade for a jump drive',
  )
  const advice = (fuel: number) =>
    transferAlternative(
      {
        journal: pilot(2).journal,
        flight: {
          ...at('venus', fuel),
          outfit: { payload: 'relay', finish: 'graphite' },
          merit: 30,
        },
      },
      'earth',
      shortfall,
    )
  expect(advice(320)).toMatch(/back to Sol.*160 kg each way/)
  expect(advice(319.99)).not.toContain('back to Sol')
  expect(transferAlternative({ flight: venus, journal: fresh }, 'earth', shortfall)).toMatch(
    /Scan Venus.*dust.*periapsis/,
  )
  expect(
    transferAlternative(
      { flight: venus, journal: { ...fresh, data: 2, resources: 1 } },
      'earth',
      shortfall,
    ),
  ).toContain('Jump drive 1')
  expect(transferAlternative({ flight: at('mars'), journal: fresh }, 'earth', shortfall)).toContain(
    'Aster Vale',
  )
  expect(
    transferAlternative({ flight: at('mars', 12_000), journal: fresh }, 'earth', shortfall),
  ).toContain('Aster Vale')
  for (const fuel of [17_900, 17_901]) {
    const stop = transferAlternative({ flight: at('mars', fuel), journal: fresh }, 'earth', {
      needsFuel: true,
      shortfallDeltaV: 1,
    })
    expect(stop.includes('Aster Vale')).toBe(fuel === 17_900)
  }
  const saturn = at('saturn', 17_953)
  expect(transferAlternative({ flight: saturn, journal: fresh }, 'earth', shortfall)).toContain(
    'Jupiter',
  )
  const sandbox = { flight: venus, journal: createProgression('sandbox', 1).journal }
  expect(transferAlternative(sandbox, 'earth', shortfall)).toContain('Service → Refuel')
  expect(transferAlternative(sandbox, 'earth', {})).toBe('')
})

it('warns about a tight two-fare reserve only at unserviced Sol destinations', () => {
  const { flight, journal } = pilot(0)
  const sources = situationAt('earth', flight.ship, 100).tree.sources
  const sol = { flight: { ...flight, sources }, journal: { ...journal, mode: 'sol' as const } }
  const check = (kg: number, id = 'venus') => transferReserve(sol, kg, { destination: id })
  expect(check(1100)).toEqual({
    confirm: false,
    warning: expect.stringMatching(/No station at Venus.*two jumps.*500 kg/),
  })
  expect(check(1100, 'mars').warning).toBe('')
  expect(check(1500).warning).toBe('')
  expect(check(999.99).warning).toContain('one jump only')
  expect(check(499.99)).toMatchObject({
    confirm: true,
    warning: expect.stringContaining('stranded'),
  })
  const sandbox = { ...sol, journal: createProgression('sandbox', 1).journal }
  expect(transferReserve(sandbox, 400, { destination: 'venus' }).warning).toBe('')
})

it('compares transfer margins with the real fare, even before buying a drive', () => {
  const { flight, journal } = pilot(0)
  expect(transferReserve({ flight, journal }, 499.99)).toMatchObject({
    confirm: true,
    warning: expect.stringMatching(/stranded.*basic drive.*500 kg/),
  })
  const outfit = { payload: 'relay', finish: 'graphite' } as const
  const fitted = { flight: { ...flight, outfit, merit: 30 }, journal: pilot(2).journal }
  expect(transferReserve(fitted, 159.99).confirm).toBe(true)
  expect(transferReserve(fitted, 160)).toEqual({
    confirm: false,
    warning: expect.stringMatching(/one jump only.*Your drive.*160 kg/),
  })
  expect(transferReserve(fitted, 320)).toEqual({ confirm: false, warning: '' })
})

it('never sends a full ship or a just-released Stormwatch pilot back for the same fuel', () => {
  expect(transferReserve(pilot(1), 0).warning).not.toContain('Before leaving')
  expect(transferReserve(pilot(1, 0, 17_990), 0).warning).not.toContain('Before leaving')
  expect(transferReserve(pilot(1, 0, 17_900), 0).warning).toContain('Meridian')
  const { flight, journal } = pilot(1, 3, 17_500)
  const primary = { ...flight.primary, body: { ...flight.primary.body, id: 'jupiter' } }
  const released = { flight: { ...flight, primary }, journal }
  expect(transferReserve(released, 0)).toMatchObject({
    confirm: true,
    warning: expect.stringContaining('stranded'),
  })
  expect(transferReserve(released, 0).warning).not.toContain('Stormwatch')
  expect(transferReserve(released, 0, { destination: 'saturn', underway: true }).warning).toContain(
    'Shepherd',
  )
  for (const fuel of [17_499.9996, 17_490, 17_401, 17_400]) {
    const departure = { ...released.flight, ship: { ...flight.ship, fuel } }
    const { warning, confirm } = transferReserve({ journal, flight: departure }, 0)
    expect(confirm).toBe(true)
    expect(warning.includes('Stormwatch')).toBe(fuel <= 17_400)
  }
})

it('suggests a lunar fuel stop before departure and gives Sandbox its own service path', () => {
  const { journal, flight } = pilot(0, 0, 3907)
  const primary = { ...flight.primary, body: { ...flight.primary.body, id: 'moon' } }
  const lunar = { ...flight, primary }
  const pilotAtMoon = { flight: lunar, journal: { ...journal, mode: 'sol' as const } }
  for (const kg of [0, 500, 1100]) {
    expect(transferReserve(pilotAtMoon, kg)).toEqual({
      confirm: kg < 500,
      warning: expect.stringMatching(/Before leaving.*Far Lantern.*Flights → Space stations/),
    })
    const arrival = transferReserve(pilotAtMoon, kg, { destination: 'earth', underway: true })
    expect(arrival.confirm).toBe(kg < 500)
    expect(arrival.warning).toMatch(/After capture.*Meridian.*Flights → Space stations/)
    expect(arrival.warning).not.toMatch(/Before leaving|Far Lantern/)
  }
  const sandbox = { flight: lunar, journal: { ...journal, mode: 'sandbox' as const } }
  expect(transferReserve(sandbox, 0)).toEqual({
    confirm: false,
    warning: expect.stringMatching(/Service → Refuel/),
  })
})
