import { expect, test } from 'vitest'
import { createLocalPose } from '../core/localPose'
import { createShip, createPilot } from '../ship'
import { lunarSite, tick } from './handover'
import { createSurfaceSession } from './surfaceSession'

const zero = { x: 0, y: 0, z: 0 }
const { patch, moon } = lunarSite()
function input(x = 0, z = 38.21, vx = 0, fuel = 2400) {
  const time = 21095266.7
  const bridge = createLocalPose(
    moon,
    { id: moon.id, position: zero, velocity: zero, parent: null },
    0,
    patch.up,
    patch.height,
    time,
  )
  const ship = createShip('moon', { position: zero, velocity: zero })
  bridge.toInertial(
    {
      position: { ...zero, x, z },
      velocity: { ...zero, x: vx, z: -5 },
      angularVelocity: zero,
      attitude: { ...zero, x: 1, w: 0 },
    },
    ship,
  )
  ship.fuel = fuel
  const pilot = createPilot()
  pilot.refresh(ship, 0)
  pilot.dispose()
  const owner = { ship, time, generation: 3 }
  const expected = { ...structuredClone(owner), owner, site: { ...bridge.origin.position } }
  return { owner, expected }
}

test('require independent, current, exclusive evidence for one rotating site', () => {
  const { owner, expected } = input()
  expect(() => createSurfaceSession({ ...owner }, expected)).toThrow(/owner/)
  expect(() => createSurfaceSession(owner, { ...expected, ship: owner.ship })).toThrow(/owner/)
  expect(() => createSurfaceSession(owner, { ...expected, generation: 2 })).toThrow(/generation/)
  expect(() => createSurfaceSession(owner, { ...expected, time: owner.time + tick })).toThrow(
    /owner/,
  )
  expect(() => createSurfaceSession(owner, { ...expected, site: zero })).toThrow(/site/)
  const s = createSurfaceSession(owner, expected)
  expect(() => createSurfaceSession(owner, expected)).toThrow(/owner/)
  const other = { ...owner }
  expect(() => createSurfaceSession(other, { ...expected, owner: other })).toThrow(/owner/)
  expect(() => s.release()).toThrow()
  expect(() => s.depart()).toThrow()
  s.dispose()
  s.dispose()
  expect(() => s.local()).toThrow()
})
test.each(['pose', 'time', 'generation', 'dispose', 'identity', 'site', 'snapshot'])(
  'discard a pending world after %s invalidation',
  async (change) => {
    const { owner, expected } = input()
    const s = createSurfaceSession(owner, expected)
    const pending = s.advance(0.1)
    expect(s.stats().pending).toBe(true)
    const duplicate = s.advance(0.1)
    expect(() => s.local()).toThrow(/pending/)
    expect(() => s.release()).toThrow(/pending/)
    if (change === 'pose') owner.ship.attitude.z += 1e-7
    if (change === 'time') owner.time += tick
    if (change === 'generation') owner.generation++
    if (change === 'identity') owner.ship = structuredClone(owner.ship)
    if (change === 'dispose') s.dispose()
    if (change === 'site') expected.site.x++
    if (change === 'snapshot') expected.ship.fuel++
    const reenter = s.advance(0.1)
    if (change === 'generation') owner.generation--
    const before = structuredClone(owner)
    expect(() => createSurfaceSession(owner, { ...expected, ...structuredClone(owner) })).toThrow(
      /owner/,
    )
    await expect(duplicate).rejects.toThrow(/pending/)
    await expect(reenter).rejects.toThrow(change === 'dispose' ? /pending/ : /Stale/)
    await expect(pending).rejects.toThrow(/Stale|Disposed/)
    expect(owner).toEqual(before)
    expect(s.stats()).toMatchObject({ accepted: 0, spentKg: 0, pending: false })
    s.dispose()
  },
)

test('reject unconvertible poses, uncertified coverage, missed entry and depleted thrust', async () => {
  const bad = input()
  bad.owner.ship.attitude.w = bad.expected.ship.attitude.w = 3
  expect(() => createSurfaceSession(bad.owner, bad.expected)).toThrow(/Unsupported/)
  const edge = input(3.98, 39, 2)
  expect(() => createSurfaceSession(edge.owner, edge.expected)).toThrow(/Uncovered/)
  for (const record of [input(0, 37), input(0, 39, 0, 0.001), input(3.8, 44, 4)]) {
    const { owner, expected } = record
    const s = createSurfaceSession(owner, expected)
    try {
      let count = 0
      for (;;) {
        const before = structuredClone(owner)
        try {
          await s.advance(0.1)
        } catch (error) {
          expect(String(error)).toMatch(/Unsafe sweep|Cutoff|Uncovered/)
          expect(owner).toEqual(before)
          expect(s.stats().ticks).toBe(count)
          break
        }
        expect(++count).toBeLessThan(10)
      }
    } finally {
      s.dispose()
    }
  }
})

test('charge the powered split just once and quarantine the last accepted local tick', async () => {
  const { owner, expected } = input()
  const s = createSurfaceSession(owner, expected)
  try {
    const { entry, hit, safe } = await s.advance(0.1)
    expect(hit.outcome).toBe('enter')
    expect(safe?.outcome).toBe('clear')
    expect(entry!.time).toBe(expected.time + hit.seconds)
    expect(owner.time).toBe(expected.time + tick)
    expect(expected.ship.fuel - owner.ship.fuel).toBeCloseTo((24000 * tick) / (450 * 9.80665), 10)
    const before = structuredClone(owner)
    const reading = s.read()
    s.patch().vertices.fill(NaN)
    Object.assign(s.read().velocity, { z: NaN })
    expect(s.read()).toEqual(reading)
    expect(() => s.depart()).toThrow(/support/)
    expect(() => s.release()).toThrow()
    expect(owner).toEqual(before)
    s.local()
    const accepted = structuredClone(owner)
    owner.generation++
    expect(() => s.local()).toThrow(/Stale/)
    owner.generation--
    expect(() => s.local()).toThrow(/Stale/)
    expect(owner).toEqual(accepted)
    expect(s.read().refusal).toMatch(/Stale/)
  } finally {
    s.dispose()
  }
})

test('a rejected C904 substep restores contact, motion, tank and time at the patch edge', async () => {
  const { owner, expected } = input(3.55, 38.35, 1)
  const session = createSurfaceSession(owner, expected)
  try {
    for (let i = 0; i < 6 && session.stats().phase === 'orbit'; i++) await session.advance(0.1)
    for (let i = 0; i < 40; i++) {
      const accepted = structuredClone(owner),
        before = session.read()
      try {
        session.local()
      } catch (error) {
        expect(String(error)).toContain('Outside patch envelope')
        expect(owner).toEqual(accepted)
        expect(session.read()).toEqual({ ...before, refusal: 'Outside patch envelope' })
        expect(() => session.local()).toThrow(/Outside patch envelope/)
        expect(() => session.release()).toThrow(/Outside patch envelope/)
        return
      }
    }
    throw Error('Lost the edge refusal')
  } finally {
    session.dispose()
  }
})

test('reject a replaced owner slot during load and retire the world before reacquisition', async () => {
  const { owner, expected } = input()
  const session = createSurfaceSession(owner, expected)
  const attempt = session.advance(0.1)
  expected.owner = { ...owner }
  await expect(attempt).rejects.toThrow(/Stale/)
  expect(owner.ship).toEqual(expected.ship)
  expect(session.stats().accepted).toBe(0)
  session.dispose()
  const second = createSurfaceSession(owner, { ...expected, owner })
  second.dispose()
})
