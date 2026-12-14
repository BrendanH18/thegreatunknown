import { expect, it } from 'vitest'
import { solarSystem } from '../universe'
import type { Body, Frame, State, Vec3 } from './contracts'
import { createTangent } from './tangent'

const bodies = solarSystem().bodies
const earth = bodies.find((b) => b.id === 'earth')!
const venus = bodies.find((b) => b.id === 'venus')!
const uranus = bodies.find((b) => b.id === 'uranus')!
const still = { ...earth, spinRate: 0 }
const epochs = [-8e9, -123.25, 0, 21_074_220, 6e9]

function v(x = 0, y = 0, z = 0) {
  return { x, y, z }
}
function state(position = v(), velocity = v()): State {
  return { position, velocity }
}
function frame(id: string, parent: Frame | null = null): Frame {
  return { id, parent, ...state() }
}
function scale(a: Vec3, k: number) {
  return v(a.x * k, a.y * k, a.z * k)
}
function add(a: Vec3, b: Vec3) {
  return v(a.x + b.x, a.y + b.y, a.z + b.z)
}
function cross(a: Vec3, b: Vec3) {
  return v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
}
function unit(a: Vec3) {
  return scale(a, 1 / Math.hypot(a.x, a.y, a.z))
}
function near(a: Vec3, b: Vec3, tolerance: number) {
  expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(tolerance)
}

// Independent spherical geometry in the projected J2000 equator. Avoid
// quaternions, bodyRotation and differentiating the implementation's axes.
function analytic(body: Body, time: number, latitude: number, longitude: number) {
  const pole = body.pole
  const j = unit(cross(pole, v(1)))
  const i = cross(j, pole)
  const angle = body.primeMeridian + time * body.spinRate
  const zero = add(scale(i, Math.cos(angle)), scale(j, Math.sin(angle)))
  const meridian = add(
    scale(zero, Math.cos(longitude)),
    scale(cross(pole, zero), Math.sin(longitude)),
  )
  const up = add(scale(meridian, Math.cos(latitude)), scale(pole, Math.sin(latitude)))
  const east = cross(pole, meridian)
  const north = add(scale(pole, Math.cos(latitude)), scale(meridian, -Math.sin(latitude)))
  return { east, north, up }
}

it.each([earth, venus, uranus, still])(
  'matches tilted axes and signed speed on $name at $spinRate rad/s',
  (body) => {
    const latitude = -0.67,
      longitude = 2.12
    const direction = v(
      Math.cos(latitude) * Math.cos(longitude),
      Math.cos(latitude) * Math.sin(longitude),
      Math.sin(latitude),
    )
    const parent = frame(body.id)
    const patch = createTangent(body, parent, 42, direction, -27, 0)
    const { origin, east, north, up } = patch
    expect(origin.id).toBe(`local/${body.id}/42`)
    expect(origin.parent).toBe(parent)
    const radius = body.radius - 27
    const speed = radius * body.spinRate * Math.cos(latitude)
    direction.x = NaN // W5 may recycle its sample vector.
    for (const time of epochs) {
      patch.sample(time)
      const expected = analytic(body, time, latitude, longitude)
      near(east, expected.east, 3e-15)
      near(north, expected.north, 4e-15)
      near(up, expected.up, 3e-15)
      near(origin.position, scale(expected.up, radius), 3e-15 * radius)
      near(origin.velocity, scale(expected.east, speed), 3e-15 * Math.max(1, Math.abs(speed)))
      expect(Math.sign(speed)).toBe(body === earth ? 1 : body === still ? 0 : -1)
    }
  },
)

it('uses the same +Y fallback as bodyRotation at the projected meridian cutoff', () => {
  const pole = v(1 - 1e-13, 0, 1e-8 * (1 - 1e-14))
  const body = { ...still, primeMeridian: 0, pole }
  const patch = createTangent(body, frame(body.id), 0, v(1), 0, 0)
  near(patch.up, v(0, 1), 3e-13)
})

it.each([1, -1])('holds the pole at z=%i stationary while its axes and offsets turn', (sign) => {
  const parent = frame(uranus.id)
  const pole = createTangent(uranus, parent, 0, v(0, 0, sign), 0, 0)
  const nearby = createTangent(uranus, parent, 1, unit(v(-1e-11, -2e-11, sign)), 0, 0)
  const outside = createTangent(uranus, parent, 2, unit(v(0, 2e-8, sign)), 0, 0)
  const point = frame('point', parent)
  const local = state()
  const restored = state()
  for (const time of epochs) {
    pole.sample(time)
    nearby.sample(time)
    outside.sample(time)
    const expected = analytic(uranus, time, (sign * Math.PI) / 2, 0)
    near(pole.origin.position, scale(uranus.pole, sign * uranus.radius), 1e-8)
    near(pole.origin.velocity, v(), 1e-20)
    near(pole.north, expected.north, 3e-15)
    near(pole.east, expected.east, 3e-15)
    near(nearby.east, pole.east, 3e-11)
    near(nearby.north, pole.north, 3e-11)
    near(cross(nearby.east, nearby.north), nearby.up, 4e-15)
    pole.toInertial(state(v(32)), point)
    near(point.velocity, scale(expected.north, sign * 32 * uranus.spinRate), 2e-17)
    // The geographic basis turns 90° here. The same co-rotating point
    // must not acquire a velocity on crossing the convention boundary.
    near(outside.east, scale(expected.north, sign), 3e-15)
    outside.toLocal(point, local)
    near(local.velocity, v(), 1e-12)
    outside.toInertial(local, restored)
    near(restored.position, point.position, 4e-9)
    near(restored.velocity, point.velocity, 1e-15)
  }
})

it.each([-0.125, 0, 0.125])('removes anchor and off-axis transport once at spin %d', (spinRate) => {
  const body = { ...earth, radius: 8, pole: v(0, 0, 1), primeMeridian: 0, spinRate }
  const parent = frame(body.id)
  const patch = createTangent(body, parent, 0, v(1), 2, 0)
  const point = frame('point', parent)
  const local = state(v(3, 4, 6), v(1, 2, 3))
  patch.toInertial(local, point)
  expect(point.position).toEqual(v(16, 3, 4))
  expect(point.velocity).toEqual(v(3 - 3 * spinRate, 1 + 16 * spinRate, 2))
  const out = state()
  patch.toLocal(point, out)
  expect(out).toEqual(local)
  point.velocity = v(-3 * spinRate, 16 * spinRate, 0)
  patch.toLocal(point, out)
  near(out.velocity, v(), 1e-20)
})

it.each([earth, venus, uranus, still])(
  'preserves drag and contact during patch handover on $name at $spinRate rad/s',
  (body) => {
    const star = frame('star')
    star.position = v(1e21, -1e20, 9e20)
    const parent = frame(body.id, star)
    parent.position = v(149_597_870_700)
    parent.velocity = v(0, 30_000)
    const a = createTangent(body, parent, 0, unit(v(3, -4, 12)), 23, 0)
    const b = createTangent(body, parent, 1, unit(v(3.001, -4, 12)), 25, 0)
    const point = frame('point', parent)
    const restored = frame('restored', parent)
    const out = state()
    for (const time of epochs) {
      a.sample(time)
      b.sample(time)
      for (const input of [
        state(v(0.001, -0.007, 0.03), v(1e-6, 0, -0.01)),
        state(v(150, -8, 50000), v(-7800, 4, 37)),
      ]) {
        a.toInertial(input, point)
        a.toLocal(point, out)
        near(out.position, input.position, 4e-9)
        near(out.velocity, input.velocity, 5e-11)
        b.toLocal(point, out)
        b.toInertial(out, restored)
        near(restored.position, point.position, 4e-9)
        near(restored.velocity, point.velocity, 5e-11)
      }
    }
  },
)

it.each([earth, venus, uranus])(
  'matches the actual local motion of a passing point on $name',
  (body) => {
    const parent = frame(body.id)
    const patch = createTangent(body, parent, 0, unit(v(1, 3, -2)), 100, 0)
    const start = add(patch.origin.position, v(1200, -300, 450))
    const velocity = v(13, -21, 35)
    function at(t: number) {
      patch.sample(t)
      const point = { id: 'ship', parent, position: add(start, scale(velocity, t)), velocity }
      const out = state()
      patch.toLocal(point, out)
      return out
    }
    // Five-point central difference, cancelling the leading curvature error.
    const outer = add(at(-4).position, scale(at(4).position, -1))
    const inner = add(at(2).position, scale(at(-2).position, -1))
    near(at(0).velocity, scale(add(outer, scale(inner, 8)), 1 / 24), 3e-8)
  },
)

it('rejects invalid geometry, epochs and states without publishing partial results', () => {
  const parent = frame(earth.id)
  function make(overrides: Partial<Body> = {}, direction = v(1), height = 0, index = 0) {
    return createTangent({ ...earth, ...overrides }, parent, index, direction, height, 0)
  }
  for (const change of [
    { id: 'moon' },
    { radius: 0 },
    { pole: v() },
    { pole: v(0, 0, -1) },
    { pole: v(NaN) },
    { spinRate: Infinity },
    { primeMeridian: NaN },
  ])
    expect(() => make(change)).toThrow(RangeError)
  for (const direction of [v(), v(1, 1), v(Infinity), v(NaN)])
    expect(() => make({}, direction)).toThrow(RangeError)
  for (const height of [NaN, Infinity, -earth.radius])
    expect(() => make({}, v(1), height)).toThrow(RangeError)
  for (const index of [-1, 2.5, 2 ** 53]) expect(() => make({}, v(1), 0, index)).toThrow(RangeError)
  const patch = make()
  const before = structuredClone(patch.origin)
  for (const time of [NaN, Infinity]) expect(() => patch.sample(time)).toThrow(RangeError)
  expect(patch.origin).toEqual(before)
  const out = state(v(42), v(99))
  const point = frame('ship', parent)
  point.velocity.z = NaN
  expect(() => patch.toLocal(point, out)).toThrow(RangeError)
  expect(() => patch.toLocal(frame(earth.id), out)).toThrow(/Disconnected/)
  const cycle = { ...parent }
  cycle.parent = cycle
  expect(() => createTangent(earth, cycle, 0, v(1), 0, 0)).toThrow(/Cyclic/)
  expect(() => patch.toInertial(state(v(Infinity)), out)).toThrow(RangeError)
  expect(() => patch.toInertial(state(), state(out.position, out.position))).toThrow(RangeError)
  expect(out).toEqual(state(v(42), v(99)))
})
