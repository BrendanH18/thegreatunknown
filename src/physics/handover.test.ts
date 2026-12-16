import { Vector3 } from 'three'
import { expect, test } from 'vitest'
import { createLocalPose } from '../core/localPose'
import { preparePatch } from '../planet/ground/contact'
import { createShip } from '../ship'
import { createBoundary } from './boundary'
import { createHandover, epoch, lunarSite, tick } from './handover'
import { handoverArc } from './handoverArc'
import { handoverSurface } from './handoverSurface'

const zero = { x: 0, y: 0, z: 0 }
const initial = {
  position: { ...zero, z: 38.21 },
  velocity: { ...zero, z: -5 },
  angularVelocity: { ...zero },
  attitude: { ...zero, x: 1, w: 0 },
}

test('mesh rays reproduce interior and seam points on the actual C1106 patch', () => {
  const { moon, patch: p } = lunarSite()
  const job = preparePatch(moon.kind, moon.radius, 1106, new Vector3(1, 0.42, 0.2).normalize())
  let reference
  do reference = job.advance(128)
  while (!reference)
  expect(p.up).toEqual(reference.up)
  expect(p.vertices.every((v, i) => v === reference.vertices[i])).toBe(true)
  const ground = handoverSurface(moon, p)
  expect(ground.grade).toBeCloseTo(p.peakGrade, 14)
  expect(ground.rise).toBeGreaterThan(ground.grade * (moon.radius + p.height))
  const point = new Vector3()
  const vertex = (index: number) => new Vector3().fromArray(p.vertices, 3 * p.indices[index]!)
  let worst = 0
  for (let i = 0; i < p.indices.length; i += 3) {
    // The shared diagonal stays interior even in the outermost cells.
    const { x, y, z } = vertex(i + 1)
      .lerp(vertex(i + 2), 0.5)
      .lerp(vertex(i), i % 2 ? 0.25 : 0)
    point
      .copy(p.up)
      .multiplyScalar(moon.radius + p.height + z)
      .addScaledVector(p.east, x)
      .addScaledVector(p.north, y)
    const h = point.length() - moon.radius
    worst = Math.max(worst, Math.abs(ground.height(moon, point.normalize()) - h))
  }
  expect(worst).toBeLessThan(3e-9)
})

test('masked, stale, corrupt, beyond-edge and unknown data never become flat ground', () => {
  const { moon, patch: p } = lunarSite()
  const ground = handoverSurface(moon, p)
  const edge = new Vector3()
    .copy(p.up)
    .multiplyScalar(moon.radius + p.height)
    .addScaledVector(p.north, 16)
  expect(() => ground.height(moon, edge.normalize())).toThrow(/Outside/)
  expect(() => ground.height(moon, zero)).toThrow(/Outside/)
  expect(() => ground.height({ ...moon, id: 'earth' }, p.up)).toThrow(/Unknown/)
  expect(() => handoverSurface(moon, { ...p, seed: 1105 })).toThrow(/Different/)
  p.excluded[32767] = 1
  expect(() => handoverSurface(moon, p)).toThrow(/facet/)
  p.excluded[32767] = 0
  p.vertices[2] = p.vertices[5]! + 0.1
  expect(() => handoverSurface(moon, p)).toThrow(/grade/)
  p.vertices.fill(NaN)
  expect(() => handoverSurface(moon, p)).toThrow(/vertex/)
  expect(ground.height(moon, p.up)).toBeCloseTo(p.height, 8)
})

test('oblique spinning crossing replays out of order and refuses a partial search', async () => {
  const run = createHandover({
    ...initial,
    velocity: { ...zero, x: 1.1, z: -5 },
    angularVelocity: { ...zero, y: 0.09 },
  })
  try {
    const before = structuredClone(run.ship)
    const trial = run.preview(tick, 0.1)
    expect(trial.outcome).toBe('enter')
    expect(trial.next.attitude).not.toEqual(before.attitude)
    expect(trial.padAcceleration).toBeGreaterThan(0.65)
    expect(trial.bracketSeconds).toBeLessThanOrEqual(1e-5)
    await expect(run.advance(tick, 0.1, 2)).rejects.toThrow(/incomplete budget/)
    const shorter = run.preview(trial.seconds / 2, 0.1)
    expect(shorter.outcome).toBe('clear')
    expect(run.preview(tick, 0.1)).toEqual(trial)
    expect(run.ship).toEqual(before)
    expect(run.elapsed()).toBe(0)
    const { moon } = lunarSite()
    const arc = handoverArc(moon, before, trial.next, trial.seconds)
    const sample = structuredClone(arc.sample(shorter.seconds))
    arc.sample(0.8 * trial.seconds)
    expect(arc.sample(shorter.seconds)).toEqual(sample)
    expect(new Vector3().copy(sample.velocity).distanceTo(shorter.next.velocity)).toBeLessThan(1e-6)
    expect(new Vector3().copy(sample.position).distanceTo(shorter.next.position)).toBeLessThan(1e-7)
    const changed = structuredClone(trial.next)
    changed.attitude.w += 0.01
    expect(() => handoverArc(moon, before, changed, trial.seconds)).toThrow(/attitude/)
    changed.angularVelocity.y += 0.1
    expect(() => handoverArc(moon, before, changed, trial.seconds)).toThrow(/spin/)
    trial.next.velocity.z += 0.1
    expect(() => handoverArc(moon, before, trial.next, trial.seconds)).toThrow(/acceleration/)
  } finally {
    run.dispose()
  }
})

test('invalidate both owners while contact is loading, without charging a speculative prefix', async () => {
  const run = createHandover(initial)
  const before = structuredClone(run.ship)
  const attempt = run.advance(tick, 0.1)
  expect(run.stats().pending).toBe(true)
  expect(() => run.preview(tick, 0)).toThrow(/Inactive/)
  run.dispose()
  await expect(attempt).rejects.toThrow(/Stale/)
  expect(run.elapsed()).toBe(0)
  expect(run.ship).toEqual(before)
  expect(run.stats().local).toBe(false)
  expect(() => run.preview(tick, 0)).toThrow(/Inactive/)
})

test('refuse excessive rates or insufficient swept margin even with all initial pads in bounds', () => {
  for (const [pose, why] of [
    [{ velocity: { ...zero, z: -13 } }, /Fast/],
    [{ angularVelocity: { ...zero, x: 0.21 } }, /Fast/],
    [{ position: { ...initial.position, y: 3.98 }, velocity: { ...zero, y: 2 } }, /Uncovered/],
  ] as const) {
    const run = createHandover({ ...initial, ...pose })
    try {
      expect(() => run.preview(tick, 0)).toThrow(why)
      expect(run.elapsed()).toBe(0)
      expect(run.ship.fuel).toBe(18000)
    } finally {
      run.dispose()
    }
  }
})

test('on the rotating mesh an ascending centre alone cannot release descending or grazing pads', () => {
  const { moon, system, patch } = lunarSite()
  const surface = handoverSurface(moon, patch)
  const boundary = createBoundary(system, moon.id, surface, surface.rise)
  const parent = { id: moon.id, position: zero, velocity: zero, parent: null }
  const bridge = createLocalPose(moon, parent, 0, patch.up, patch.height, epoch)
  const ship = createShip(moon.id, initial)
  function decision(up: number, east: number, spin: number) {
    bridge.toInertial(
      {
        ...initial,
        position: { ...zero, z: 49 },
        velocity: { ...zero, x: east, z: up },
        angularVelocity: { ...zero, x: spin },
      },
      ship,
    )
    const result = boundary.departure(ship, epoch)
    expect(result.padClearance).toBeGreaterThan(40)
    return result.outcome
  }
  expect(decision(0.1, 0, 0)).toBe('release')
  expect(decision(0.1, 0, 0.1)).toBe('hold')
  expect(decision(0.01, 2, 0)).toBe('hold')
  expect(decision(-1, 0, 0)).toBe('hold')
})
