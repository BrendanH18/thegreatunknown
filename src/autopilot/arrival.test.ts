import { describe, expect, it } from 'vitest'
import type { AutopilotLeg, Situation, State, Vec3 } from '../core/contracts'
import { createRandom } from '../core/random'
import { conic, kepler } from '../physics/kepler'
import { add, cross, inner, norm, sub, times, unit, vec } from '../physics/vectors'
import { burnVector } from '../ship/burn'
import { available, capture, captureEstimate, captureFloor, correction, reserve } from './arrival'
import {
  altitudes,
  approachTo,
  finish,
  fly,
  situationAt,
  terrain,
  translunar,
  type Faults,
} from './arrival.fixture'
import { aim, climbTime, lowest, passage, recede } from './arrivalPath'
import { leave } from './departureArcs'
import { flyBurn } from './finiteBurn'
import { approach, engineOf, ignitionOf, towards } from './legs'
import { bodyState, farSide, floorRadius, parkingRadius, sourceOf } from './orbits'
import type { RoutePlan } from './route'

const day = 86_400
const lunar = translunar(21_074_220 + 6 * day, 3.5 * day)
const about = (state: State, push: Vec3) => ({
  position: state.position,
  velocity: add(state.velocity, push),
})

function routeTo(targetId: string, fromId: string, start: Situation, days: number): RoutePlan {
  return {
    hop: 'child',
    fromId,
    targetId,
    departure: start.time,
    deltaV: vec(),
    arrival: start.time + days * day,
    excess: 0,
  }
}

/** Corrections and capture alone, with coasts wherever they have no wish. */
function arriveAt(plan: RoutePlan) {
  return function* (situation: Situation): Generator<void, AutopilotLeg, void> {
    const leg = yield* correction(situation, plan)
    if (leg) return leg
    if (situation.ship.frameId === plan.targetId) return yield* capture(situation, plan.targetId)
    return { kind: 'coast', label: 'Coast', until: situation.time + 40 * day }
  }
}

describe('path prediction', () => {
  it('climbs through a radius on time', () => {
    const mu = 3.986e14
    const r = 7e6
    for (const speed of [10_300, Math.sqrt((2 * mu) / r), 11_800]) {
      const start = { position: vec(r), velocity: vec(-900, speed) }
      const seconds = climbTime(start, mu, 5e7)!
      const { position, velocity } = kepler(start, mu, seconds)
      expect(norm(position) / 5e7).toBeCloseTo(1, 7)
      expect(inner(position, velocity)).toBeGreaterThan(0)
    }
    expect(climbTime({ position: vec(r), velocity: vec(0, 8000) }, mu, 5e7)).toBeNull()
    expect(climbTime({ position: vec(6e7), velocity: vec(9000, 100) }, mu, 5e7)).toBe(0)
  })

  it('times the way out at and beside escape speed', () => {
    const mu = 4.9048695e12
    const r = (2 * mu) / 2200 ** 2
    for (const excess of [0, 1e-9, -1e-9, 1e-3, -1e-3]) {
      const start = { position: vec(r), velocity: vec(0, Math.sqrt(2200 ** 2 + 2 * excess)) }
      if (!excess) expect(conic(start, mu).energy).toBe(0)
      const seconds = climbTime(start, mu, 6.6e7)!
      expect(norm(kepler(start, mu, seconds).position) / 6.6e7).toBeCloseTo(1, 7)
      const out = leave(start, mu, 6.6e7)!
      expect(out.seconds).toBeCloseTo(seconds, 6)
      expect(norm(out.state.position) / 6.6e7).toBeCloseTo(1, 7)
      const past = kepler(start, mu, seconds + 1)
      expect(climbTime(past, mu, 6.6e7)).toBe(0)
      expect(leave(past, mu, 6.6e7)).toBeNull()
    }
  })

  it('enters the sphere of influence with an independent short-step flight', () => {
    const start = situationAt('earth', lunar.state, lunar.time)
    const { tree } = start
    const found = passage(
      lunar.state,
      lunar.time,
      sourceOf(tree, 'earth'),
      sourceOf(tree, 'moon'),
      lunar.time + 5 * day,
    )
    const flown = fly(function* ({ ship, time }) {
      yield
      return ship.frameId === 'moon'
        ? { kind: 'done', message: '' }
        : { kind: 'coast', label: '', until: time + 5 * day }
    }, start)
    expect(found.entered).toBe(true)
    expect(Math.abs(found.time - flown.situation.time)).toBeLessThan(1)
    expect(norm(sub(found.state.velocity, flown.situation.ship.velocity))).toBeLessThan(0.1)
    expect(norm(found.state.position)).toBeCloseTo(sourceOf(tree, 'moon').soi, 0)
  })

  it('reports closest approach when the path misses', () => {
    const { tree } = situationAt('earth', lunar.state, lunar.time)
    const slow = about(lunar.state, times(unit(lunar.state.velocity), -80))
    const until = lunar.time + 6 * day
    const earth = sourceOf(tree, 'earth')
    const miss = passage(slow, lunar.time, earth, sourceOf(tree, 'moon'), until)
    expect(miss.entered).toBe(false)
    const separation = (time: number) =>
      norm(
        sub(
          kepler(slow, earth.body.mu, time - lunar.time).position,
          bodyState(tree, 'moon', 'earth', time).position,
        ),
      )
    let least = Infinity
    for (let t = lunar.time; t < until; t += 600) least = Math.min(least, separation(t))
    expect(norm(miss.state.position) / least).toBeCloseTo(1, 4)
    expect(separation(miss.time) / norm(miss.state.position)).toBeCloseTo(1, 9)
  })

  it('takes neither the way out from a moon nor a later meeting for the arrival', () => {
    const { tree } = situationAt('earth', lunar.state, lunar.time)
    const [earth, moon] = [sourceOf(tree, 'earth'), sourceOf(tree, 'moon')]
    const there = bodyState(tree, 'moon', 'earth', lunar.time)
    const out = unit(there.position)
    const beside = (distance: number, speed: number) => ({
      position: add(there.position, out, distance * moon.soi),
      velocity: add(there.velocity, out, speed),
    })
    const until = lunar.time + 2 * day
    for (const distance of [0.9, 1.1]) {
      const away = passage(beside(distance, 900), lunar.time, earth, moon, until)
      expect(away).toMatchObject({ entered: false, time: lunar.time })
      expect(passage(beside(distance, -900), lunar.time, earth, moon, until).entered).toBe(true)
    }
    // The other way round, the ship brushes past the Moon before it meets it.
    const r = 3.3e8
    const { mu } = earth.body
    const ahead = unit(cross(out, cross(out, there.velocity)))
    const circle = { position: times(out, r), velocity: times(ahead, Math.sqrt(mu / r)) }
    const meet = (after: number) =>
      passage(
        kepler(circle, mu, (after - 1) * day),
        lunar.time + after * day,
        earth,
        moon,
        lunar.time + 40 * day,
      )
    const first = meet(0)
    expect(first.entered).toBe(false)
    expect(first.time - lunar.time).toBeGreaterThan(0)
    expect(first.time - lunar.time).toBeLessThan(day)
    expect(norm(first.state.position)).toBeGreaterThan(moon.soi)
    expect(norm(first.state.position)).toBeLessThan(1.25 * moon.soi)
    expect(meet(3).entered).toBe(true)
  })

  it('follows dives that pass close to the centre', () => {
    const random = createRandom(3)
    const mu = 4.9e12
    for (let i = 0; i < 3000; i++) {
      const speed = 10 + 3000 * random.next() ** 2
      const start = {
        position: vec(6e7),
        velocity: vec(-speed, speed * 0.1 * 10 ** (-6 * random.next())),
      }
      const seconds = ((1.5 * 6e7) / speed) * random.next()
      const back = kepler(kepler(start, mu, seconds), mu, -seconds)
      expect(norm(sub(back.position, start.position))).toBeLessThan(100)
    }
  })

  it('finds a push that no smaller one can match', () => {
    const start = situationAt('moon', { position: vec(6e7, 4e5), velocity: vec(-950) }, 2e7)
    const { body } = sourceOf(start.tree, 'moon')
    const goal = parkingRadius(sourceOf(start.tree, 'moon'), terrain)!
    const reach = (deltaV: Vec3) =>
      flyBurn(start.ship, 0, body.mu, 120, deltaV, engineOf(start)).state
    const push = finish(aim(reach, body.mu, goal, body.pole, 0.03))!
    expect(lowest(reach(push), body.mu) / goal).toBeCloseTo(1, 3)
    const random = createRandom(5)
    for (let i = 0; i < 2000; i++) {
      const way = unit(vec(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5))
      // The solver may pay up to 5 m/s to go round with the planets.
      const smaller = reach(times(way, 0.95 * norm(push) - 5))
      expect(lowest(smaller, body.mu)).toBeLessThan(goal)
    }
  })
})

describe('the closed loop itself', () => {
  it('notices a burn that sinks too low before it climbs', () => {
    const { mu, radius } = sourceOf(situationAt('moon', lunar.state, 0).tree, 'moon').body
    const r = radius + 3e4
    const falling = { position: vec(r), velocity: vec(-150, Math.sqrt(mu / r)) }
    const lift = (least: number) =>
      function* (situation: Situation): Generator<void, AutopilotLeg, void> {
        yield
        if (situation.time > 3e7) return { kind: 'done', message: '' }
        return towards(situation, 'Lift', 3e7 + 140, vec(600), undefined, least)
      }
    const start = situationAt('moon', falling, 3e7)
    expect(fly(lift(radius + 13_900), start).end.kind).toBe('stop')
    expect(() => fly(lift(0), start)).toThrow('Too low during Lift')
  })
})

describe('arrival at the Moon', () => {
  const fast = unit(lunar.state.velocity)
  const up = unit(lunar.state.position)
  // Largest first push in m/s, and the sense of the final orbit. Turning a
  // backward pass around is only worth a few metres per second.
  const cases: [string, Vec3, number, number][] = [
    ['an impact through the centre', vec(), 20, 1],
    ['a miss by 2 SOI radii', times(fast, -54), 220, 1],
    ['a pass 9,000 km up', times(fast, 10), 30, -1],
    ['a retrograde pass', times(fast, 3), 2, -1],
    ['a steeply inclined pass', times(up, 120), 30, 1],
  ]
  it.each(cases)('brings %s into a low orbit', (_, push, limit, sense) => {
    const start = situationAt('earth', about(lunar.state, push), lunar.time, 5884)
    const plan = routeTo('moon', 'earth', start, 3.5)
    const { end, burns, lowest: low, situation } = fly(arriveAt(plan), start)
    expect(end.kind).toBe('done')
    const { periapsis, apoapsis } = altitudes(situation)
    expect(periapsis).toBeGreaterThan(102)
    expect(apoapsis).toBeLessThan(108)
    expect(low.get('moon')).toBeGreaterThan(1)
    const spent = burns.map(({ deltaV }) => deltaV)
    expect(burns.length).toBeLessThanOrEqual(3)
    expect(spent[0]).toBeLessThan(limit)
    expect(spent.at(-1)).toBeGreaterThan(750)
    expect(spent.at(-1)).toBeLessThan(900)
    const { body } = sourceOf(situation.tree, 'moon')
    const { normal } = conic(situation.ship, body.mu)
    expect(Math.sign(inner(normal, body.pole))).toBe(sense)
  })

  it('absorbs burn and frame-change errors, and coasts cut short', () => {
    const random = createRandom(21)
    const noise = (scale: number) =>
      times(vec(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5), 2 * scale)
    const faults: Faults = {
      miss: (_, velocity) => add(velocity, noise(0.5)),
      jolt: (_, state) => ({
        position: add(state.position, noise(50_000)),
        velocity: add(state.velocity, noise(2)),
      }),
      patience: 7 * 3600,
    }
    for (let i = 0; i < 6; i++) {
      const start = situationAt('earth', about(lunar.state, noise(20)), lunar.time, 5884)
      const result = fly(arriveAt(routeTo('moon', 'earth', start, 3.5)), start, faults)
      expect(result.end.kind).toBe('done')
      expect(result.lowest.get('moon')).toBeGreaterThan(1)
      expect(altitudes(result.situation).apoapsis).toBeLessThan(135)
      expect(available(result.situation)).toBeGreaterThan(1900)
    }
  })

  it('derives the same correction and the same capture again on the way to it', () => {
    let situation = situationAt('earth', lunar.state, lunar.time, 5884)
    const next = arriveAt(routeTo('moon', 'earth', situation, 3.5))
    const coasting = (seconds: number) => {
      const { ship, tree, time } = situation
      const { mu } = sourceOf(tree, ship.frameId).body
      return { ...situation, time: time + seconds, ship: { ...ship, ...kepler(ship, mu, seconds) } }
    }
    const planned = (leg: AutopilotLeg) => {
      if (leg.kind !== 'burn') throw new Error('Expected a burn, not ' + leg.kind)
      return { time: leg.node.time, deltaV: burnVector(leg.node, leg.before) }
    }
    const ignition = (leg: AutopilotLeg, from: Situation) => {
      if (leg.kind === 'coast') return leg.until + approach
      const { time, deltaV } = planned(leg)
      return ignitionOf(from, time, norm(deltaV)).ignition
    }
    const check = () => {
      const first = finish(next(situation))
      expect(first.kind).toBe('coast')
      const start = ignition(first, situation)
      const wait = start - situation.time
      // Ask again half way and then shortly before. Nothing may move.
      for (const early of [wait / 2, 400, 150, 70]) {
        const later = coasting(wait - early)
        expect(Math.abs(ignition(finish(next(later)), later) - start)).toBeLessThan(0.1)
      }
      const ready = coasting(wait - 90)
      const a = planned(finish(next(ready)))
      const b = planned(finish(next(coasting(wait - 65))))
      expect(Math.abs(a.time - b.time)).toBeLessThan(0.05)
      expect(norm(sub(a.deltaV, b.deltaV))).toBeLessThan(0.05)
      situation = ready
      return a
    }
    const push = check()
    expect(push.time).toBeLessThan(lunar.time + 0.2 * 3.5 * day)
    // Now a steady hyperbola inside, near the parking radius already.
    const { body, soi } = sourceOf(situation.tree, 'moon')
    const r = parkingRadius(sourceOf(situation.tree, 'moon'), terrain)!
    const low = { position: vec(r), velocity: vec(0, Math.sqrt((2 * body.mu) / r + 850 ** 2)) }
    const entry = kepler(low, body.mu, -climbTime(low, body.mu, 0.99 * soi)!)
    situation = situationAt('moon', entry, situation.time, 5500)
    const brake = check()
    expect(norm(brake.deltaV)).toBeGreaterThan(800)
  })
})

describe('arrival at Mars', () => {
  it.each([
    [2500, 0],
    [2700, 4e8],
    [3000, -5e8],
  ])('stops from %d m/s excess with a miss of %d m', (excess, miss) => {
    const { state, time } = approachTo('mars', 6e7, excess, miss, 120)
    const start = situationAt('sun', state, time, 10_000)
    const result = fly(arriveAt(routeTo('mars', 'sun', start, 121)), start)
    expect(result.end.kind).toBe('done')
    const { periapsis, apoapsis } = altitudes(result.situation)
    expect(periapsis).toBeGreaterThan(200)
    expect(apoapsis).toBeLessThan(225)
    expect(result.burns[0]!.deltaV).toBeLessThan(60)
    expect(result.lowest.get('mars')).toBeGreaterThan(1)
  })
})

describe('capture', () => {
  /** Inbound at the edge of a sphere of influence. */
  function entry(id: string, excess: number, periapsis: number, fuel: number) {
    const { tree } = situationAt(id, { position: vec(1), velocity: vec(1) }, 0)
    const source = sourceOf(tree, id)
    const { mu } = source.body
    const low = {
      position: vec(periapsis),
      velocity: vec(0, Math.sqrt(excess ** 2 + (2 * mu) / periapsis)),
    }
    const state = kepler(low, mu, -climbTime(low, mu, 0.999 * source.soi)!)
    return { start: situationAt(id, state, 3e7, fuel), source }
  }
  const stay = (id: string) => (situation: Situation) => capture(situation, id)

  it('takes the lowest ellipse that little fuel can buy, then refuses', () => {
    const parking = 6_371_010 * 1.06
    const apoapsides: number[] = []
    for (const fuel of [12_000, 5000, 2500, 800]) {
      const { start, source } = entry('earth', 900, parking, fuel)
      const before = available(start)
      const { end, situation, lowest: low, burns } = fly(stay('earth'), start)
      expect(end.kind).toBe('done')
      expect(low.get('earth')).toBeGreaterThan(1)
      expect(burns).toHaveLength(1)
      const { apoapsis } = conic(situation.ship, source.body.mu)
      expect(apoapsis!).toBeLessThan(1.02 * farSide(situation.tree, source))
      apoapsides.push(apoapsis!)
      // All but the reserve goes into a lower orbit, unless it is a circle.
      if (fuel < 12_000) expect(available(situation)).toBeCloseTo(reserve, 0)
      const guess = captureEstimate(start, 'earth', 900, before - reserve)!
      expect(Math.abs(guess.deltaV / (before - available(situation)) - 1)).toBeLessThan(0.05)
      expect(Math.abs(apoapsis! / guess.apoapsis - 1)).toBeLessThan(0.1)
    }
    expect(apoapsides).toEqual([...apoapsides].sort((a, b) => a - b))
    expect(apoapsides[0]! / parking).toBeLessThan(1.01)

    const { start } = entry('earth', 900, parking, 80)
    expect(captureEstimate(start, 'earth', 900, available(start) - reserve)).toBeNull()
    // The least a refusal names is what the estimate accepts, turn losses included.
    const least = captureFloor(start, 'mercury', 7500)
    expect(captureEstimate(start, 'mercury', 7500, 0.99 * least)).toBeNull()
    expect(captureEstimate(start, 'mercury', 7500, 1.01 * least)).not.toBeNull()
    const { end, burns } = fly(stay('earth'), start)
    expect(end.kind === 'stop' && end.reason).toMatch(
      /^Staying at Earth needs \d+ m\/s · 58 m\/s left$/,
    )
    expect(burns).toHaveLength(0)
  })

  it('brakes on time with a little less fuel than a circle takes', () => {
    const parking = 6_371_010 * 1.06
    const { mu } = sourceOf(
      situationAt('earth', { position: vec(1), velocity: vec(1) }, 0).tree,
      'earth',
    ).body
    const circle = Math.sqrt(900 ** 2 + (2 * mu) / parking) - Math.sqrt(mu / parking)
    for (const less of [10, 5, 2]) {
      const fuel = 6000 * Math.expm1((circle + reserve - less) / (450 * 9.80665))
      const { end, burns, situation } = fly(stay('earth'), entry('earth', 900, parking, fuel).start)
      expect(end.kind).toBe('done')
      expect(burns.map((burn) => burn.label)).toEqual(['Capture at Earth'])
      expect((conic(situation.ship, mu).apoapsis ?? Infinity) / parking).toBeLessThan(1.02)
      expect(available(situation)).toBeCloseTo(reserve, 0)
    }
  })

  it('climbs clear of the surface before it brakes', () => {
    const { start, source } = entry('moon', 900, 3e5, 8000)
    const { end, burns, lowest: low } = fly(stay('moon'), start)
    expect(end.kind).toBe('done')
    expect(burns[0]!.label).toBe('Climb clear of Moon')
    expect(low.get('moon')).toBeGreaterThan(1)
    // Minutes before impact there is nothing left to do but say so.
    const { mu, radius } = source.body
    const near = { position: vec(radius + 2e5), velocity: vec(-2300, 30) }
    const last = finish(capture(situationAt('moon', near, 3e7), 'moon'))
    expect(lowest(near, mu)).toBeLessThan(floorRadius(source.body, terrain))
    expect(last).toEqual({ kind: 'stop', reason: 'Too late to climb clear of Moon' })
  })

  it('brakes late when periapsis is too close to turn for, or already past', () => {
    const { source } = entry('mars', 1500, 3.6e6, 0)
    const { mu } = source.body
    const low = {
      position: vec(3.65e6),
      velocity: vec(0, Math.sqrt(1500 ** 2 + (2 * mu) / 3.65e6)),
    }
    for (const seconds of [-100, 5, 900, 20_000]) {
      const start = situationAt('mars', kepler(low, mu, seconds), 3e7)
      const { end, burns, situation, lowest: least } = fly(stay('mars'), start)
      expect(end.kind).toBe('done')
      expect(burns[0]!.label).toBe('Late capture at Mars')
      expect(least.get('mars')).toBeGreaterThan(0.99)
      expect(conic(situation.ship, mu).periapsis).toBeGreaterThan(floorRadius(source.body, terrain))
    }
    const gone = situationAt('mars', kepler(low, mu, 4 * day), 3e7)
    expect(finish(capture(gone, 'mars')).kind).toBe('stop')
  })

  it('rounds out a loose ellipse, and raises one that dips too low', () => {
    const { source } = entry('moon', 900, 2e6, 0)
    const { mu, radius } = source.body
    for (const low of [radius + 104_000, radius + 5000]) {
      const high = 1.2e7
      const top = {
        position: vec(0, high),
        velocity: vec(-Math.sqrt((2 * mu * low) / (high * (low + high)))),
      }
      const start = situationAt('moon', kepler(top, mu, -3000), 3e7, 9000)
      const dry = { ...start, ship: { ...start.ship, fuel: 0 } }
      const limited = finish(capture(dry, 'moon'))
      if (low < radius + 2e4) {
        expect(limited).toMatchObject({
          kind: 'stop',
          reason: expect.stringMatching(/^A safe orbit needs .* · 0 m\/s left$/),
          needsFuel: true,
        })
      } else {
        // Already safe. An optional trim doesn't call for refuelling.
        expect(limited.kind).toBe('done')
      }
      const { end, burns, situation, lowest: least } = fly(stay('moon'), start)
      expect(end.kind).toBe('done')
      expect(burns[0]!.label).toBe(
        low < radius + 2e4 ? 'Raise the orbit at Moon' : 'Circularize at Moon',
      )
      expect(least.get('moon')).toBeGreaterThan(1)
      expect(altitudes(situation).apoapsis).toBeLessThan(125)
    }
  })

  it('never ends below the floor or beyond the ceiling, whatever comes in', () => {
    const random = createRandom(8)
    const way = () => unit(vec(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5))
    let caught = 0
    for (const id of ['mercury', 'venus', 'earth', 'moon', 'mars', 'io', 'titan', 'triton'])
      for (let i = 0; i < 14; i++) {
        const { source } = entry(id, 900, 1e7, 0)
        const { mu } = source.body
        const excess = 300 + 4000 * random.next() ** 2
        const r = 0.999 * source.soi
        const speed = Math.sqrt(excess ** 2 + (2 * mu) / r)
        const away = way()
        const sine = random.next() ** 3
        const velocity = add(
          times(away, -speed * Math.sqrt(1 - sine * sine)),
          unit(cross(away, way())),
          speed * sine,
        )
        const start = situationAt(
          id,
          { position: times(away, r), velocity },
          2e7,
          18_000 * random.next(),
        )
        const plan = routeTo(id, 'sun', start, 1)
        const { end, situation, lowest: low } = fly(arriveAt(plan), start)
        const tag = `${id} ${i}`
        if (end.kind === 'stop') {
          expect(end.reason, tag).toMatch(/m\/s left$|^Flying past/)
          continue
        }
        caught++
        const orbit = conic(situation.ship, mu)
        const floor = floorRadius(source.body, terrain)
        expect(low.get(id), tag).toBeGreaterThan(0.99)
        expect(orbit.periapsis, tag).toBeGreaterThanOrEqual(floor)
        expect(orbit.apoapsis!, tag).toBeLessThan(1.02 * farSide(situation.tree, source))
      }
    expect(caught).toBeGreaterThan(70)
  })
})

describe('the long way in', () => {
  it('tells when a path is clear of the moon it left', () => {
    const time = 2.5e7
    const { tree } = situationAt('earth', lunar.state, time)
    const earth = sourceOf(tree, 'earth')
    const moon = sourceOf(tree, 'moon')
    const { mu } = earth.body
    const at = bodyState(tree, 'moon', 'earth', time)
    const out = unit(cross(at.velocity, cross(at.position, at.velocity)))
    const ship = {
      position: add(at.position, out, 1.01 * moon.soi),
      velocity: add(at.velocity, out, 900),
    }
    const gap = (seconds: number) =>
      norm(
        sub(
          kepler(ship, mu, seconds).position,
          bodyState(tree, 'moon', 'earth', time + seconds).position,
        ),
      )
    const seconds = recede(ship, time, earth, moon, 2 * moon.soi, time + 5 * day)!
    expect(gap(seconds)).toBeGreaterThanOrEqual(2 * moon.soi)
    expect(gap(seconds - 2)).toBeLessThan(2 * moon.soi)
    expect(recede(ship, time, earth, moon, moon.soi, time + day)).toBe(0)
    expect(recede(ship, time, earth, moon, 2 * moon.soi, time + 3600)).toBeNull()
    // The search strides past a deadline that comes soon after.
    for (const spare of [0, 60, 3000]) {
      const found = recede(ship, time, earth, moon, 2 * moon.soi, time + seconds + spare)!
      expect(Math.abs(found - seconds)).toBeLessThan(1)
      expect(gap(found)).toBeGreaterThanOrEqual(2 * moon.soi)
    }
    expect(recede(ship, time, earth, moon, 2 * moon.soi, time + seconds - 2)).toBeNull()
  })

  // Periapsis 40 km above the parking radius of 210 km, from 2,500 m/s excess.
  const mars = situationAt('mars', { position: vec(1), velocity: vec(1) }, 3e7)
  const { body, soi } = sourceOf(mars.tree, 'mars')
  const parking = parkingRadius(sourceOf(mars.tree, 'mars'), terrain)!
  const low = {
    position: vec(parking + 40_000),
    velocity: vec(0, Math.sqrt((2 * body.mu) / (parking + 40_000) + 2500 ** 2)),
  }
  const before = (seconds: number) =>
    situationAt('mars', kepler(low, body.mu, -seconds), 3e7 - seconds, 10_000)

  it('aims a safe approach while that is cheap, and leaves it alone once it is not', () => {
    const entry = before(climbTime(low, body.mu, 0.99 * soi)!)
    const plan = routeTo('mars', 'sun', entry, 1)
    const early = finish(correction(entry, plan))
    expect(early?.kind === 'burn' && early.label).toBe('Set the approach to Mars')
    // A push this close in would cost hundreds of m/s to save a few later.
    const late = before(4 * 60)
    expect(finish(correction(late, plan))).toBeNull()
    const brake = finish(capture(late, 'mars'))
    expect('label' in brake && brake.label).toBe('Capture at Mars')
  })

  it('aims the way down from a moon, although that orbit is closed all along', () => {
    // Titan to Saturn, a quarter too high. Bound to Saturn from the start.
    const time = 3e7
    const { tree } = situationAt('saturn', lunar.state, time)
    const saturn = sourceOf(tree, 'saturn')
    const { mu } = saturn.body
    const high = bodyState(tree, 'titan', 'saturn', time)
    const wanted = 1.25 * parkingRadius(saturn, terrain)!
    const far = norm(high.position)
    const speed = Math.sqrt((2 * mu * wanted) / (far * (far + wanted)))
    const ahead = unit(cross(cross(high.position, high.velocity), high.position))
    const apex = { position: high.position, velocity: times(ahead, speed) }
    const start = situationAt('saturn', kepler(apex, mu, 0.5 * day), time + 0.5 * day, 6000)
    const down: RoutePlan = { ...routeTo('saturn', 'titan', start, 2), hop: 'parent' }
    const leg = finish(correction(start, down))
    expect(leg?.kind === 'burn' && leg.label).toBe('Set the approach to Saturn')
    // Already around Saturn on such an orbit, the capture tidies it instead.
    const around = { ...down, hop: 'child', fromId: 'saturn' } as const
    expect(finish(correction(start, around))).toBeNull()
  })
})
