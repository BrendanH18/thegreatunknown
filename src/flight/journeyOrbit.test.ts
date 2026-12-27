import { Vector3 } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { relativeState } from '../core'
import type { Destination, StarSystem } from '../core/contracts'
import { createEphemeris } from '../physics'
import { flightReliefBound } from '../planet/flightGround'
import { solarSystem } from '../universe'
import { arrivalTime, arrive } from './arrival'
import { checkOrbit, insertion } from './journeyOrbit'
import { translation } from './telemetry'

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const destination: Destination = {
  star: sol.star,
  available: true,
  label: 'Sol',
  startId: null,
  estimates: undefined,
}

describe('campaign arrival and recovery', () => {
  it('retains the original Sol dawn and refuses an observation-only system', () => {
    expect(insertion(sol, destination)).toEqual(arrive(earth, false).ship)
    expect(() => insertion(sol, { ...destination, available: false })).toThrow()
  })

  it('uses a circular stellar orbit when there are no planets', () => {
    const star = { ...sol.star, id: 'remote', position: { x: 1e20, y: -2e20, z: 3e20 } }
    const host = { ...sol.bodies[0]!, id: star.id }
    const system: StarSystem = { star, bodies: [host], companions: [] }
    expect(() => insertion(system, destination)).toThrow()
    expect(() => insertion(system, { ...destination, star, startId: 'lost' })).toThrow()
    const ship = insertion(system, { ...destination, star })
    expect(ship.frameId).toBe(star.id)
    const p = new Vector3().copy(ship.position)
    const v = new Vector3().copy(ship.velocity)
    expect(p.length() / host.radius).toBeCloseTo(100, 11)
    expect((v.lengthSq() * p.length()) / host.mu).toBeCloseTo(1, 13)
    expect(p.normalize().dot(v.normalize())).toBeCloseTo(0, 13)
  })

  it('rejects wrong ownership even in clear space above a moon', () => {
    const tree = createEphemeris(sol)
    tree.sample(arrivalTime)
    const moon = tree.sources.find((s) => s.body.id === 'moon')!
    const state = translation()
    relativeState(moon.frame, tree.frame('earth'), state)
    const { position } = state
    const ship = insertion(sol, destination)
    ship.position = { ...position, x: position.x + 2 * moon.body.radius }
    expect(() => checkOrbit(sol, ship, arrivalTime)).toThrow(/sphere of influence/)
    ship.frameId = 'moon'
    ship.position = { x: 2 * moon.body.radius, y: 0, z: 0 }
    checkOrbit(sol, ship, arrivalTime)
    ship.position.x = moon.soi + 1
    expect(() => checkOrbit(sol, ship, arrivalTime)).toThrow(/open space/)
  })

  it('requires an intact flight clear of air, active guidance and unresolved relief', () => {
    const ship = insertion(sol, destination)
    for (const update of [
      { frameId: 'absent' },
      { landed: true },
      { hold: 'pilot' as const },
      { integrity: 0 },
      { position: { x: earth.radius + earth.atmosphere!.top, y: 0, z: 0 } },
      { velocity: { x: Infinity, y: 0, z: 0 } },
      { angularVelocity: { x: 0, y: 100, z: 0 } },
    ]) {
      expect(() => checkOrbit(sol, { ...ship, ...update }, arrivalTime)).toThrow(/open space/)
    }
    const moon = sol.bodies.find((body) => body.id === 'moon')!
    ship.frameId = moon.id
    ship.position = { x: moon.radius + flightReliefBound(moon), y: 0, z: 0 }
    expect(() => checkOrbit(sol, ship, arrivalTime)).toThrow(/open space/)
    ship.position.x = moon.radius + 15_000
    expect(() => checkOrbit(sol, ship, arrivalTime)).not.toThrow()
  })
})
