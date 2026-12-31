import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { arrive } from '../src/flight/arrival'
import { overBudget } from '../src/flight/planning'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const earth = system.bodies.find((b) => b.id === 'earth')!
afterEach(() => vi.unstubAllGlobals())

function fly(fuel: number) {
  const start = arrive(earth, false)
  start.ship.fuel = fuel
  const { t, play, ship, close } = openJourney(system, 1, 'sol', start)
  onTestFinished(close)
  play.dispatch({ type: 'panel', panel: 'orbit' })
  function forecast() {
    for (let i = 0; i < 5000 && t.planning.display.state === 'computing'; i++)
      play.present(1, 1 / 60)
    return t.planning.display.state
  }
  const now = () => t.current().time
  return { t, play, ship, forecast, now }
}

const burn = (
  time: number,
  speed: number,
  axis: 'prograde' | 'normal' | 'radial' = 'prograde',
) => ({
  time,
  prograde: 0,
  normal: 0,
  radial: 0,
  [axis]: speed,
})

it.each([
  [18000, 'normal', 1],
  [3000, 'prograde', 1],
  [1000, 'normal', -1],
  [100, 'prograde', 1],
] as const)(
  'finishes the largest burn that the planner accepts with %i kg along %s',
  (fuel, axis, sign) => {
    const { t, play, ship, forecast, now } = fly(fuel)
    const { deltaV } = ship
    const refused = t.planning.edit([burn(now() + 900, sign * (deltaV - 1), axis)], now())
    const reserve = Math.max(5, Math.min(25, deltaV / 4))
    expect(refused).toBe(`${overBudget} · keeps ${Number(reserve.toFixed(1))} m/s for steering`)
    expect(t.nav.nodes).toEqual([])
    const size = sign * (deltaV - reserve - 0.1)
    play.dispatch({ type: 'burn', nodes: [burn(now() + 900, size, axis)] })
    forecast()
    play.dispatch({ type: 'execute' })
    expect(t.planning.display.guidance).not.toBeNull()
    let message = ''
    for (let i = 0; i < 1500 * 60 && t.planning.display.guidance; i++) {
      play.step(1 / 60)
      message = play.read().message
    }
    expect(message).toMatch(/^Burn complete/)
    expect(t.nav.nodes).toEqual([])
  },
  60_000,
)

it('refuses any burn that turning would leave without fuel', () => {
  // One turn takes up to 4 kg, whatever the size of the burn after it.
  for (const fuel of [1, 2, 3, 4, 5, 6]) {
    const { t, ship, now } = fly(fuel)
    const refused = t.planning.edit([burn(now() + 900, 0.5 * ship.deltaV)], now())
    expect(refused).toBe(overBudget + ' · keeps 5 m/s for steering')
  }
})

it.each(
  [8, 10, 14, 30].flatMap((fuel) =>
    (['prograde', 'normal', 'radial'] as const).flatMap((axis) =>
      [1, -1].map((sign) => [fuel, axis, sign] as const),
    ),
  ),
)('lights the largest burn allowed with %i kg along %s (%i)', (fuel, axis, sign) => {
  const { t, play, ship, forecast, now } = fly(fuel)
  const size = ship.deltaV - Math.max(5, ship.deltaV / 4) - 0.01
  play.dispatch({ type: 'burn', nodes: [burn(now() + 120, sign * size, axis)] })
  forecast()
  play.dispatch({ type: 'execute' })
  expect(t.planning.display.guidance).not.toBeNull()
  for (let i = 0; i < 200 * 60 && t.planning.display.guidance; i++) play.step(1 / 60)
  expect(play.read().message).toMatch(/^Burn complete/)
})

it('says why a third burn no longer fits after two that used the whole budget', () => {
  const { t, play, ship, forecast, now } = fly(18000)
  for (const [axis, size] of [
    ['prograde', 6092],
    ['normal', 18],
  ] as const) {
    play.dispatch({ type: 'burn', nodes: [burn(now() + 600, size, axis)] })
    forecast()
    play.dispatch({ type: 'execute' })
    for (let i = 0; i < 1500 * 60 && t.planning.display.guidance; i++) play.step(1 / 60)
    expect(play.read().message).toMatch(/^Burn complete/)
    play.dispatch({ type: 'panel', panel: 'orbit' })
  }
  expect(ship.deltaV).toBeLessThan(7)
  const refused = t.planning.edit([burn(now() + 600, 4)], now())
  expect(refused).toBe(overBudget + ' · keeps 5 m/s for steering')
}, 60_000)

it('always lets the pilot trim a plan that is over the limit', () => {
  const { t, ship, forecast, now } = fly(1000)
  const big = burn(now() + 900, ship.deltaV - 4)
  const small = burn(now() + 2300, 1)
  const third = burn(now() + 4000, 2)
  expect(t.planning.edit([big, small, third], now(), 0)).toBe('')
  expect(t.planning.edit([big, small, { ...third, prograde: 2.5 }], now())).toContain(overBudget)
  expect(t.planning.edit([big, small], now())).toBe('')
  expect(t.planning.edit([big], now())).toBe('')
  expect(t.nav.nodes).toEqual([big])
  forecast()
  // Execution still needs the reserve.
  expect(t.planning.arm(now(), 0)).toContain('for steering')
  expect(t.planning.edit([{ ...big, prograde: big.prograde - 10 }], now())).toBe('')
  forecast()
  t.pause(true)
  expect(t.planning.arm(now(), 0)).toBe('')
})

it('loads an older plan for the whole tank and explains why it cannot start', () => {
  const { t, play, ship, forecast, now } = fly(1000)
  const nodes = [burn(now() + 900, ship.deltaV - 1)]
  expect(t.planning.edit(nodes, now(), 0)).toBe('')
  expect(t.nav.nodes).toEqual(nodes)
  // Autosave keeps the plan while it fits the fuel, as before.
  expect(t.planning.validate(now())).toBe('')
  forecast()
  play.dispatch({ type: 'execute' })
  expect(t.planning.display.guidance).toBeNull()
  expect(play.read().message).toBe(overBudget + ' · keeps 25 m/s for steering')
})

it('still starts the second burn after the first has used some of the reserve', () => {
  const { t, play, ship, forecast, now } = fly(1000)
  const half = (ship.deltaV - 25.1) / 2
  play.dispatch({ type: 'burn', nodes: [burn(now() + 900, half), burn(now() + 3000, -half)] })
  for (const left of [1, 0]) {
    forecast()
    play.dispatch({ type: 'execute' })
    expect(t.planning.display.guidance).not.toBeNull()
    for (let i = 0; i < 3000 * 60 && t.planning.display.guidance; i++) play.step(1 / 60)
    expect(play.read().message).toMatch(/^Burn complete/)
    expect(t.nav.nodes).toHaveLength(left)
    if (left) play.dispatch({ type: 'panel', panel: 'orbit' })
  }
}, 60_000)

it('executes a covered burn although a later one is beyond the forecast', () => {
  const { t, play, forecast, now } = fly(18000)
  const plan = [burn(now() + 300, 10), burn(now() + 9_999_999, 10)]
  play.dispatch({ type: 'burn', nodes: plan })
  expect(forecast()).toBe('truncated')
  play.dispatch({ type: 'execute' })
  expect(t.planning.display.guidance).not.toBeNull()
  for (let i = 0; i < 400 * 60 && t.planning.display.guidance; i++) play.step(1 / 60)
  expect(play.read().message).toMatch(/^Burn complete/)
  expect(t.nav.nodes).toEqual(plan.slice(1))
  // The burn left over is out of reach of the forecast, so it has to wait.
  play.dispatch({ type: 'panel', panel: 'orbit' })
  expect(forecast()).toBe('truncated')
  play.dispatch({ type: 'execute' })
  expect(t.planning.display.guidance).toBeNull()
  expect(t.planning.edit([burn(now() + 1e10, 10)], now(), 0)).toBe('')
})
