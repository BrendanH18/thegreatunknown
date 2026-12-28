import { describe, expect, it } from 'vitest'
import { cockpit } from '../../tests/autopilot/flight'
import { deltaVLeft, journey, split } from '../../tests/autopilot/transferFlight'
import type { QuoteResult, Situation, State } from '../core/contracts'
import { arrive } from '../flight/arrival'
import { apsisSpeed, conic, kepler } from '../physics/kepler'
import { add, norm, times, unit, vec } from '../physics/vectors'
import { engineExhaust } from '../ship/burn'
import { transferReserve } from '../ui/jumpReserve'
import { solarSystem } from '../universe'
import { available, reserve } from './arrival'
import {
  altitudes,
  finish,
  fly,
  situationAt,
  terrain,
  translunar,
  type Faults,
  type Outcome,
} from './arrival.fixture'
import { climbTime } from './arrivalPath'
import { bodyState, parkingRadius, sourceOf } from './orbits'
import { createTransfer, underway } from './transfer'

const day = 86_400
const { bodies } = solarSystem()
const earth = bodies.find(({ id }) => id === 'earth')!
const opening = arrive(earth, false)
const start = situationAt('earth', opening.ship, opening.time)
const flyTo = (targetId: string) => createTransfer({ program: 'transfer', targetId }, bodies)

function reason(result: QuoteResult) {
  return result.ok ? 'ready' : result.reason
}

function quoted(result: QuoteResult) {
  if (!result.ok) throw new Error(result.reason)
  return result.quote
}

/** Quote, then fly the whole program as the flight computer would. */
function travel(from: Situation, targetId: string, faults?: Faults) {
  const program = flyTo(targetId)
  const quote = quoted(finish(program.quote(from)))
  return { quote, flight: fly((situation) => program.next(situation), from, faults) }
}

const total = ({ burns }: Outcome) => burns.reduce((sum, { deltaV }) => sum + deltaV, 0)

function parked(id: string, time: number, fuel = 18_000) {
  const source = sourceOf(start.tree, id)
  const r = parkingRadius(source, terrain)!
  const speed = Math.sqrt(source.body.mu / r)
  const state: State = { position: vec(r), velocity: vec(0, speed * 0.98, speed * 0.199) }
  return situationAt(id, state, time, fuel)
}

describe('refusals', () => {
  it.each([
    ['io', 'Fly to Jupiter first'],
    ['sun', 'Sun is not a destination'],
    ['earth', 'Already orbiting Earth · choose an orbit change instead'],
    ['nowhere', 'Unknown destination'],
  ])('says why %s is not available', (id, text) => {
    expect(reason(finish(flyTo(id).quote(start)))).toBe(text)
    expect(finish(flyTo(id).next(start))).toEqual({ kind: 'stop', reason: text })
  })

  it('names the parent first from a moon, and finds no orbit at a tiny one', () => {
    expect(reason(finish(flyTo('mars').quote(parked('moon', 3e7))))).toBe('Fly to Earth first')
    expect(reason(finish(flyTo('phobos').quote(parked('mars', 3e7))))).toBe(
      'No stable orbit at Phobos',
    )
    expect(flyTo('moon').title).toBe('Fly to Moon')
  })

  it('leaves the ground and low hops to the programs that fly them', () => {
    const { tree } = start
    const { radius } = sourceOf(tree, 'moon').body
    const hover = situationAt('moon', { position: vec(radius + 5e3), velocity: vec(1, 2) }, 3e7)
    expect(reason(finish(flyTo('moon').quote(hover)))).toBe(
      'Too low at Moon · climb to orbit first',
    )
    const landed = { ...hover, ship: { ...hover.ship, landed: true } }
    expect(reason(finish(flyTo('earth').quote(landed)))).toBe('Take off first')
  })

  it('gives both numbers when the tank is too small', () => {
    const low = situationAt('earth', opening.ship, opening.time, 5000)
    const text = reason(finish(flyTo('moon').quote(low)))
    expect(text).toMatch(/^\D+[\d,]+ m\/s · [\d,]+/)
    expect(finish(flyTo('moon').next(low))).toEqual({ kind: 'stop', reason: text })
  })
})

describe('whole flights', () => {
  it('goes from the opening orbit to the Moon and back to Earth', () => {
    const out = travel(start, 'moon')
    expect(out.flight.end.kind).toBe('done')
    expect(out.quote.summary).toMatch(/^Orbit at about 10\d km · \d days after departure$/)
    expect(out.quote.legs.map(({ label }) => label)).toEqual([
      'Leave Earth',
      'Capture at Moon',
      'Corrections',
      'Steering reserve',
    ])
    const sum = out.quote.legs.reduce((all, { deltaV }) => all + deltaV, 0)
    expect(out.quote.deltaV).toBeCloseTo(sum, 6)
    expect(out.quote.deltaV).toBeLessThan(4100)
    // Flown for less than quoted, and by the same departure.
    expect(total(out.flight)).toBeLessThan(out.quote.deltaV)
    expect(out.quote.deltaV - total(out.flight)).toBeLessThan(120)
    expect(Math.abs(out.flight.burns[0]!.time - out.quote.legs[0]!.time!)).toBeLessThan(60)
    expect(Math.abs(out.flight.situation.time - out.quote.arrival)).toBeLessThan(2 * 3600)
    const moon = altitudes(out.flight.situation)
    expect(moon.periapsis).toBeGreaterThan(100)
    expect(moon.apoapsis).toBeLessThan(112)
    expect(out.flight.lowest.get('earth')).toBeGreaterThan(1)
    expect(out.flight.lowest.get('moon')).toBeGreaterThan(1)

    // What is left cannot make a low circle at home. It buys an ellipse.
    const back = travel(out.flight.situation, 'earth')
    expect(back.flight.end.kind).toBe('done')
    expect(back.quote.summary).toMatch(/^Orbit about 382 × [\d,–]+ km · \d days after departure$/)
    expect(back.quote.fuelAfter).toBeCloseTo(1100, 4)
    expect(back.flight.situation.ship.fuel).toBeGreaterThanOrEqual(back.quote.fuelAfter!)
    expect(total(back.flight)).toBeLessThan(back.quote.deltaV)
    const home = altitudes(back.flight.situation)
    expect(home.periapsis).toBeGreaterThan(360)
    expect(home.apoapsis).toBeGreaterThan(2000)
    expect(home.apoapsis).toBeLessThan(40_000)
    expect(available(back.flight.situation)).toBeGreaterThan(reserve - 2)
    expect(back.flight.lowest.get('earth')).toBeGreaterThan(1)
  })

  it('prices the way down to a planet by the orbit it really arrives on', () => {
    const { quote, flight } = travel(parked('moon', 2.3e7), 'earth')
    expect(flight.end.kind).toBe('done')
    const brake = flight.burns.at(-1)!
    expect(brake.label).toBe('Capture at Earth')
    expect(Math.abs(quote.legs.at(-3)!.deltaV - brake.deltaV)).toBeLessThan(40)
    expect(altitudes(flight.situation).apoapsis).toBeLessThan(420)
    // Out of the Moon's sphere, and then on until its pull no longer bends the
    // path, before the approach to Earth is aimed.
    const away = flight.legs.filter((label) => label === 'Coast away from Moon')
    expect(away).toHaveLength(2)
  })

  it('goes to Mars through three frames', () => {
    const { quote, flight } = travel(start, 'mars')
    expect(flight.end.kind).toBe('done')
    expect([...flight.lowest.keys()]).toEqual(['earth', 'sun', 'mars'])
    expect(total(flight)).toBeLessThan(quote.deltaV)
    expect(altitudes(flight.situation).periapsis).toBeGreaterThan(195)
    expect(flight.lowest.get('mars')).toBeGreaterThan(1)
  })

  it.each([
    [18_000, 1100],
    [15_500, 500],
    [14_000, 0],
  ])('keeps as much onward fuel as a safe Mars capture allows from %i kg', (fuel, goal) => {
    const from = { ...start, ship: { ...start.ship, fuel } }
    const { quote, flight } = travel(from, 'mars')
    expect(quote.fuelAfter).toBe(goal)
    expect(quote.summary.includes('may use all fuel')).toBe(goal === 0)
    expect(flight.end.kind).toBe('done')
    expect(flight.situation.ship.fuel).toBeGreaterThan(goal)
    expect(flight.situation.ship.fuel).toBeLessThan(goal + 100)
    expect(total(flight)).toBeLessThan(quote.deltaV)
    const orbit = altitudes(flight.situation)
    expect(orbit.periapsis).toBeGreaterThan(195)
    expect(orbit.apoapsis).toBeLessThan(50_000)
  })

  it('crosses between moons, with rough burns and coasts cut short', () => {
    const { flight } = travel(parked('europa', 3e7), 'ganymede', {
      miss: (burn, velocity) => add(velocity, vec(4, -3, 2), burn ? 0 : 1),
      patience: 20_000,
    })
    expect(flight.end.kind).toBe('done')
    expect(flight.burns[0]!.label).toBe('Leave Europa')
    expect(flight.burns.at(-1)!.label).toBe('Capture at Ganymede')
    const pushes = flight.burns.slice(1, -1)
    expect(pushes.length).toBeGreaterThan(0)
    for (const { deltaV } of pushes) expect(deltaV).toBeLessThan(60)
    expect(flight.legs).toContain('Coast away from Europa')
    expect(altitudes(flight.situation).apoapsis).toBeLessThan(200)
  })
})

describe('solar coast after reopening', { timeout: 60_000 }, () => {
  it.each([
    { targetId: 'mars', fuel: 12_900 },
    { targetId: 'venus', fuel: 10_500 },
  ])('can still capture at $targetId from $fuel kg at Earth', ({ targetId, fuel }) => {
    const request = { program: 'transfer', targetId } as const
    const direct = cockpit()
    direct.ship.fuel = fuel
    const departure = direct.engage(request).quote!
    expect(departure.underway).toBe(false)
    expect(departure.summary).toContain('may use all fuel')
    const until = (reached: () => boolean) => {
      for (let i = 0; i < 200_000 && direct.display().engaged && !reached(); i++) direct.step()
      expect(reached(), direct.last()).toBe(true)
    }
    // The save carries no program, planned correction or departure estimate.
    const reopen = () => cockpit({ ship: structuredClone(direct.ship), time: direct.now() })
    const coasting = () => direct.ship.frameId === 'sun' && direct.display().phase === 'coasting'
    until(coasting)
    const early = reopen()
    until(() => direct.display().phase === 'burning')
    expect(direct.display().label).toContain('Correct course')
    until(coasting)
    const corrected = reopen()
    expect(corrected.ship.fuel).toBeLessThan(early.ship.fuel)
    until(() => !direct.display().engaged)
    expect(direct.last()).toMatch(/^In orbit/)
    expect(direct.ship.frameId).toBe(targetId)
    expect(direct.ship.fuel).toBeCloseTo(32, 0)

    for (const pilot of [early, corrected]) {
      const budget = deltaVLeft(pilot.ship)
      const draft = pilot.quote(request)
      expect(draft.reason).toBe('')
      const quote = draft.quote!
      expect(quote).toMatchObject({ underway: true, fuelAfter: 0, captureRisk: true })
      expect(quote.summary).toMatch(/^Capture at risk.*may fly past.*may use all fuel/)
      expect(quote.summary).not.toMatch(/×|departure/)
      const risk = transferReserve(pilot.play.read(), quote.fuelAfter!, {
        destination: targetId,
        underway: true,
        captureRisk: true,
      })
      expect(risk.confirm).toBe(true)
      expect(risk.warning).toContain('miss orbit and be stranded')
      if (targetId === 'mars') expect(risk.warning).toContain('If you reach orbit')
      expect(quote.legs.map(({ label }) => label)).toEqual([
        'Capture at ' + direct.flight().primary.body.name,
        'Corrections',
        'Steering reserve',
      ])
      expect(quote.legs[2]!.deltaV).toBe(reserve)
      expect(quote.deltaV).toBeCloseTo(budget, 6)
      if (pilot === corrected) {
        // Even a fraction of a metre per second left for corrections counts
        // towards the total. It cannot also be quoted as fuel after capture.
        const last = cockpit({ ship: structuredClone(pilot.ship), time: pilot.now() })
        const speed = quote.legs[0]!.deltaV + reserve + 0.4
        last.ship.fuel = last.ship.dryMass * Math.expm1(speed / engineExhaust(0))
        const tight = last.quote(request).quote!
        expect(tight.fuelAfter).toBe(0)
        expect(tight.deltaV).toBeCloseTo(deltaVLeft(last.ship), 6)
      }

      const trip = journey(pilot, targetId)
      expect(quote.legs[1]!.deltaV).toBeGreaterThan(split(trip.burns).corrections)
      expect(trip.message).toMatch(/^In orbit/)
      expect(pilot.ship.frameId).toBe(targetId)
      expect(trip.clearance.get(targetId)).toBeGreaterThan(0)
      expect(trip.used).toBeLessThan(budget)
      expect(pilot.ship.fuel).toBeCloseTo(direct.ship.fuel, 1)
      const { orbit, primary } = pilot.flight()
      expect(orbit.apoapsis!).toBeLessThan(0.5 * primary.soi)
      expect(Math.abs(orbit.apoapsis! / direct.flight().orbit.apoapsis! - 1)).toBeLessThan(0.01)
      expect(orbit.periapsis / direct.flight().orbit.periapsis).toBeCloseTo(1, 2)
    }
  })

  it('still requires the departure allowance and enough for the push, braking and steering', () => {
    const request = { program: 'transfer', targetId: 'mars' } as const
    const c = cockpit()
    c.ship.fuel = 12_800
    expect(c.quote(request)).toMatchObject({ state: 'refused', needsFuel: true })
    c.ship.fuel = 12_900
    c.engage(request)
    for (let i = 0; i < 200_000 && c.ship.frameId !== 'sun'; i++) c.step()
    expect(c.ship.frameId).toBe('sun')
    const low = cockpit({ ship: structuredClone(c.ship), time: c.now() })
    // About 15 m/s left for a 20 m/s correction after steering and minimum braking.
    low.ship.fuel -= 90
    const fuel = low.ship.fuel
    expect(low.quote(request)).toMatchObject({ state: 'refused', needsFuel: true })
    low.dispatch({ type: 'engage', request })
    expect(low.display().engaged).toBe(false)
    expect(low.ship.fuel).toBe(fuel)
  })
})

describe('closed loop', () => {
  it('keeps the plan of its quote, and looks again after a manoeuvre', () => {
    const program = flyTo('moon')
    const { legs } = quoted(finish(program.quote(start)))
    let slices = 0
    const work = program.next(start)
    let step = work.next()
    for (; !step.done; step = work.next()) slices++
    expect(slices).toBeLessThan(10)
    const leg = step.value
    expect(leg.kind).toBe('coast')
    if (leg.kind !== 'coast') return
    expect(leg.until).toBeLessThan(legs[0]!.time!)
    expect(legs[0]!.time! - leg.until).toBeLessThan(600)
    // A different orbit needs a new search, and gets a different departure.
    const raised = {
      ...start,
      ship: { ...start.ship, velocity: times(start.ship.velocity, 1.04) },
    }
    const again = finish(program.next(raised))
    expect(again.kind).toBe('coast')
    expect(again.kind === 'coast' && again.until).not.toBe(leg.until)
  })

  // Each shift along the orbit costs a complete new departure search.
  function departureAfterShifts(shifts: number) {
    const program = flyTo('moon')
    let now = start
    for (let i = 0; i < 5; i++) {
      const leg = finish(program.next(now))
      if (leg.kind !== 'coast') return { leg, coasts: i }
      const spare = i < shifts ? 30 : 0
      const state = kepler(now.ship, earth.mu, leg.until + spare - now.time)
      now = { ...now, time: leg.until, ship: { ...now.ship, ...state } }
    }
    throw new Error('Never left')
  }

  it('flies the departure that its last search found', () => {
    expect(departureAfterShifts(2)).toMatchObject({
      leg: { kind: 'burn', label: 'Leave Earth' },
      coasts: 3,
    })
  })

  it('stops if the orbit changes again after the last departure search', () => {
    expect(departureAfterShifts(3).leg).toEqual({
      kind: 'stop',
      reason: 'No usable departure for Moon',
    })
  })

  it('takes up an interrupted flight without a new departure', () => {
    const { state, time } = translunar(21_074_220 + 6 * day, 3.5 * day)
    const speed = unit(state.velocity)
    const missing = { ...state, velocity: add(state.velocity, speed, -60) }
    const { mu } = earth
    for (const begin of [state, missing]) {
      const half = situationAt('earth', kepler(begin, mu, 1.2 * day), time + 1.2 * day, 5884)
      const { quote, flight } = travel(half, 'moon')
      expect(quote.summary).toMatch(/^Orbit at about 10\d km · in \d+ (h|days)$/)
      const labels = ['Capture at Moon', 'Corrections', 'Steering reserve']
      expect(quote.legs.map(({ label }) => label)).toEqual(labels)
      expect(flight.end.kind).toBe('done')
      expect(flight.burns).toHaveLength(2)
      expect(total(flight)).toBeLessThan(quote.deltaV)
    }
  })

  it('takes up a flight that is still leaving, and one that has arrived', () => {
    // Outbound from the Moon, backwards along its motion and so down to Earth.
    const { tree, time } = start
    const moon = sourceOf(tree, 'moon')
    const { mu } = moon.body
    const r = parkingRadius(moon, terrain)!
    const back = times(unit(bodyState(tree, 'moon', 'earth', time).velocity), -1)
    const side = unit(vec(-back.y, back.x, 0))
    const speed = Math.sqrt((2 * mu) / r + 850 ** 2)
    const { eccentricity } = conic({ position: vec(r), velocity: vec(0, speed) }, mu)
    const angle = Math.acos(-1 / eccentricity)
    const low = add(times(back, Math.cos(angle)), side, -Math.sin(angle))
    const ahead = add(times(back, Math.sin(angle)), side, Math.cos(angle))
    const state = kepler({ position: times(low, r), velocity: times(ahead, speed) }, mu, 3000)
    // The burn fits at 300 kg, but the required correction allowance does not.
    const lowFuel = situationAt('moon', state, time, 300)
    expect(finish(flyTo('earth').quote(lowFuel))).toEqual({
      ok: false,
      reason: 'Setting the approach to Earth needs 295 m/s · 215 m/s left',
      needsFuel: true,
      shortfallDeltaV: expect.closeTo(79.6, 1),
    })
    const { quote, flight } = travel(situationAt('moon', state, time, 12_000), 'earth')
    expect(quote.underway).toBe(true)
    expect(quote.legs.map(({ label }) => label)).toEqual([
      'Set the approach to Earth',
      'Capture at Earth',
      'Corrections',
      'Steering reserve',
    ])
    expect(total(flight)).toBeLessThan(quote.deltaV)
    expect(flight.legs[0]).toBe('Coast away from Moon')
    expect(flight.end.kind).toBe('done')
    expect(altitudes(flight.situation).apoapsis).toBeLessThan(450)

    const { body, soi } = sourceOf(tree, 'mars')
    const pass = { position: vec(3.6e6), velocity: vec(0, Math.sqrt((2 * body.mu) / 3.6e6 + 9e6)) }
    const entry = kepler(pass, body.mu, -climbTime(pass, body.mu, 0.9 * soi)!)
    const last = travel(situationAt('mars', entry, time, 12_000), 'mars')
    expect(last.quote.legs.at(-3)!.label).toBe('Capture at Mars')
    expect(last.flight.end.kind).toBe('done')
    expect(total(last.flight)).toBeLessThan(last.quote.deltaV)
  })

  it('warns when a correction could make the last jump fare unsafe to keep', () => {
    const mars = sourceOf(start.tree, 'mars')
    const { mu } = mars.body
    const r = parkingRadius(mars, terrain)!
    const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + 3000 ** 2)) }
    const inbound = (fuel: number) => situationAt('mars', kepler(pass, mu, -3600), 3e7, fuel)
    // Both ships can keep a fare on the ideal approach. Only the second
    // can still do so after a 50 m/s correction without escaping Mars.
    for (const fuel of [2050, 2100]) {
      const from = inbound(fuel)
      const { quote, flight } = travel(from, 'mars')
      expect(flight.end.kind).toBe('done')
      expect(flight.situation.ship.fuel).toBeGreaterThan(500)
      const margin = quote.legs.find(({ label }) => label === 'Corrections')!.deltaV
      expect(margin).toBeCloseTo(50, 1)
      const after = from.ship.dryMass * Math.expm1((available(from) - margin) / engineExhaust(0))
      const program = flyTo('mars')
      const corrected = fly((s) => program.next(s), inbound(after))
      expect(corrected.end.kind).toBe('done')
      expect(corrected.situation.ship.fuel).toBeGreaterThan(quote.fuelAfter!)
      expect(corrected.situation.ship.fuel < 500).toBe(fuel === 2050)
      expect(quote.fuelAfter! < 500).toBe(fuel === 2050)
      if (fuel === 2050) expect(quote.summary).toMatch(/High point uncertain.*may cost a jump/)
      else expect(quote.summary).toMatch(/^Orbit about .* × .*–.* km/)
    }
    // Do not refuse a last chance to capture when the full contingency
    // no longer fits, or offer one when even the minimum burn cannot fit.
    const last = travel(inbound(1400), 'mars')
    expect(last.flight.end.kind).toBe('done')
    expect(last.quote.fuelAfter).toBeLessThan(1)
    expect(last.quote.summary).toMatch(/Capture at risk.*may use all fuel/)
    expect(last.quote.deltaV).toBeLessThanOrEqual(available(inbound(1400)))
    expect(reason(finish(flyTo('mars').quote(inbound(1300))))).toMatch(/Staying at Mars needs/)
  })

  it('covers a late capture followed by a trim that would be skipped with less fuel', () => {
    const r = parkingRadius(sourceOf(start.tree, 'earth'), terrain)!
    const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * earth.mu) / r + 400 ** 2)) }
    const late = situationAt('earth', kepler(pass, earth.mu, 60), 3e7, 10_000)
    const { flight, quote } = travel(late, 'earth')
    expect(flight.end.kind).toBe('done')
    expect(quote.legs.map(({ label }) => label)).toEqual([
      'Late capture at Earth',
      'Circularize at Earth',
      'Steering reserve',
    ])
    expect(quote.arrival).toBeCloseTo(flight.situation.time, 1)
    expect(quote.deltaV).toBeCloseTo(total(flight) + reserve, 5)
    expect(quote.fuelAfter).toBeLessThan(flight.situation.ship.fuel)
  })

  it('prices a late capture by the burns that it really takes', () => {
    const { body, soi } = sourceOf(start.tree, 'moon')
    const { mu, radius } = body
    const r = radius + 1e5
    const pass = { position: vec(r), velocity: vec(0, Math.sqrt((2 * mu) / r + 1e6)) }
    // Closed on paper, but it leaves the Moon before it could come back around.
    const loose = { position: vec(r), velocity: vec(0, apsisSpeed(mu, r, 1.5 * soi)) }
    // Before periapsis, and past it on the way out again.
    for (const [path, seconds] of [
      [pass, -1200],
      [pass, 600],
      [pass, 1800],
      [loose, 4000],
    ] as const) {
      const { quote, flight } = travel(
        situationAt('moon', kepler(path, mu, seconds), 3e7, 12_000),
        'moon',
      )
      expect(flight.end.kind).toBe('done')
      expect(flight.legs.join()).not.toContain('Earth')
      expect(quote.legs.slice(0, -2).map(({ label }) => label)).toEqual(
        flight.burns.map(({ label }) => label),
      )
      // The margins come last, after everything that has a time.
      expect(quote.legs.map(({ time }) => time === null).slice(-3)).toEqual([false, true, true])
      expect(quote.summary).toMatch(seconds < 0 ? / · in 20 min$/ : / · in \d+ (min|h)$/)
      expect(total(flight)).toBeLessThan(quote.deltaV)
      expect(total(flight)).toBeGreaterThan(quote.deltaV - 80)
      expect(Math.abs(flight.situation.time - quote.arrival)).toBeLessThan(300)
    }
  })

  it('plans again when the departure burn falls short', () => {
    const slow = (burn: number, velocity: { x: number; y: number; z: number }) =>
      burn ? velocity : times(velocity, 0.8)
    const { flight } = travel(parked('titania', 3e7), 'oberon', { miss: slow })
    expect(flight.burns.filter(({ label }) => label === 'Leave Titania')).toHaveLength(2)
    expect(flight.end.kind).toBe('done')
  })

  it('coasts past another moon when that is safe, and otherwise hands back', () => {
    const { tree, time } = start
    const europa = sourceOf(tree, 'europa')
    const { mu, radius } = europa.body
    const past = (periapsis: number) => {
      const low = {
        position: vec(periapsis),
        velocity: vec(0, Math.sqrt((2 * mu) / periapsis + 4e6)),
      }
      return situationAt('europa', kepler(low, mu, -2500), time)
    }
    // Under way from Io to Ganymede, then in a sphere that it did not aim for.
    const onTheWay = () => {
      const program = flyTo('ganymede')
      let last: Situation | null = null
      const leaving = parked('io', time)
      fly(function* (situation) {
        const leg = yield* program.next(situation)
        if (situation.ship.frameId === 'jupiter') last = situation
        return last ? { kind: 'done', message: '' } : leg
      }, leaving)
      expect(last).not.toBeNull()
      return program
    }
    expect(finish(onTheWay().next(past(radius + 3e5)))).toMatchObject({
      kind: 'coast',
      label: 'Coast away from Europa',
    })
    expect(finish(onTheWay().next(past(radius - 2e5)))).toEqual({
      kind: 'stop',
      reason: 'No safe way on from Europa',
    })
  })

  it('does not mistake a parking orbit or a distant pass for a flight under way', () => {
    const moon = sourceOf(start.tree, 'moon')
    expect(underway(start, moon)).toBeNull()
    expect(underway(parked('pluto', 3e7), sourceOf(start.tree, 'charon'))).toBeNull()
    const { mu } = earth
    const high = { position: vec(7e6), velocity: vec(0, Math.sqrt((2 * mu) / 7e6) * 0.97) }
    expect(norm(high.position)).toBeLessThan(moon.soi)
    expect(underway(situationAt('earth', high, 3e7), moon)).toBeNull()
  })

  it('does not count on an escape so slow that the moon pulls the ship back', () => {
    const { body, soi } = sourceOf(start.tree, 'moon')
    const r = body.radius + 1e5
    const leaving = (apoapsis: number) => {
      const state = { position: vec(r), velocity: vec(0, apsisSpeed(body.mu, r, apoapsis)) }
      return reason(finish(flyTo('earth').quote(situationAt('moon', state, 3e7))))
    }
    expect(leaving(1.01 * soi)).toBe('Path leaves Moon · use Fly to Moon first')
    expect(leaving(20 * soi)).toBe('ready')
    // No orbit to offer there.
    const { tree, time } = start
    const phobos = bodyState(tree, 'phobos', 'mars', time)
    const out = unit(phobos.position)
    const drifting = {
      position: add(phobos.position, out, 1.05 * sourceOf(tree, 'phobos').soi),
      velocity: add(phobos.velocity, out, 0.5),
    }
    expect(reason(finish(flyTo('mars').quote(situationAt('mars', drifting, time))))).toBe(
      'Path falls back to Phobos · burn clear first',
    )
  })
})
