import { expect, it } from 'vitest'
import type { Body, Frame, Quaternion, State, Vec3 } from './contracts'
import { positionReader, relativePosition } from './frames'
import { bodyRotation, relativeState } from './index'

const au = 149_597_870_700
function vector(x = 0, y = 0, z = 0) {
  return { x, y, z }
}
function frame(parent: Frame | null, position = vector(), velocity = vector()) {
  return { id: 'frame', parent, position, velocity }
}

it('translates both ways in parallel axes and excludes the entire common path', () => {
  const root = frame(null)
  const star = frame(root, vector(1e20, -1e21, 1e20))
  const planet = frame(star, vector(au, -au, au), vector(10000, -5000, 30))
  const surface = frame(planet, vector(20, 30, 40), vector(10, 0, 2))
  const a = frame(surface, vector(1, 2, 3), vector(1, 2, 3))
  const b = frame(planet, vector(3, 5, 7), vector(8, 4, 3))
  const out: State = frame(null)
  relativeState(a, b, out)
  expect(out.position).toEqual(vector(18, 27, 36))
  expect(out.velocity).toEqual(vector(3, -2, 2))
  relativeState(b, a, out)
  expect(out.position).toEqual(vector(-18, -27, -36))
  expect(out.velocity).toEqual(vector(-3, 2, -2))
  relativeState(surface, a, out)
  expect(out.position).toEqual(vector(-1, -2, -3))
  relativeState(a, a, out)
  expect(out.position).toEqual(vector())
  expect(out.velocity).toEqual(vector())
})

it('retains tiny residuals when large offsets on distinct paths cancel', () => {
  const root = frame(null)
  const a = frame(root, vector(au), vector(30000))
  const b = frame(root, vector(au), vector(30000))
  const child = frame(a, vector(1e-6), vector(1e-13))
  const out = frame(null)
  relativeState(child, b, out)
  expect(out.position.x).toBe(1e-6)
  expect(out.velocity.x).toBe(1e-13)
})

it('keeps small offsets in both directions when only one path contributes', () => {
  const root = frame(null, vector(1e22, 1e22, 1e22))
  const outer = frame(root, vector(au, -au, 0), vector(-30000, 30000, 0))
  const inner = frame(outer, vector(-au, au, 0), vector(30000, -30000, 0))
  const tip = frame(inner, vector(1e-6, -1e-6, -0), vector(-1e-13, 1e-13, 0))
  const out = frame(null)
  relativeState(root, tip, out)
  expect(out.position).toEqual(vector(-1e-6, 1e-6, 0))
  expect(out.velocity).toEqual(vector(1e-13, -1e-13, 0))
  relativeState(tip, root, out)
  expect(out.position).toEqual(vector(1e-6, -1e-6, 0))
  expect(out.velocity).toEqual(vector(-1e-13, 1e-13, 0))
  // A one-edge translation can write over the input after reading it.
  relativePosition(inner, tip, tip.position)
  expect(tip.position).toEqual(vector(-1e-6, 1e-6, 0))
})

it('preserves an invalid first translation without contaminating the other axes', () => {
  const root = frame(null)
  const broken = frame(root, vector(Infinity, 2, -Infinity))
  const out = vector()
  relativePosition(broken, root, out)
  expect(out).toEqual(vector(NaN, 2, NaN))
})

it('matches the full compensated displacement without reading velocities', () => {
  const root = frame(null)
  const a = frame(root, vector(au, -au, au))
  const b = frame(root, vector(au, -au, au))
  const moon = frame(a, vector(1e-6, 2, -3))
  const reference = frame(null)
  relativeState(moon, b, reference)
  for (const node of [a, b, moon]) {
    Object.defineProperty(node, 'velocity', {
      get() {
        throw Error('Unexpected velocity read')
      },
    })
  }
  const out = vector()
  relativePosition(moon, b, out)
  expect(out).toEqual(reference.position)
  const read = positionReader(moon, b)
  read(out)
  expect(out).toEqual(reference.position)
  moon.position.x = -2e-6
  read(out)
  expect(out.x).toBe(-2e-6)
  expect(() => positionReader(moon, frame(null))).toThrow(/Disconnected/)
  expect(() => relativePosition(moon, frame(null), out)).toThrow(/Disconnected/)
  root.parent = a
  expect(() => positionReader(moon, moon)).toThrow(/Cyclic/)
  expect(() => relativePosition(moon, moon, out)).toThrow(/Cyclic/)
  expect(out).toEqual({ ...reference.position, x: -2e-6 })
})

it('keeps local detail from 10 m to 1 AU and back under a galactic offset', () => {
  const sun = frame(frame(null), vector(9e20, 1e21, -1e21))
  const earth = frame(sun, vector(au), vector(0, 30000))
  const ground = frame(earth, vector(6371000), vector(0, 460))
  const ship = frame(ground, vector(), vector(0, 2))
  const camera = frame(ship, vector(0.000001), vector(0, 1e-12))
  const out = frame(null)
  let maxError = 0
  for (let i = -2048; i <= 2048; i++) {
    const altitude = 10 * (au / 10) ** (1 - Math.abs(i) / 2048)
    ship.position.x = altitude
    relativeState(camera, ship, out)
    if (out.position.x !== 1e-6 || out.velocity.y !== 1e-12) throw new Error('Lost camera offset')
    relativeState(camera, ground, out)
    if (out.position.x !== altitude + 1e-6) throw new Error('Lost altitude')
    relativeState(sun, camera, out)
    const expected = au + 6371000 + altitude + 1e-6
    maxError = Math.max(maxError, Math.abs(out.position.x + expected))
  }
  expect(maxError).toBeLessThanOrEqual(2 * au * Number.EPSILON)
  expect(ship.position.x).toBe(10)
})

it('rejects disconnected trees and cycles above any apparent common ancestor', () => {
  const root = frame(null)
  const out = frame(null, vector(42))
  expect(() => relativeState(root, frame(null), out)).toThrow(/Disconnected/)
  const ring = frame(root)
  root.parent = frame(ring)
  expect(() => relativeState(root, root, out)).toThrow(/Cyclic/)
  expect(() => relativeState(frame(null), frame(ring), out)).toThrow(/Cyclic/)
  ring.parent = ring
  expect(() => relativeState(frame(ring), ring, out)).toThrow(/Cyclic/)
  expect(out.position.x).toBe(42)
})

const body: Body = {
  id: 'test',
  name: 'Test',
  parentId: null,
  kind: 'rocky',
  radius: 1,
  mass: 1,
  mu: 1,
  orbit: null,
  pole: vector(0, 0, 1),
  primeMeridian: 0,
  spinRate: 0,
  temperature: 10,
  composition: '',
  color: 0,
}

function cross(a: Vec3, b: Vec3) {
  return vector(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
}
function length(a: Vec3) {
  return Math.hypot(a.x, a.y, a.z)
}
function unit(a: Vec3) {
  const norm = length(a)
  return vector(a.x / norm, a.y / norm, a.z / norm)
}

// Independent oracle: construct the reference equator with cross products,
// then rotate the basis in its plane. Compare all three transformed axes.
function checkBasis(q: Quaternion, pole: Vec3, angle: number) {
  const east = cross(pole, vector(1))
  const y = unit(length(east) < 1e-8 ? cross(pole, vector(0, 1)) : east)
  const x = cross(y, pole)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const meridian = vector(c * x.x + s * y.x, c * x.y + s * y.y, c * x.z + s * y.z)
  const { x: i, y: j, z: k, w } = q
  expect(Math.hypot(i, j, k, w)).toBeCloseTo(1, 14)
  const axes = [
    vector(1 - 2 * (j * j + k * k), 2 * (i * j + k * w), 2 * (i * k - j * w)),
    vector(2 * (i * j - k * w), 1 - 2 * (i * i + k * k), 2 * (j * k + i * w)),
    vector(2 * (i * k + j * w), 2 * (j * k - i * w), 1 - 2 * (i * i + j * j)),
  ]
  for (const [index, expected] of [meridian, cross(pole, meridian), pole].entries()) {
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(axes[index]![axis]).toBeCloseTo(expected[axis], 12)
    }
  }
}

it('maps local axes for static, prograde and retrograde bodies including the pole cutoff', () => {
  const q = { x: 0, y: 0, z: 0, w: 0 }
  for (const pole of [
    body.pole,
    vector(0, 1),
    vector(1),
    vector(-1),
    unit(vector(-3, 4, 5)),
    unit(vector(1, 3e-9, 4e-9)),
    unit(vector(-1, -9e-9, 6e-9)),
    unit(vector(1, 1e-8)),
  ]) {
    for (const spinRate of [-0.1, 0, 0.07]) {
      for (const time of [-123.4, 0, 42, 8e9]) {
        bodyRotation({ ...body, pole, primeMeridian: -0.7, spinRate }, time, q)
        checkBasis(q, pole, -0.7 + time * spinRate)
      }
    }
  }
})
