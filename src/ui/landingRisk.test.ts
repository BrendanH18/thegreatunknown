import { expect, it } from 'vitest'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { trimRisk, unassistedRisk } from './landingRisk'

const moon = { gravity: 1.62, vertical: 0, gap: 25 }
const hover = 0.162

it('keeps a slow drift at hover clear until a fast descent is imminent', () => {
  for (const [gap, degrees] of [
    [500, 2],
    [100, 5],
  ] as const) {
    const upright = Math.cos((degrees * Math.PI) / 180)
    expect(trimRisk({ ...moon, gap }, hover, hover, upright)).toBe(false)
    expect(trimRisk({ ...moon, gap, vertical: -0.7 }, hover, hover, upright)).toBe(false)
    expect(trimRisk({ ...moon, vertical: -0.7 }, hover, hover, upright)).toBe(true)
  }
})

it('distinguishes a climb on reduced trim from the same speed down', () => {
  const rising = { ...moon, gap: 32.5, vertical: 5.95 }
  expect(trimRisk(rising, 0.148, hover, 1)).toBe(false)
  expect(trimRisk({ ...rising, vertical: -5.95 }, 0.148, hover, 1)).toBe(true)
})

it('allows time for feedback until the final approach or the braking horizon', () => {
  const high = { ...moon, gap: 500, vertical: -1 }
  expect(trimRisk(high, hover, hover, 1)).toBe(false)
  expect(trimRisk({ ...high, gap: 25 }, hover, hover, 1)).toBe(true)
  // 41 m/s consumes 410 m in ten seconds and another 100 m to stop.
  expect(trimRisk({ ...high, vertical: -41 }, hover, hover, 1)).toBe(true)
  expect(trimRisk({ ...high, vertical: -40 }, hover, hover, 1)).toBe(false)
})

it('warns before speed builds, and clears only when the trim can arrest the fall in time', () => {
  expect(trimRisk(moon, 0.03, hover, 1)).toBe(true)
  expect(trimRisk(moon, 0, hover, 1)).toBe(true)
  expect(trimRisk(moon, 0.4, 0, 1)).toBe(true)
  expect(trimRisk({ ...moon, vertical: -6 }, 0.3, hover, 1)).toBe(false)
  expect(trimRisk({ ...moon, vertical: -6, gap: 2 }, 0.3, hover, 1)).toBe(true)
})

it('uses measured clearance, orbital speed and actual lift after releasing assist', () => {
  const system = solarSystem()
  const body = system.bodies.find((b) => b.id === 'moon')!
  const radius = body.radius + 6000
  const ship = createShip(body.id, {
    position: { x: 0, y: 0, z: -radius },
    velocity: { x: 0, y: 0, z: 1 },
  })
  const controls = zeroControls()
  const nav = {
    controls,
    target: null,
    warp: 1,
    paused: false,
    rails: false,
    trajectory: null,
    nodes: [],
  }
  const flight = telemetry(createEphemeris(system), nav, ship).read(ship, 0)
  expect(unassistedRisk(flight)).toBe(false)
  const overRidge = { ...flight, clearance: 33 }
  expect(unassistedRisk(overRidge)).toBe(true)
  controls.throttle = 1
  expect(unassistedRisk(overRidge)).toBe(false)
  ship.fuel = 0
  expect(unassistedRisk(overRidge)).toBe(true)
  ship.velocity.x = Math.sqrt(body.mu / radius)
  ship.velocity.z = 0
  expect(unassistedRisk(overRidge)).toBe(false)
})
