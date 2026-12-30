import { afterEach, expect, it, vi } from 'vitest'
import * as departure from '../../src/autopilot/departure'
import { createProgression } from '../../src/game'
import { vec } from '../../src/physics/vectors'
import { createShip } from '../../src/ship'
import { transferAlternative } from '../../src/ui/jumpReserve'
import { cockpit } from './flight'
import { deltaVLeft, journey } from './transferFlight'

const { journal } = createProgression('sandbox', 1)
const level = journal.upgrades.engine
afterEach(() => vi.restoreAllMocks())

// Interrupt Leave Titan and Correct course to Callisto at 95% of their
// scheduled durations. Coast another 370,000 s in the second case. Replay
// the rounded flight states with just 100 kg (80.24 m/s) in the tank.
const titan = {
  frame: 'titan',
  targetId: 'saturn',
  time: 22_071_007.313,
  position: vec(1_968_849, -2_134_604, -642_503),
  velocity: vec(2769.21, 2533.598, -1976.184),
  reason: 'On course for high orbit around Saturn · too little fuel to lower it',
  first: 'Set the approach to Saturn',
}

it.each([
  titan,
  {
    frame: 'jupiter',
    targetId: 'callisto',
    time: 22_550_035.428,
    position: vec(1_200_316_844, -1_386_763_662, -22_208_055),
    velocity: vec(5928.104, 4104.899, 46.906),
    reason: 'Capturing at Callisto needs 480 m/s · 80 m/s left',
    first: 'Correct course to Callisto',
  },
])(
  'refuses an underfunded approach to $targetId and flies it after refuelling',
  { timeout: 30_000 },
  (start) => {
    const { frame, targetId, time, reason, first } = start
    const request = { program: 'transfer', targetId } as const
    const ship = createShip(frame, start)
    ship.fuel = 100
    const have = deltaVLeft(ship, level)
    const c = cockpit({ ship, time }, { level })
    const draft = c.quote(request)
    expect(draft).toMatchObject({ state: 'refused', reason, needsFuel: true })
    c.dispatch({ type: 'engage', request })
    expect(c.display().engaged).toBe(false)
    expect(ship.fuel).toBe(100)
    expect(transferAlternative({ flight: c.flight(), journal }, targetId, draft)).toContain(
      'Service → Refuel',
    )
    expect(transferAlternative(c.play.read(), targetId, draft)).not.toContain('Service → Refuel')

    ship.fuel = 18_000
    c.dispatch({ type: 'engage', request })
    expect(c.display().engaged).toBe(false)
    const trip = journey(c, targetId)
    expect(trip.quote.quote?.underway).toBe(true)
    expect(trip.burns[0]?.label).toBe(first)
    expect(trip.message).toMatch(/^In orbit/)
    expect(trip.clearance.get(targetId)).toBeGreaterThan(0)
    expect(trip.used).toBeLessThan(trip.quote.quote!.deltaV)
    // Saturn skipped the push entirely, so only the successful rehearsal
    // has a price. At Callisto keep the current ship's minimum with margins.
    const price = targetId === 'saturn' ? trip.quote.quote!.deltaV : 479.34
    expect(draft.shortfallDeltaV).toBeCloseTo(price - have, 2)
  },
)

it('coasts past Saturn periapsis without needing the detour or the refill', () => {
  const ship = createShip(titan.frame, titan)
  ship.fuel = 100
  const c = cockpit({ ship, time: titan.time }, { level })
  const until = titan.time + 320_000
  for (let i = 0; i < 10_000 && c.now() < until; i++) {
    if (i % 600 === 0) c.dispatch({ type: 'warp', factor: 10_000 })
    c.step()
  }
  expect(c.now()).toBeGreaterThanOrEqual(until)
  expect(ship.frameId).toBe('saturn')
  expect(ship.fuel).toBe(100)
  const { orbit, primary } = c.flight()
  expect(orbit.periapsis - primary.body.radius).toBeGreaterThan(20_000_000)
  expect(orbit.apoapsis).toBeLessThan(primary.soi / 2)
})

it('prices only the course correction until the ship can afford it', () => {
  // A prograde pass 35,500 s before Callisto overtakes the ship by 1,660 m/s.
  const ship = createShip('jupiter', {
    position: vec(1_856_887_113, 69_637_887, 26_830_204),
    velocity: vec(222.966, 6642.708, 219.759),
  })
  const request = { program: 'transfer', targetId: 'callisto' } as const
  ship.fuel = 100
  const c = cockpit({ ship, time: 3e7 - 35_500 }, { level })
  const correction = c.quote(request)
  expect(correction).toMatchObject({
    state: 'refused',
    reason: 'Correcting course to Callisto needs 92 m/s · 80 m/s left',
    needsFuel: true,
    shortfallDeltaV: expect.closeTo(11.49, 2),
  })
  expect(transferAlternative({ flight: c.flight(), journal }, 'callisto', correction)).toContain(
    'Service → Refuel',
  )

  ship.fuel = 115
  expect(c.quote(request)).toMatchObject({
    state: 'refused',
    reason: 'Capturing at Callisto needs 755 m/s · 92 m/s left',
    needsFuel: true,
    shortfallDeltaV: expect.closeTo(662.25, 2),
  })
})

it('checks a retrograde pass without searching for a new departure twice', () => {
  // Opposing Callisto one hour before a 2,100 km miss. The full tank
  // covers the 137 m/s correction but cannot brake at this relative speed.
  const ship = createShip('jupiter', {
    position: vec(1_840_998_624, 333_614_218, 35_235_957),
    velocity: vec(1459.548, -8128.396, -245.999),
  })
  ship.fuel = 100
  const c = cockpit({ ship, time: 3e7 - 3600 }, { level })
  const search = vi.spyOn(departure, 'searchDeparture')
  const draft = c.quote({ program: 'transfer', targetId: 'callisto' })
  expect(search).toHaveBeenCalledTimes(1)
  expect(draft.reason).toBe(
    'Correcting course to Callisto needs 163 m/s · 80 m/s left · No capture found with a full tank',
  )
  expect(draft.shortfallDeltaV).toBeUndefined()
  expect(transferAlternative({ flight: c.flight(), journal }, 'callisto', draft)).toBe('')
})

it('still flies a cheaper departure before a lunar pass', { timeout: 30_000 }, () => {
  // Eight days before a pass 40,000 km Earthward of the Moon. The
  // incoming correction costs 63 m/s, a fresh departure only 43 m/s.
  const ship = createShip('earth', {
    position: vec(-206_415_843, 228_504_345, 3_996_213),
    velocity: vec(-220.314, -656.973, 50.418),
  })
  ship.fuel = 290
  const c = cockpit({ ship, time: 3e7 - 8 * 86_400 }, { level })
  const budget = deltaVLeft(ship, level)
  const trip = journey(c, 'moon')
  expect(trip.quote.quote?.underway).toBe(false)
  expect(trip.burns[0]?.label).toBe('Leave Earth')
  expect(trip.message).toMatch(/^In orbit .* at Moon$/)
  expect(trip.used).toBeLessThan(budget)
})
