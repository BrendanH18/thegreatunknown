import { expect, it } from 'vitest'
import { defaultSettings } from '../../src/core'
import { createActions } from '../../src/flight/actions'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'

const dt = 1 / 60
const noop = () => {}

// A hot, partly spent shield makes the effect visible in just one accepted
// interval. Earn the purchase in each run, including the no-purchase controls.
function fly(item: 'engine' | 'shield', buy: boolean) {
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const hot = item === 'shield'
  const ship = circularStart(earth, arrivalTime, hot ? 65_000 : 400_000, 35, -79, 47)
  const entry = hot ? { temperatureK: 1200, shieldKg: 12, integrity: 0.9 } : undefined
  if (entry) Object.assign(ship, { dryMass: 5976 + entry.shieldKg, heat: 0.75, integrity: 0.9 })
  const surface = flightSurface(1)
  const build = () => createOrbitStepper(system, surface)
  const t = createTicks(
    ship,
    arrivalTime,
    build(),
    build(),
    createPilot(),
    0,
    undefined,
    entry,
    surface,
  )
  const game = createProgression('sol', 1)
  const play = createActions(t, {
    game,
    settings: defaultSettings(),
    isolated: false,
    campaign: { live: true },
    input: { read: noop, rebind: noop, stats: () => ({}), dispose: noop },
    audio: {
      update: noop,
      cue: noop,
      unlock: () => Promise.resolve(),
      stats: () => ({}),
      dispose: noop,
    },
    focus: noop,
    store: () => true,
    diagnostics: () => ({}),
  })
  const act = play.dispatch
  try {
    act({ type: 'scan' })
    for (let i = 0; i < 240; i++) {
      play.step(dt)
      play.present(1, dt)
    }
    act({ type: 'collect' })
    act({ type: 'panel', panel: 'upgrades' })
    expect(game.journal).toMatchObject({ data: 4, resources: 2 })
    const before = structuredClone(ship)
    const prior = { ...t.entry.read() }
    if (buy) act({ type: 'upgrade', item })
    expect(game.journal.upgrades[item]).toBe(Number(buy))
    play.step(dt)
    expect(t.nav.paused).toBe(true)
    expect(t.entry.read()).toEqual(prior)
    const isp = buy && !hot ? 465 : 450
    const deltaV = isp * 9.80665 * Math.log1p(before.fuel / before.dryMass)
    expect(ship).toEqual({ ...before, deltaV: expect.closeTo(deltaV, 8) })
    act({ type: 'panel', panel: 'flight' })
    if (!hot) act({ type: 'control', axis: 'throttle', value: 1 })
    play.step(dt)
    expect(t.stats().accepted).toBe(dt)
    const cost = before.fuel - ship.fuel
    const lost = prior.shieldKg - t.entry.read().shieldKg
    console.log(item, { buy, deltaV, cost, lost })
    return { cost, lost }
  } finally {
    play.dispose()
  }
}

it('refreshes delta-v on the paused purchase and debits the upgraded engine on resume', () => {
  const stock = fly('engine', false)
  const upgraded = fly('engine', true)
  expect(stock.cost).toBeCloseTo((240_000 * dt) / (450 * 9.80665), 9)
  expect(upgraded.cost).toBeCloseTo((240_000 * dt) / (465 * 9.80665), 9)
})

it('preserves worn shielding and reduces ablation from the next accepted tick', () => {
  const stock = fly('shield', false)
  const upgraded = fly('shield', true)
  expect(stock.lost).toBeGreaterThan(0)
  expect(upgraded.lost).toBeCloseTo((stock.lost * 20) / 30, 9)
})
