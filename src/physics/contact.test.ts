import type Rapier from '@dimforge/rapier3d-compat'
import { expect, it, vi } from 'vitest'
import { createContact } from './contact'
import { lunarSite } from './handover'

const runtime = vi.hoisted(() => ({ calls: 0, broken: true }))
vi.mock('@dimforge/rapier3d-compat', async (load) => {
  const rapier = await load<typeof Rapier>()
  return {
    ...rapier,
    init() {
      runtime.calls++
      return runtime.broken ? Promise.reject(Error('Lost runtime')) : rapier.init()
    },
  }
})

const zero = { x: 0, y: 0, z: 0 }
const { moon, patch } = lunarSite()
const gravity = moon.mu / (moon.radius + patch.height) ** 2
function open(position = { ...zero, z: 12 }, velocity = { ...zero, z: -1 }) {
  const attitude = { ...zero, x: 1, w: 0 }
  const initial = { position, velocity, attitude, spin: zero, kg: 8400, gravity }
  return createContact({ ...initial, radius: moon.radius }, patch, moon.spinRate)
}

function load(_: number, end: number) {
  return { end, kg: 8400, force: zero, torque: zero }
}

it('retries a failed initialization once for all later callers', async () => {
  const lost = await Promise.allSettled([open(), open()])
  expect(lost.map((r) => r.status)).toEqual(['rejected', 'rejected'])
  expect(runtime.calls).toBe(1)
  runtime.broken = false
  for (const rig of await Promise.all([open(), open()])) rig.dispose()
  ;(await open()).dispose()
  expect(runtime.calls).toBe(2)
})

it('restores the exact world, motion and readings after a rejected tick', async () => {
  const start = { ...zero, x: 3.6, z: 8.2 },
    drift = { ...zero, x: 1.5, z: -1 }
  const rig = await open(start, drift),
    twin = await open(start, drift)
  const tick = (world: typeof rig, commit?: () => void) => world.advance(1 / 60, load, commit)
  const read = (world: typeof rig) => structuredClone({ state: world.state, stats: world.stats() })
  try {
    let refused = false,
      loaded = false
    for (let i = 0; i < 60 && !refused; i++) {
      const before = read(rig)
      expect(() =>
        tick(rig, () => {
          throw Error('Denied debit')
        }),
      ).toThrow(/Denied|Outside/)
      expect(read(rig)).toEqual(before)
      try {
        tick(rig)
        tick(twin)
        expect(read(rig)).toEqual(read(twin))
        loaded ||= rig.stats().upNs > 0
      } catch (error) {
        expect(String(error)).toContain('Outside patch envelope')
        expect(read(rig)).toEqual(before)
        expect(() => tick(rig)).toThrow(/Outside patch envelope/)
        refused = true
      }
    }
    expect(refused && loaded).toBe(true)
  } finally {
    rig.dispose()
    twin.dispose()
  }
})
