import { expect, it } from 'vitest'
import type { Flight, Session } from '../../src/core/contracts'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { lunarPlan } from '../../src/physics/lunarPlan'
import { engineExhaust } from '../../src/ship/burn'
import { earth, pilot } from './flight'

const target = { type: 'target', id: 'moon' } as const
const departure = { time: 21_079_830, prograde: 3128, normal: 0, radial: 0 }
const correction = { time: 21_133_820, prograde: -223, normal: 721, radial: 85 }
const refuel = 'Landing needs more fuel. Refuel at Flights → Space stations → Far Lantern.'

// Hold the orbit fixed to check the course's separate fuel limits.
function withFuel(session: Session, fuel: number) {
  const { flight } = session
  const deltaV = engineExhaust(0) * Math.log1p(fuel / flight.ship.dryMass)
  return lunarPlan({ ...session, flight: { ...flight, ship: { ...flight.ship, fuel, deltaV } } })
}

// Fork a real paid state only for the missed opportunity. The successful
// flight always runs continuously from insertion through collection.
function miss(flight: Flight, epoch: number) {
  const { play, dispatch, warp, until, t, chart, leave } = pilot({
    time: flight.time,
    ship: structuredClone(flight.ship),
  })
  try {
    dispatch(target)
    warp(1000)
    until(() => t.current().time >= epoch - 30)
    warp(1)
    const closed = lunarPlan(chart())
    expect(closed?.burn).toBeUndefined()
    const repeats = flight.ship.frameId === 'moon' && flight.orbit.period !== null
    expect(closed?.title).toBe(repeats ? 'Apoapsis too close' : 'Window passed')
    leave()
    warp(1000)
    until(() => t.current().time >= epoch + 90)
    const next = lunarPlan(chart())
    if (repeats) expect(next?.burn?.time).toBeCloseTo(epoch + flight.orbit.period!, -1)
    else expect(next?.burn).toBeUndefined()
    expect(t.ship.fuel).toBe(flight.ship.fuel)
  } finally {
    play.dispose()
  }
}

function survey(rate: number, ticks: number, turns = 0) {
  const { play, ship, dispatch, t, step, until, warp, chart, leave, execute } = pilot()
  const checkWindows = rate === 1000 && !turns
  try {
    dispatch({ type: 'scan' })
    step(248)
    dispatch({ type: 'collect' })
    expect(play.read().journal.sampled).toEqual(['earth'])
    const full = ship.fuel
    for (let i = 0; i < turns; i++) {
      const axis = i % 2 ? 'yaw' : 'pitch'
      dispatch({ type: 'control', axis, value: i % 4 < 2 ? 1 : -1 })
      step(360)
      dispatch({ type: 'control', axis, value: 0 })
    }
    if (turns) {
      dispatch({ type: 'hold', hold: 'damp' })
      step(600)
    }
    const steering = full - ship.fuel
    if (turns) {
      expect(steering).toBeGreaterThan(turns === 10 ? 73 : 244)
      expect(steering).toBeLessThan(turns === 10 ? 74 : 250)
    }
    dispatch(target)
    step(1607)
    const start = chart()
    const elapsed = 1855 + turns * 360 + (turns ? 600 : 0)
    expect(start.flight.time).toBeCloseTo(arrivalTime + elapsed / 60, 6)
    const before = structuredClone(start)
    const first = lunarPlan(start)!
    expect(first.burn).toEqual(departure)
    expect(first.detail).toContain('aims wide of the Moon. The second burn closes the gap.')
    expect(start).toEqual(before)
    execute(first.burn!)

    const outbound = chart()
    const next = lunarPlan(outbound)
    expect(next?.burn).toEqual(correction)
    if (!turns) expect(withFuel(outbound, ship.fuel - 250)?.burn).toEqual(correction)
    expect(withFuel(outbound, 100)?.detail).toContain('Not enough fuel for the next burn')
    expect(withFuel(outbound, 6000)?.burn).toBeUndefined()
    if (checkWindows) miss(play.read().flight, correction.time)
    leave()
    warp(rate)
    step(ticks)
    warp(1)
    const revised = lunarPlan(chart())!
    expect(revised).toEqual(next)
    execute(revised.burn!)
    const corrected = chart()
    const coast = lunarPlan(corrected)
    expect(coast?.title).toBe('Coast to the Moon')
    expect(coast?.burn).toBeUndefined()
    if (!turns) expect(withFuel(corrected, ship.fuel - 250)).toEqual(coast)
    expect(withFuel(corrected, 100)?.title).toBe('Check fuel')
    leave()
    for (let i = 0; i < 4 && ship.frameId === 'earth'; i++) {
      warp(100_000)
      until(() => t.nav.warp === 1)
    }
    expect(ship.frameId).toBe('moon')
    expect(t.current().orbit.energy).toBeGreaterThan(0)
    const inbound = chart()
    const brake = lunarPlan(inbound)!.burn!
    if (!turns) expect(withFuel(inbound, ship.fuel - 250)?.burn).toEqual(brake)
    expect(brake).toEqual({
      time: Math.round(inbound.flight.trajectory!.closest!.time / 60) * 60,
      prograde: -600,
      normal: 0,
      radial: 0,
    })
    expect(withFuel(inbound, 100)?.detail).toContain('Not enough fuel for the next burn')
    if (checkWindows) miss(inbound.flight, brake.time)
    execute(brake)
    if (!turns) expect(ship.fuel).toBeCloseTo(2675.48, 1)
    const high = chart()
    expect(high.flight.orbit.energy).toBeLessThan(0)
    expect(high.flight.orbit.periapsis).toBeGreaterThan(6e6)
    expect(high.flight.orbit.apoapsis).toBeLessThan(10e6)
    const lower = lunarPlan(high)!.burn!
    if (!turns) expect(withFuel(high, ship.fuel - 250)?.burn).toEqual(lower)
    expect(lunarPlan(high)?.detail).toContain(refuel)
    expect(withFuel(high, 100)?.detail).toContain('Not enough fuel for the next burn')
    expect(lower.prograde).toBeLessThan(-200)
    expect(lower.time).toBeGreaterThan(high.flight.time + 20_000)
    expect(lower.time).toBeLessThan(high.flight.time + 40_000)
    if (checkWindows) miss(high.flight, lower.time)
    execute(lower)
    const low = chart()
    const { orbit, primary } = low.flight
    const height = orbit.periapsis - primary.body.radius
    const highPoint = orbit.apoapsis! - primary.body.radius
    expect(height).toBeGreaterThan(250_000)
    expect(height).toBeLessThan(350_000)
    expect(orbit.apoapsis).toBeLessThan(primary.soi)
    expect(lunarPlan(low)?.title).toBe('Sample pass')
    expect(lunarPlan(low)?.burn).toBeUndefined()
    expect(lunarPlan(low)?.detail).toContain('Scan within 1,000 km and collect within 500 km')
    expect(lunarPlan(low)?.detail).toContain(refuel)
    expect(withFuel(low, 18_000)?.detail).not.toContain('Landing needs more fuel')
    const equipped = lunarPlan({
      ...low,
      flight: { ...low.flight, merit: 5, outfit: { finish: 'ivory', payload: 'spectrometer' } },
      journal: { ...low.journal, upgrades: { ...low.journal.upgrades, scanner: 1 } },
    })
    expect(equipped?.detail).toContain('Scan within 3,450 km and collect within 500 km')
    expect(equipped?.burn).toBeUndefined()
    const fuel = ship.fuel
    leave()
    warp(1000)
    until(() => t.current().altitude <= 760_000)
    warp(1)
    dispatch({ type: 'scan' })
    step(248)
    dispatch({ type: 'collect' })
    expect(play.read().message).toContain('Approach within 500 km')
    warp(1000)
    until(() => t.current().altitude <= 380_000)
    warp(1)
    dispatch({ type: 'collect' })
    expect(play.read().journal).toMatchObject({
      data: 10,
      resources: 4,
      sampled: ['earth', 'moon'],
    })
    expect(lunarPlan(chart())).toBeNull()
    leave()
    const end = t.current().time + t.current().orbit.period!
    warp(1000)
    until(() => t.current().time >= end)
    expect(ship.frameId).toBe('moon')
    expect(t.current().orbit.energy).toBeLessThan(0)
    expect(ship.fuel).toBe(fuel)
    console.info({ rate, steering, height, highPoint, fuel, brake, lower, time: t.current().time })
  } finally {
    play.dispose()
  }
}

it('flies to lunar dust after a rails coast and checks missed windows', () => {
  survey(1000, 1380)
}, 60_000)

it('adapts capture and lowering after 53,000 seconds of numerical coast', () => {
  survey(100, 31_800)
}, 60_000)

it.each([
  [10, 1000, 1380],
  [38, 1000, 1380],
  [38, 100, 31_800],
])(
  'flies all four burns after %i six-second turns and a %i× coast',
  (turns, rate, ticks) => {
    survey(rate, ticks, turns)
  },
  60_000,
)

it('accepts up to 250 kg of steering but refuses fuel outside the course budget', () => {
  const { play, dispatch, chart } = pilot()
  try {
    dispatch(target)
    const start = chart()
    expect(withFuel(start, 17_750)?.burn).toEqual(departure)
    const short = withFuel(start, 17_749)
    expect(short?.burn).toBeUndefined()
    expect(short?.detail).toContain('17,750 kg')
    expect(short?.detail).toContain('Autopilot → Fly to… → Moon')
    expect(withFuel(start, 100)?.detail).toContain('Not enough fuel for the next burn')
    expect(withFuel(start, 100)?.detail).not.toContain('Autopilot')
    expect(withFuel(start, 0)?.detail).toContain('Fuel empty')
  } finally {
    play.dispose()
  }
})

it('rejects an altered departure even when its fuel debit fits', () => {
  const { play, dispatch, chart, execute, ship } = pilot()
  try {
    dispatch(target)
    chart()
    execute({ ...departure, prograde: departure.prograde + 1 })
    expect(ship.fuel).toBeGreaterThan(5_800)
    expect(ship.fuel).toBeLessThan(5_813)
    const advice = lunarPlan(chart())
    expect(advice?.burn).toBeUndefined()
    expect(advice?.detail).toContain('no longer matches the course')
  } finally {
    play.dispose()
  }
}, 30_000)

it('rejects a different 400 km insertion at the same epoch with the same fuel', () => {
  const ship = circularStart(earth, arrivalTime, 400_000, 35, -78, 47)
  const { play, dispatch, chart } = pilot({ time: arrivalTime, ship })
  try {
    dispatch(target)
    const hint = lunarPlan(chart())
    expect(hint?.title).toBe('Plan manually')
    expect(hint?.detail).toContain('original 400 km starting orbit')
    expect(hint?.burn).toBeUndefined()
    expect(ship.fuel).toBe(18_000)
  } finally {
    play.dispose()
  }
})

it('checks the active forecast, the engine and the actual target', () => {
  const { play, dispatch, chart, step, leave, settle } = pilot()
  try {
    expect(lunarPlan(chart())).toBeNull()
    dispatch(target)
    const first = settle()
    const saved = structuredClone(first.flight.trajectory)
    const draft = lunarPlan(first)!.burn!
    draft.prograde = 1
    expect(lunarPlan(first)?.burn).toEqual(departure)
    leave()
    step()
    const latest = chart()
    const stale = { ...latest, flight: { ...latest.flight, trajectory: saved } }
    expect(lunarPlan(stale)?.burn).toBeUndefined()
    expect(lunarPlan(latest)?.burn).toEqual(departure)
    leave()
    dispatch({ type: 'target', id: 'earth' })
    dispatch({ type: 'scan' })
    step(248)
    dispatch({ type: 'collect' })
    dispatch({ type: 'upgrade', item: 'engine' })
    dispatch(target)
    expect(chart().journal.upgrades.engine).toBe(1)
    expect(lunarPlan(play.read())?.title).toBe('Check propulsion')
    expect(lunarPlan(play.read())?.detail).toContain('stock engine')
    expect(lunarPlan(play.read())?.detail).toContain('Autopilot → Fly to… → Moon')
    expect(lunarPlan(play.read())?.detail).not.toContain('Sol ')
    expect(lunarPlan(play.read())?.burn).toBeUndefined()
  } finally {
    play.dispose()
  }
})

it('allows a real rails coast but expires before finite ignition and after a missed departure', () => {
  const { play, dispatch, step, warp, chart, leave } = pilot()
  try {
    dispatch(target)
    warp(1000)
    step(315)
    expect(lunarPlan(chart())?.burn).toEqual(departure)
    leave()
    step(12)
    const closing = chart()
    expect(closing.flight.time).toBeLessThan(departure.time)
    expect(lunarPlan(closing)?.title).toBe('Window passed')
    expect(lunarPlan(closing)?.detail).toContain('Autopilot → Fly to… → Moon')
    expect(lunarPlan(closing)?.detail).not.toContain('Sol ')
    expect(lunarPlan(closing)?.burn).toBeUndefined()
    leave()
    step(20)
    const missed = chart()
    expect(missed.flight.time).toBeGreaterThan(departure.time)
    expect(lunarPlan(missed)?.burn).toBeUndefined()
    expect(lunarPlan(missed)?.detail).toContain('Autopilot')
    // Autopilot would refuse both of these, so don't send the pilot there.
    expect(withFuel(missed, 7_000)?.detail).not.toContain('Autopilot')
    const low = { ...missed.flight.orbit, periapsis: 6.4e6 }
    const skimming = { ...missed, flight: { ...missed.flight, orbit: low } }
    expect(lunarPlan(skimming)?.detail).not.toContain('Autopilot')
  } finally {
    play.dispose()
  }
})

it('keeps the paid impulse after a partial burn and refuses to reuse the stock departure', () => {
  const { play, dispatch, step, chart, arm, ship } = pilot()
  try {
    dispatch(target)
    arm(lunarPlan(chart())!.burn!)
    step(120)
    dispatch({ type: 'abortBurn' })
    expect(play.read().message).toContain('Burn aborted')
    const fuel = ship.fuel
    expect(fuel).toBeLessThan(17_900)
    const after = chart()
    expect(after.flight.nodes).toHaveLength(0)
    expect(lunarPlan(after)?.title).toBe('Plan manually')
    expect(lunarPlan(after)?.detail).toContain('original 400 km starting orbit')
    expect(lunarPlan(after)?.detail).not.toContain('Sol ')
    expect(lunarPlan(after)?.burn).toBeUndefined()
    expect(ship.fuel).toBe(fuel)
  } finally {
    play.dispose()
  }
}, 30_000)

it.each([
  ['Not enough time to turn', 16, true],
  ['Ignition time passed', 60, false],
])('never moves a late first burn off its course: %s', (reason, wait, ready) => {
  const { play, t, ship, dispatch, step, until, warp, chart, leave, settle } = pilot()
  try {
    dispatch(target)
    const { burn } = lunarPlan(chart())!
    dispatch({ type: 'burn', nodes: [burn!] })
    settle()
    leave()
    // Facing backwards leaves the longest turn.
    dispatch({ type: 'hold', hold: 'retrograde' })
    step(1800)
    warp(100_000)
    until(() => t.nav.warp === 1)
    expect(t.stats().reason).toBe('approaching burn')
    step(wait * 60)
    expect(chart().flight.nodes).toEqual([burn])
    dispatch({ type: 'execute' })
    expect(play.read().message).toBe(reason + ' · Clear all burns, then check Moon course')
    expect(t.planning.display.guidance).toBeNull()
    expect(t.planning.display.turnTooLate).toBe(ready)
    dispatch({ type: 'burn', nodes: [] })
    const cleared = lunarPlan(settle())
    expect(cleared?.title).toBe('Window passed')
    expect(cleared?.detail).toContain('Autopilot → Fly to… → Moon')
    expect(ship.fuel).toBeGreaterThan(17_990)
  } finally {
    play.dispose()
  }
})
