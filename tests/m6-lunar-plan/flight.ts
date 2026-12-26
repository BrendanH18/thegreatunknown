import { expect } from 'vitest'
import type { Burn } from '../../src/core/contracts'
import { lunarPlan } from '../../src/physics/lunarPlan'
import { cockpit } from '../autopilot/flight'

export { earth } from '../autopilot/flight'
const frame = 1 / 60

// Fly the lunar plan by hand from the ordinary cockpit.
export function pilot(initial?: Parameters<typeof cockpit>[0]) {
  const { play, t, ship, dispatch, step } = cockpit(initial)
  const warp = (factor: number) => dispatch({ type: 'warp', factor })
  const leave = () => dispatch({ type: 'panel', panel: 'flight' })
  function until(done: () => boolean) {
    for (let i = 0; i < 30_000 && !done(); i++) step()
    expect(done()).toBe(true)
    expect(t.contact || t.destroyed).toBe(false)
  }
  function settle() {
    for (let i = 0; t.planning.display.state === 'computing' && i < 5000; i++) {
      play.present(1, frame)
    }
    const session = play.present(1, frame)
    expect(session.planner?.state).toBe('ready')
    return session
  }
  function chart() {
    dispatch({ type: 'panel', panel: 'orbit' })
    return settle()
  }
  function arm(burn: Burn) {
    const before = ship.fuel
    dispatch({ type: 'burn', nodes: [burn] })
    const plan = settle()
    expect(plan.planner?.impulses).toBe(1)
    expect(lunarPlan(plan)?.burn).toBeUndefined()
    expect(plan.planner?.guidance).toBeNull()
    leave()
    warp(100_000)
    until(() => t.nav.warp === 1)
    expect(t.stats().reason).toBe('approaching burn')
    step(120)
    expect(chart().flight.nodes).toEqual([burn])
    expect(ship.fuel).toBe(before)
    dispatch({ type: 'execute' })
    expect(t.planning.display.guidance?.phase).toBe('aligning')
    until(() => t.planning.display.guidance?.phase === 'burning')
    expect(t.current().time).toBeLessThan(burn.time)
  }
  function execute(burn: Burn) {
    const before = ship.fuel
    arm(burn)
    until(() => !t.planning.display.guidance)
    expect(play.read().message).toContain('Burn complete')
    expect(t.current().time).toBeGreaterThan(burn.time)
    expect(t.nav.nodes).toHaveLength(0)
    const cost = Math.hypot(burn.prograde, burn.normal, burn.radial)
    const mainKg = (before + ship.dryMass) * -Math.expm1(-cost / (450 * 9.80665))
    expect(before - ship.fuel).toBeGreaterThanOrEqual(mainKg - 1e-6)
    expect(before - ship.fuel).toBeLessThan(mainKg + 5)
  }
  return { play, t, ship, dispatch, step, until, warp, chart, leave, settle, arm, execute }
}
