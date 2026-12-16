import { expect, it } from 'vitest'
import { createLocalPose } from '../core/localPose'
import { createProgression } from '../game'
import { lunarSite, neutral, tick } from '../physics/handover'
import { createPilot, createShip } from './index'
import { createLunarApproach } from './lunarApproach'

const { moon, patch } = lunarSite()
const zero = { x: 0, y: 0, z: 0 }
// Synthetic admission tests only. The browser probe flies both journeys.
function input(fuel = 18000) {
  const time = 22340158
  const bridge = createLocalPose(
    moon,
    { id: 'moon', position: zero, velocity: zero, parent: null },
    0,
    patch.up,
    patch.height,
    time,
  )
  const ship = createShip('moon', { position: zero, velocity: zero })
  bridge.toInertial(
    {
      position: { x: -229000, y: -1000, z: 49000 },
      velocity: { x: 1630, y: 8, z: 210 },
      angularVelocity: zero,
      attitude: { ...zero, w: 1 },
    },
    ship,
  )
  const game = createProgression('sandbox', 42)
  const journal = structuredClone(game.journal)
  game.dispose()
  const engineLevel = journal.upgrades.engine
  ship.fuel = fuel
  const pilot = createPilot()
  pilot.refresh(ship, engineLevel)
  pilot.dispose()
  return {
    state: { ship, journal, engineLevel, time },
    site: { ...bridge.origin.position },
    guide: createLunarApproach(moon, patch),
  }
}

it('requires explicit arming and clears the borrowed request on abort', () => {
  const { state, site, guide } = input()
  const before = structuredClone(state)
  expect(guide.plan(state, neutral)).toBeNull()
  expect(guide.arm(state, site)).toBe(true)
  expect(state).toEqual(before)
  state.ship.hold = 'target'
  const expected = structuredClone(state)
  const request = guide.plan(state, neutral)!
  expect(request.target.length()).toBeGreaterThan(1)
  guide.abort()
  expect(request.target.length()).toBe(0)
  expect(guide.plan(state, neutral)).toBeNull()
  expect(guide.arm(state, site)).toBe(false)
  expect(guide.status()).toMatchObject({ phase: 'aborted', hold: 'manual' })
  expect(state).toEqual(expected)
})

it.each([
  'stale',
  'level',
  'journal',
  'manual',
  'duplicate',
  'partial',
  'owner',
  'unplanned',
  'hold',
] as const)('latches %s on a live schedule', (cause) => {
  const { state, site, guide } = input()
  expect(guide.arm(state, site)).toBe(true)
  state.ship.hold = 'target'
  const controls = { ...neutral }
  if (cause === 'unplanned') expect(guide.accept(state)).toBe(false)
  if (cause === 'duplicate') expect(guide.plan(state, controls)).toBeTruthy()
  if (cause === 'stale') state.time += tick
  if (cause === 'level') state.engineLevel = 0
  if (cause === 'journal') state.journal = structuredClone(state.journal)
  if (cause === 'owner') state.ship = structuredClone(state.ship)
  if (cause === 'manual') controls.yaw = 0.1
  if (cause === 'hold') state.ship.hold = 'manual'
  if (cause === 'partial') {
    expect(guide.plan(state, controls)).toBeTruthy()
    state.time += tick / 2
    expect(guide.accept(state)).toBe(false)
  }
  expect(guide.plan(state, controls)).toBeNull()
  expect(guide.status()).toMatchObject({
    phase: cause === 'manual' ? 'aborted' : 'refused',
    pending: false,
    ticks: 0,
  })
  expect(guide.plan(state, neutral)).toBeNull()
})

it.each(['site', 'epoch', 'reserve', 'direction', 'ledger', 'engine', 'nan'] as const)(
  'rejects %s before steering',
  (cause) => {
    const { state, site, guide } = input(cause === 'reserve' ? 4673 : 18000)
    if (cause === 'site') site.x += 0.1
    if (cause === 'epoch') state.time += 0.1
    if (cause === 'direction') state.ship.velocity.x *= -1
    if (cause === 'ledger') state.ship.deltaV += 0.1
    if (cause === 'engine') state.engineLevel = 2
    if (cause === 'nan') state.ship.position.x = NaN
    expect(guide.arm(state, site)).toBe(false)
    expect(guide.status().phase).toBe('refused')
    expect(guide.plan(state, neutral)).toBeNull()
  },
)
