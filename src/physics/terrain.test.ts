import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, it } from 'vitest'
import { bodyRotation } from '../core'
import type { Body, State, StepResult, Surface } from '../core/contracts'
import { flightSurface } from '../flight/journeyOrbit'
import { flightSeeds } from '../planet/flightGround'
import { contactHeight, floorHeight, kinds } from '../planet/ground/relief'
import { solarSystem } from '../universe'
import { createForecast, createOrbitStepper } from './index'
import { capture, departure, epoch } from './lunar.fixture'

const sol = solarSystem()
const moon = sol.bodies.find((b) => b.id === 'moon')!
const idle = { active: false, accelerationAt() {} }
const result = (): StepResult => ({ frameId: '', reason: 'normal', seconds: 0, rails: false })
const seed = 1
const tileSeed = flightSeeds(seed)(moon)

function rotation(body: Body, time: number) {
  const q = new Quaternion()
  bodyRotation(body, time, q)
  return q
}

function ray(longitude: number) {
  return new Vector3(Math.cos(longitude), Math.sin(longitude), 0)
}

function height(kind: (typeof kinds)[number], { x, y, z }: Vector3) {
  return contactHeight(kind, floorHeight(kind, moon.radius, tileSeed, x, y, z))
}

function impact(body: Body, ship: State, rails: boolean, surface: Surface = flightSurface(seed)) {
  const system = { ...sol, bodies: sol.bodies.map((b) => (b === moon ? body : b)) }
  const stepper = createOrbitStepper(system, surface)
  const out = result()
  stepper.advance(ship, body.id, idle, epoch, 60, rails, out)
  expect(out.reason).toBe('surface')
  expect(out.rails).toBe(rails)
  stepper.dispose()
  return out.seconds
}

it.each(kinds)('hits the rotating %s tile at the accepted epoch', (kind) => {
  const body = { ...moon, kind }
  for (const angle of [0, Math.PI / 2]) {
    const local = ray(angle)
    const h = height(kind, local)
    if (kind === 'rocky') expect(angle ? h < -200 : h > 400).toBe(true)
    const up = local.applyQuaternion(rotation(body, epoch))
    for (const rails of [false, true]) {
      const ship = {
        position: up.clone().multiplyScalar(moon.radius + h + 100),
        velocity: up.clone().multiplyScalar(-100),
      }
      const seconds = impact(body, ship, rails)
      expect(seconds).toBeGreaterThan(0.9)
      expect(seconds).toBeLessThan(1.1)
      const fixed = ship.position
        .clone()
        .normalize()
        .applyQuaternion(rotation(body, epoch + seconds).invert())
      expect(ship.position.length() - moon.radius).toBeCloseTo(height(kind, fixed), 4)
    }
  }
})

it.each([
  ['a relief bound', flightSurface(seed)],
  ['heights alone', { height: flightSurface(seed).height }],
])(
  'finds a lunar ridge between clear endpoints in live and both forecasts with %s',
  (_, surface) => {
    const angle = 5.73
    const radius = moon.radius + 400
    const speed = Math.sqrt(moon.mu / radius)
    const dt = (0.05 * radius) / speed
    const span = 0.05 - moon.spinRate * dt
    expect(height('rocky', ray(angle))).toBeLessThan(0)
    expect(height('rocky', ray(angle + span / 2))).toBeGreaterThan(600)
    expect(height('rocky', ray(angle + span))).toBeLessThan(0)
    const q = rotation(moon, epoch)
    const ship = {
      position: ray(angle).applyQuaternion(q).multiplyScalar(radius),
      velocity: ray(angle + Math.PI / 2)
        .applyQuaternion(q)
        .multiplyScalar(speed),
    }
    const { dynamics, beginPrediction } = createForecast(sol, surface)
    const path = dynamics.predict(ship, moon.id, epoch, null, [])
    expect(dynamics.stats().predictionEnd).toBe('surface')
    const job = beginPrediction(ship, moon.id, epoch, null, [])
    let incremental = null
    for (let i = 0; !incremental && i < 1000; i++) incremental = job.step(1)
    expect(incremental).toStrictEqual(path)
    const t = impact(moon, ship, true, surface)
    expect(t).toBeGreaterThan(0)
    expect(t).toBeLessThan(dt / 2)
    expect(path.points.at(-1)!.time).toEqual(epoch + t)
    expect(height('rocky', ray(angle + (span * t) / dt))).toBeCloseTo(400, 4)
    dynamics.dispose()
  },
)

it('avoids noise for Earth, the lunar transfer and high warp above terrain', () => {
  const surface = flightSurface(seed)
  for (const id of ['sun', 'earth', 'jupiter']) {
    expect(surface.reliefBound(sol.bodies.find((b) => b.id === id)!)).toBe(0)
  }
  const sphere = createOrbitStepper(sol, { height: () => 0 })
  const { dynamics } = createForecast(sol, {
    ...surface,
    height() {
      throw new Error('Unexpected terrain work')
    },
  })
  dynamics.predict(departure, 'earth', epoch, 'moon', capture)
  expect(dynamics.stats()).toMatchObject({ predictionBurns: 3, predictionEnd: 'horizon' })
  const radius = moon.radius + 100_000
  const orbit = {
    position: { x: radius, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(moon.mu / radius), z: 0 },
  }
  for (const [start, id] of [
    [departure, 'earth'],
    [orbit, moon.id],
  ] as const) {
    const ship = structuredClone(start)
    const control = structuredClone(start)
    const out = result()
    const seconds = 100_000 / 60
    dynamics.advance(ship, id, idle, epoch, seconds, true, out)
    sphere.advance(control, id, idle, epoch, seconds, true, result())
    expect(out).toEqual({ seconds, frameId: id, rails: true, reason: 'normal' })
    expect(ship).toEqual(control)
    expect(dynamics.stats().steps).toBe(sphere.stats().steps)
  }
  dynamics.dispose()
  sphere.dispose()
})
