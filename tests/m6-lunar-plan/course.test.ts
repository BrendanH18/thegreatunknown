import { expect, it } from 'vitest'
import type { Flight } from '../../src/core/contracts'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { lunarPlan } from '../../src/physics/lunarPlan'
import { earth, pilot } from './flight'

const target = { type: 'target', id: 'moon' } as const
const departure = { time: 21_079_830, prograde: 3128, normal: 0, radial: 0 }
const correction = { time: 21_133_820, prograde: -223, normal: 721, radial: 85 }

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

function survey(rate: number, ticks: number) {
  const { play, ship, dispatch, t, step, until, warp, chart, leave, execute } = pilot()
  try {
    dispatch({ type: 'scan' })
    step(248)
    dispatch({ type: 'collect' })
    expect(play.read().journal.sampled).toEqual(['earth'])
    dispatch(target)
    step(1607)
    const start = chart()
    expect(start.flight.time).toBeCloseTo(arrivalTime + 1855 / 60, 6)
    const before = structuredClone(start)
    const first = lunarPlan(start)!
    expect(first.burn).toEqual(departure)
    expect(start).toEqual(before)
    execute(first.burn!)

    const next = lunarPlan(chart())
    expect(next?.burn).toEqual(correction)
    if (rate === 1000) miss(play.read().flight, correction.time)
    leave()
    warp(rate)
    step(ticks)
    warp(1)
    const revised = lunarPlan(chart())!
    expect(revised).toEqual(next)
    execute(revised.burn!)
    const coast = lunarPlan(chart())
    expect(coast?.title).toBe('Coast to the Moon')
    expect(coast?.burn).toBeUndefined()
    leave()
    for (let i = 0; i < 4 && ship.frameId === 'earth'; i++) {
      warp(100_000)
      until(() => t.nav.warp === 1)
    }
    expect(ship.frameId).toBe('moon')
    expect(t.current().orbit.energy).toBeGreaterThan(0)
    const inbound = chart()
    const brake = lunarPlan(inbound)!.burn!
    expect(brake).toEqual({
      time: Math.round(inbound.flight.trajectory!.closest!.time / 60) * 60,
      prograde: -600,
      normal: 0,
      radial: 0,
    })
    if (rate === 1000) miss(inbound.flight, brake.time)
    execute(brake)
    expect(ship.fuel).toBeCloseTo(2675.48, 1)
    const high = chart()
    expect(high.flight.orbit.energy).toBeLessThan(0)
    expect(high.flight.orbit.periapsis).toBeGreaterThan(6e6)
    expect(high.flight.orbit.apoapsis).toBeLessThan(10e6)
    const lower = lunarPlan(high)!.burn!
    expect(lower.prograde).toBeLessThan(-200)
    expect(lower.time).toBeGreaterThan(high.flight.time + 20_000)
    expect(lower.time).toBeLessThan(high.flight.time + 40_000)
    if (rate === 1000) miss(high.flight, lower.time)
    execute(lower)
    const low = chart()
    const { orbit, primary } = low.flight
    const height = orbit.periapsis - primary.body.radius
    expect(height).toBeGreaterThan(250_000)
    expect(height).toBeLessThan(350_000)
    expect(orbit.apoapsis).toBeLessThan(primary.soi)
    expect(lunarPlan(low)?.title).toBe('Sample pass')
    expect(lunarPlan(low)?.burn).toBeUndefined()
    expect(lunarPlan(low)?.detail).toContain('Scan within 1,000 km and collect within 500 km')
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
    console.info({ rate, height, fuel, brake, lower, time: t.current().time })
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

it('rejects a different 400 km insertion at the same epoch with the same fuel', () => {
  const ship = circularStart(earth, arrivalTime, 400_000, 35, -78, 47)
  const { play, dispatch, chart } = pilot({ time: arrivalTime, ship })
  try {
    dispatch(target)
    const hint = lunarPlan(chart())
    expect(hint?.title).toBe('Plan manually')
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
    expect(lunarPlan(play.read())?.detail).toContain('stock engine and fuel budget')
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
    expect(lunarPlan(closing)?.detail).toContain('Exploration · Earth')
    expect(lunarPlan(closing)?.detail).not.toContain('Sol ')
    expect(lunarPlan(closing)?.burn).toBeUndefined()
    leave()
    step(20)
    const missed = chart()
    expect(missed.flight.time).toBeGreaterThan(departure.time)
    expect(lunarPlan(missed)?.burn).toBeUndefined()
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
    expect(lunarPlan(after)?.detail).toContain('400 km starting orbit and a full tank')
    expect(lunarPlan(after)?.detail).not.toContain('Sol ')
    expect(lunarPlan(after)?.burn).toBeUndefined()
    expect(ship.fuel).toBe(fuel)
  } finally {
    play.dispose()
  }
}, 30_000)
