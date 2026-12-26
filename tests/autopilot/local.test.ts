import { describe, expect, it } from 'vitest'
import type { AutopilotRequest, Burn, Ship } from '../../src/core/contracts'
import { arrive, circularStart } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { cross, unit } from '../../src/physics/vectors'
import { cockpit, earth } from './flight'
import {
  apsides,
  atRealTime,
  bodyOf,
  journey,
  planeOf,
  planned,
  report,
  tilt,
  type Cockpit,
  type Tally,
} from './local'

// Whole journeys of the local programs through the real game loop: actions,
// clock, pilot, burn guidance, n-body flight and terrain, one tick per frame.

const epoch = arrive(earth, false).time
const moon = bodyOf('moon')
const minute = 60 * 60
const slow = { timeout: 60_000 }

function until(c: Cockpit, done: () => boolean, limit = 200_000) {
  for (let i = 0; i < limit && !done(); i++) c.step()
  expect(done()).toBe(true)
}

const normalOf = ({ position, velocity }: Cockpit['ship']) => unit(cross(position, velocity))
const guidance = (c: Cockpit) => c.t.planning.display.guidance

/** The opening orbit, pushed into a 400 × 960 km ellipse. */
function eccentric() {
  const { time, ship } = arrive(earth, false)
  for (const axis of ['x', 'y', 'z'] as const) ship.velocity[axis] *= 1.02
  return { time, ship }
}

/** Δv used within a few percent of the burns quoted, and within the margins
 * but for the half m/s that turning for a burn takes from the same tank. */
function spent(tally: Tally, draft: ReturnType<Cockpit['quote']>) {
  expect(Math.abs(tally.deltaV / planned(draft) - 1)).toBeLessThan(0.03)
  expect(tally.deltaV).toBeLessThan(draft.quote!.deltaV + tally.burns)
}

/** Coasts go by under time warp, mostly on rails. Burns wait less than a
 * minute at 1× for their turn. */
function quick(tally: Tally) {
  expect(tally.fastest).toBeGreaterThanOrEqual(1000)
  expect(tally.kepler).toBeGreaterThan(0.8 * (tally.seconds - atRealTime(tally) / 60))
  expect(tally.realTime.aligning).toBeLessThan(tally.burns * minute)
  expect(tally.realTime.planning).toBeLessThan(60)
}

describe('around the Earth', () => {
  it('climbs to 2,000 km and comes back down to 400 km', slow, () => {
    const c = cockpit()
    for (const height of [2_000_000, 400_000]) {
      const draft = c.engage({ program: 'altitude', altitude: height })
      const words = `Circular orbit at ${(height / 1000).toLocaleString('en-GB')} km`
      expect(draft.quote!.summary).toBe(words)
      const tally = journey(c)
      report(`Altitude ${height / 1000} km`, tally, draft.quote!.deltaV)
      expect(c.last()).toBe(words)
      const { low, high } = apsides(c)
      expect(Math.abs(low - height)).toBeLessThan(1000)
      expect(Math.abs(high - height)).toBeLessThan(1000)
      expect(tally.burns).toBe(2)
      spent(tally, draft)
      quick(tally)
      expect(Math.abs(c.now() - draft.quote!.arrival)).toBeLessThan(120)
    }
  })

  it(
    'flies three planned burns in order, coasts to apoapsis and rounds out the orbit',
    slow,
    () => {
      const c = cockpit()
      const start = c.now()
      const nodes: Burn[] = [
        { time: start + 600, prograde: 80, normal: 0, radial: 0 },
        { time: start + 3500, prograde: 40, normal: 0, radial: 0 },
        { time: start + 6900, prograde: 0, normal: 30, radial: 0 },
      ]
      c.dispatch({ type: 'panel', panel: 'orbit' })
      c.dispatch({ type: 'burn', nodes })
      expect(c.t.nav.nodes).toEqual(nodes)
      c.dispatch({ type: 'panel', panel: 'flight' })
      const plan = c.engage({ program: 'plan' })
      expect(plan.quote).toMatchObject({
        deltaV: 175,
        legs: [
          ...nodes.map(({ time }, i) => ({ label: 'Burn ' + (i + 1), time })),
          { label: 'Steering reserve', deltaV: 25 },
        ],
      })
      // Note each burn as it is handed over and when it ends.
      const burns: { node: number; end: number }[] = []
      const flown = journey(c, 400_000, () => {
        const active = guidance(c) !== null
        const last = burns.at(-1)
        if (active && !(last && last.end < 0)) burns.push({ node: c.t.nav.nodes[0]!.time, end: -1 })
        if (!active && last?.end === -1) last.end = c.now()
        return false
      })
      report('Plan of three burns', flown, plan.quote!.deltaV)
      expect(c.last()).toBe('Burn plan complete · 3 burns')
      expect(c.t.nav.nodes).toEqual([])
      expect(flown.burns).toBe(3)
      // Each burn ended just after its own node, in order, one after the other.
      expect(burns.map(({ node }) => node)).toEqual(nodes.map(({ time }) => time))
      burns.forEach(({ node, end }) => {
        expect(end).toBeGreaterThan(node)
        expect(end).toBeLessThan(node + 5)
      })
      const told = c.log.filter(({ text }) => text.endsWith('burn complete'))
      expect(told.map(({ text }) => text)).toEqual([
        'Burn 1 of 3 · burn complete',
        'Burn 2 of 3 · burn complete',
      ])
      spent(flown, plan)
      quick(flown)
      const shape = apsides(c)
      expect(shape.orbit.eccentricity).toBeGreaterThan(0.005)

      const coast = c.engage({ program: 'coast', to: 'apoapsis' })
      expect(coast.quote!.deltaV).toBe(0)
      const coasted = journey(c)
      report('Coast to apoapsis', coasted, 0)
      expect(c.last()).toBe(coast.quote!.summary)
      const { position: r, velocity: v } = c.ship
      const radius = Math.hypot(r.x, r.y, r.z)
      expect(Math.abs(radius - shape.body.radius - shape.high)).toBeLessThan(1000)
      expect(Math.abs(r.x * v.x + r.y * v.y + r.z * v.z) / radius).toBeLessThan(1)
      expect(coasted.deltaV).toBeLessThan(0.5)
      expect(coasted.fastest).toBeGreaterThanOrEqual(1000)
      expect(Math.abs(c.now() - coast.quote!.arrival)).toBeLessThan(60)

      const round = c.engage({ program: 'circularize', at: 'periapsis' })
      const rounded = journey(c)
      report('Circularize at periapsis', rounded, round.quote!.deltaV)
      expect(c.last()).toBe(round.quote!.summary)
      const end = apsides(c)
      expect(end.orbit.eccentricity).toBeLessThan(1e-4)
      expect(Math.abs(end.low - shape.low)).toBeLessThan(1000)
      spent(rounded, round)
      quick(rounded)
    },
  )

  it('turns a 900 km orbit into the plane of the Moon', slow, () => {
    // Reported as "No burn found". Neither this nor 2,016 other estimates around
    // 900 km reproduce it.
    const c = cockpit({ time: epoch, ship: circularStart(earth, epoch, 900_000, 35, -79, 47) })
    expect(tilt(normalOf(c.ship), planeOf('moon', epoch))).toBeGreaterThan(20)
    const draft = c.engage({ program: 'plane', targetId: 'moon' })
    expect(draft.quote!.summary).toBe('Orbit in the plane of Moon')
    const tally = journey(c)
    report('Plane of the Moon from 900 km', tally, draft.quote!.deltaV)
    expect(c.last()).toBe('Orbit in the plane of Moon')
    expect(tilt(normalOf(c.ship), planeOf('moon', c.now()))).toBeLessThan(0.1)
    const { low, high } = apsides(c)
    expect(low).toBeGreaterThan(898_000)
    expect(high).toBeLessThan(902_000)
    spent(tally, draft)
    quick(tally)
  })

  it('matches the equator only with the Δv to turn that far', slow, () => {
    const equator: AutopilotRequest = { program: 'plane', targetId: null }
    // The opening orbit is 53° from the equator. Even the best engine is short.
    for (const level of [0, 3]) {
      const draft = cockpit(arrive(earth, false), { level }).quote(equator)
      expect(draft.state).toBe('refused')
      expect(draft.reason).toMatch(/^Needs [\d,]+ m\/s of Δv · [\d,]+ m\/s left$/)
    }
    // At 49°, only the upgraded engine has the Δv.
    const start = () => ({ time: epoch, ship: circularStart(earth, epoch, 400_000, 35, -79, 53) })
    expect(tilt(normalOf(start().ship), earth.pole)).toBeCloseTo(49, 0)
    expect(cockpit(start()).quote(equator).reason).toMatch(/^Needs /)
    const c = cockpit(start(), { level: 3 })
    const draft = c.engage(equator)
    const tally = journey(c)
    report('Equator at engine level 3', tally, draft.quote!.deltaV)
    expect(c.last()).toBe('Equatorial orbit')
    expect(tilt(normalOf(c.ship), earth.pole)).toBeLessThan(0.1)
    spent(tally, draft)
    expect(c.ship.fuel).toBeGreaterThan(0)
  })
})

describe('at the Moon', () => {
  const lunar = (fuel = 18_000) => {
    const ship = circularStart(moon, epoch, 100_000, 20, 30, 70)
    ship.fuel = fuel
    return cockpit({ time: epoch, ship })
  }
  const hovering = (c: Cockpit) => c.display().steering?.phase === 'Hover 250 m'

  it('comes down to a 250 m hover, holds it and climbs back to 100 km', slow, () => {
    const c = lunar()
    const down = c.engage({ program: 'descend', clearance: 250 })
    let held = 0
    let lowest = Infinity
    const descent = journey(c, 400_000, () => {
      const { clearance } = c.flight()
      if (clearance !== undefined) lowest = Math.min(lowest, clearance)
      if (hovering(c)) {
        held++
        // Measured by the flight itself, not by the program.
        expect(Math.abs(clearance! - 250)).toBeLessThan(3)
        expect(c.display().steering!.lateral).toBeLessThan(0.5)
      }
      return held === minute
    })
    report('Descend to 250 m, hover 60 s', descent, down.quote!.deltaV)
    expect(held).toBe(minute)
    expect(lowest).toBeGreaterThan(240)
    expect(c.display().engaged).toBe(true)
    const brake = down.quote!.legs.filter(({ label }) => label !== 'Reserve for the climb')
    const quoted = brake.reduce((sum, { deltaV }) => sum + deltaV, 0)
    expect(Math.abs(descent.deltaV / quoted - 1)).toBeLessThan(0.03)

    // Engaging another program takes over from the hover at once.
    const up = c.engage({ program: 'ascend', altitude: 100_000 })
    expect(up.quote!.summary).toBe('Circular orbit at 100 km')
    const climb = journey(c)
    report('Ascend to 100 km', climb, up.quote!.deltaV)
    expect(c.last()).toMatch(/^In orbit · \d+ × \d+ km$/)
    const { low, high } = apsides(c)
    expect(low).toBeGreaterThan(94_000)
    expect(high).toBeLessThan(106_000)
    expect(Math.abs(climb.deltaV / up.quote!.deltaV - 1)).toBeLessThan(0.03)
  })

  it('climbs back by itself when the hover reaches the fuel reserve', slow, () => {
    const c = lunar(8_400)
    const draft = c.engage({ program: 'descend', clearance: 250 })
    expect(draft.state).toBe('ready')
    let held = 0
    const tally = journey(c, 400_000, () => {
      if (hovering(c)) held++
      return false
    })
    report('Descend with little fuel, climb at the reserve', tally, draft.quote!.deltaV)
    expect(c.log.map(({ text }) => text)).toContain('Fuel reserve · climbing')
    expect(c.last()).toMatch(/^In orbit · \d+ × \d+ km$/)
    expect(held).toBeGreaterThan(10 * 60)
    expect(held).toBeLessThan(3 * minute)
    // As long as the quote said.
    const [hover, climb] = draft.quote!.legs.slice(-2)
    expect(Math.abs(held / 60 - (climb!.time! - hover!.time!))).toBeLessThan(15)
    const { low } = apsides(c)
    expect(low).toBeGreaterThan(20_000)
    expect(c.ship.fuel).toBeGreaterThan(0)
  })
})

it('keeps off the ground at Tethys when low warp lets the tide act', slow, () => {
  const tethys = bodyOf('tethys')
  const highest = flightSurface(1).reliefBound(tethys)
  for (const cap of [100, 100_000]) {
    const ship = circularStart(tethys, epoch, 70_000, 0, 0, 90)
    const c = cockpit({ time: epoch, ship })
    c.engage({ program: 'altitude', altitude: 20_000 })
    c.dispatch({ type: 'warp', factor: cap })
    let lowest = Infinity
    journey(c, 200_000, () => {
      const { x, y, z } = c.ship.position
      lowest = Math.min(lowest, Math.hypot(x, y, z) - tethys.radius)
      return false
    })
    expect(c.display().engaged).toBe(false)
    expect(lowest).toBeGreaterThan(highest)
    if (cap > 100) expect(Math.round(apsides(c).low / 1000)).toBe(20)
  }
  // Waiting there for a departure, too. The tide brings the orbit down first.
  const c = cockpit({ time: epoch, ship: circularStart(tethys, epoch, 15_000, 0, 0, 90) })
  c.engage({ program: 'transfer', targetId: 'dione' })
  c.dispatch({ type: 'warp', factor: 100 })
  until(c, () => !c.display().engaged)
  expect(c.t.contact).toBe(false)
  expect(c.last()).toBe('Autopilot off · Raise the orbit first · the path may meet high ground')
})

describe('with the pilot', () => {
  it('flies on through pauses, charts, other targets and warp keys, until replaced', slow, () => {
    const c = cockpit()
    const request: AutopilotRequest = { program: 'altitude', altitude: 2_000_000 }
    // Estimate, close the dialog, then engage from the flight view.
    expect(c.quote(request).state).toBe('ready')
    c.dispatch({ type: 'panel', panel: 'flight' })
    expect(c.display().draft).toBeNull()
    c.dispatch({ type: 'engage', request })
    expect(c.display().engaged).toBe(true)

    // Other targets, while aligning and while burning.
    until(c, () => guidance(c) !== null)
    const burn = guidance(c)
    c.dispatch({ type: 'target', id: 'moon' })
    c.step()
    expect(guidance(c)).toBe(burn)
    until(c, () => guidance(c)?.phase === 'burning')
    c.dispatch({ type: 'target', id: 'sun' })
    until(c, () => c.display().phase !== 'burning')
    expect(c.last()).toBe('Raise orbit · burn complete')
    expect(c.t.nav.target).toBe('sun')

    // A pause, and the System chart, stop the clock and nothing else.
    until(c, () => c.display().phase === 'coasting')
    const { until: due } = c.display()
    for (const [open, shut] of [
      [{ type: 'pause' }, { type: 'pause' }],
      [
        { type: 'panel', panel: 'system' },
        { type: 'panel', panel: 'flight' },
      ],
    ] as const) {
      c.dispatch(open)
      const time = c.now()
      c.step(30)
      expect(c.now()).toBe(time)
      c.dispatch(shut)
      expect(c.t.nav.paused).toBe(false)
      c.step()
      expect(c.now()).toBeGreaterThan(time)
      expect(c.display()).toMatchObject({ engaged: true, phase: 'coasting', until: due })
    }

    // The warp keys set a ceiling for the rest of the coast.
    c.dispatch({ type: 'slower' })
    expect(c.play.read().message).toBe('Autopilot · warp up to 100×')
    for (let i = 0; i < 300 && c.display().phase === 'coasting'; i++) {
      c.step()
      expect(c.t.stats().accepted).toBeLessThanOrEqual(100 / 60 + 1e-9)
    }
    c.dispatch({ type: 'faster' })
    expect(c.play.read().message).toBe('Autopilot · warp up to 1000×')
    c.step(2)
    expect(c.t.stats().accepted).toBeGreaterThan(100 / 60)

    // Another program takes over the coast and finishes the job its own way.
    const round = c.engage({ program: 'circularize', at: 'apoapsis' })
    expect(c.display().title).toBe('Circularize at apoapsis')
    const tally = journey(c)
    expect(tally.burns).toBe(1)
    expect(c.last()).toBe(round.quote!.summary)
    const { low, high } = apsides(c)
    expect(low).toBeGreaterThan(1_995_000)
    expect(high).toBeLessThan(2_005_000)
  })

  it('hands the ship straight back to any input of the pilot', slow, () => {
    const c = cockpit(eccentric())
    const request: AutopilotRequest = { program: 'circularize', at: 'apoapsis' }
    // Damped while it still turns, otherwise left alone.
    const handed = (hold: Ship['hold']) => {
      expect(c.display()).toMatchObject({ engaged: false, phase: 'idle' })
      expect(guidance(c)).toBeNull()
      expect(c.t.nav.nodes).toEqual([])
      expect(c.t.nav.warp).toBe(1)
      expect(c.ship.hold).toBe(hold)
    }
    const coasting = () => {
      c.engage(request)
      until(c, () => c.display().phase === 'coasting')
      c.step(5)
    }
    const aligning = () => {
      c.engage(request)
      until(c, () => guidance(c) !== null)
    }

    // A steering axis while coasting under warp, and while aligning.
    for (const [start, axis, hold] of [
      [coasting, 'yaw', 'manual'],
      [aligning, 'pitch', 'damp'],
    ] as const) {
      start()
      c.dispatch({ type: 'control', axis, value: 0.4 })
      c.step()
      handed(hold)
      expect(c.t.nav.controls[axis]).toBe(0.4)
      expect(c.last()).toBe('Autopilot off · you have control')
      c.dispatch({ type: 'control', axis, value: 0 })
      c.step(60)
    }

    // An attitude hold, Abort and Disengage.
    coasting()
    c.dispatch({ type: 'hold', hold: 'prograde' })
    handed('prograde')
    c.dispatch({ type: 'hold', hold: 'manual' })
    aligning()
    c.dispatch({ type: 'abortBurn' })
    handed('damp')
    expect(c.play.read().message).toBe('Autopilot off · you have control')
    coasting()
    c.dispatch({ type: 'disengage' })
    handed('manual')

    // The pilot's own throttle in the middle of the computer's burn.
    c.engage(request)
    until(c, () => guidance(c)?.phase === 'burning')
    c.dispatch({ type: 'control', axis: 'throttle', value: 0.3 })
    c.step()
    handed('manual')
    expect(c.t.nav.controls.throttle).toBe(0.3)
    const fuel = c.ship.fuel
    c.step(10)
    expect(c.ship.fuel).toBeLessThan(fuel)
    c.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  })

  it('keeps its own burn out of a plan, and leaves nothing running once disposed', slow, () => {
    const c = cockpit(eccentric())
    const request: AutopilotRequest = { program: 'circularize', at: 'apoapsis' }
    c.engage(request)
    until(c, () => guidance(c) !== null)
    // The burn being flown is on the map, but it is not the pilot's.
    expect(c.t.nav.nodes).toHaveLength(1)
    expect(c.quote({ program: 'plan' })).toMatchObject({
      state: 'refused',
      reason: 'Add a burn first',
    })
    c.dispatch({ type: 'engage', request: { program: 'plan' } })
    expect(c.play.read().message).toBe('Add a burn first')
    c.dispatch({ type: 'panel', panel: 'flight' })
    c.dispatch({ type: 'engage', request: { program: 'plan' } })
    expect(c.play.read().message).toBe('Add a burn first')
    expect(c.display()).toMatchObject({ engaged: true, request, phase: 'burning' })
    until(c, () => guidance(c)?.phase === 'burning')

    c.play.dispose()
    const { t, ship } = c
    expect(t.autopilot!.engaged).toBe(false)
    expect(t.autopilot!.display).toMatchObject({ engaged: false, phase: 'idle', draft: null })
    expect(guidance(c)).toBeNull()
    expect(t.nav.controls.throttle).toBe(0)
    expect(t.nav.paused).toBe(true)
    const left = structuredClone(ship)
    t.tick(1 / 60, 0)
    c.play.step(1 / 60)
    expect(ship).toEqual(left)
  })
})
