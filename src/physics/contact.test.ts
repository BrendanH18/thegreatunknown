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

it('retries a failed initialization once for all later callers', async () => {
  const lost = await Promise.allSettled([open(), open()])
  expect(lost.map((r) => r.status)).toEqual(['rejected', 'rejected'])
  expect(runtime.calls).toBe(1)
  runtime.broken = false
  for (const rig of await Promise.all([open(), open()])) rig.dispose()
  ;(await open()).dispose()
  expect(runtime.calls).toBe(2)
})
