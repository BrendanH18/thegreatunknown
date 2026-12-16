import { expect, it } from 'vitest'
import { arrivalTime } from '../../src/flight/arrival'
import { createTicks } from '../../src/flight/ticks'
import { createOrbitStepper } from '../../src/physics'
import { surface } from '../../src/planet'
import { createPilot, createShip } from '../../src/ship'
import { solarSystem } from '../../src/universe/sol'

it('debits engine and steering together while Earth drag brakes and heats the hull', () => {
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const ship = createShip('earth', {
    position: { x: earth.radius + 50000, y: 0, z: 0 },
    velocity: { x: -200, y: 7700, z: 0 },
  })
  const orbit = () => createOrbitStepper(system, surface)
  const t = createTicks(ship, arrivalTime, orbit(), orbit(), createPilot(), 0)
  try {
    const fuel = ship.fuel
    expect(t.warp(2)).toBe(false)
    Object.assign(t.nav.controls, { throttle: 0.4, pitch: 0.2 })
    for (let i = 0; i < 59; i++) t.tick(1 / 60, 0)
    const before = t.current().altitude
    t.tick(1 / 60, 0)
    const air = t.entry.sample()
    const shield = t.entry.read()
    expect(t.current().time).toBe(arrivalTime + 1)
    // Main thrust along -Z and a pitch couple from opposing 1.5 kN jets.
    const kg = (240000 * 0.4) / (450 * 9.80665) + (2 * 1500 * 0.2) / (300 * 9.80665)
    expect(fuel - ship.fuel).toBeCloseTo(kg, 6)
    expect(ship.velocity.z).toBeLessThan(-3)
    expect(ship.velocity.y).toBeLessThan(7690)
    expect(air.bodyId).toBe('earth')
    // The heat sample uses gas halfway through the last accepted interval.
    const midAltitude = (before + t.current().altitude) / 2
    expect(air.density).toBeCloseTo(1.225 * Math.exp(-midAltitude / 8500), 7)
    expect(air.dissipationW).toBeCloseTo(6 * air.density * air.speed ** 3, 3)
    expect(shield.convectiveWm2).toBeGreaterThan(0)
    expect(shield.temperatureK).toBeGreaterThan(300)
    expect(ship.heat).toBeGreaterThan(0)
  } finally {
    t.dispose()
  }
})
