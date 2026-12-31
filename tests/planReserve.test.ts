import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { steeringReserve } from '../src/core/burns'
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

const burn = (time: number, speed: number, axis: 'prograde' | 'normal' = 'prograde') => ({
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
    const reserve = steeringReserve(deltaV)
    expect(refused).toMatch(new RegExp(overBudget + ' · keeps [\\d.]+ m/s for steering'))
    expect(reserve).toBe(Math.min(25, deltaV / 4))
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

it('leaves room to plan with a nearly empty tank', () => {
  const { t, ship, now } = fly(20)
  expect(ship.deltaV).toBeLessThan(20)
  expect(t.planning.edit([burn(now() + 900, 0.7 * ship.deltaV)], now())).toBe('')
  expect(t.planning.edit([burn(now() + 900, 0.8 * ship.deltaV)], now())).toContain('for steering')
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
