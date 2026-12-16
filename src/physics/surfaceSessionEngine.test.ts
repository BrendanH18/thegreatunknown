import { expect, test } from 'vitest'
import { createLocalPose } from '../core/localPose'
import { createPilot, createShip } from '../ship'
import { lunarSite, neutral, tick } from './handover'
import { createSurfaceSession } from './surfaceSession'

const zero = { x: 0, y: 0, z: 0 }
const { patch, moon } = lunarSite()

function fixture(engineLevel: number, fuel = 2400, z = 38.21) {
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
      position: { ...zero, z },
      velocity: { ...zero, z: -5 },
      angularVelocity: zero,
      attitude: { ...zero, x: 1, w: 0 },
    },
    ship,
  )
  ship.fuel = fuel
  const pilot = createPilot()
  pilot.refresh(ship, engineLevel)
  pilot.dispose()
  const owner = { ship, time, generation: 4, engineLevel }
  const admission = { ...structuredClone(owner), owner, site: { ...bridge.origin.position } }
  return { owner, admission, bridge }
}

test('require two matching own levels or the original omitted pair', () => {
  for (const level of [-1, 1.5, 4, NaN, Infinity, '0', null, undefined]) {
    const { owner, admission } = fixture(0)
    for (const record of [owner, admission]) Object.assign(record, { engineLevel: level })
    expect(() => createSurfaceSession(owner, admission)).toThrow(/level/)
  }
  const { owner, admission } = fixture(0)
  const initial = structuredClone(owner)
  expect(() => createSurfaceSession(owner, { ...admission, engineLevel: 1 })).toThrow(/level/)
  Reflect.deleteProperty(admission, 'engineLevel')
  expect(() => createSurfaceSession(owner, admission)).toThrow(/level/)
  expect(owner).toEqual(initial)
  Reflect.deleteProperty(owner, 'engineLevel')
  expect(() => createSurfaceSession(owner, { ...admission, engineLevel: 0 })).toThrow(/level/)
  const s = createSurfaceSession(owner, admission)
  expect(s.stats().engineLevel).toBe(0)
  owner.engineLevel = admission.engineLevel = 0
  expect(() => s.patch()).toThrow(/Stale/)
  s.dispose()
})

test('reject stale derived budget, tank and dry mass before leasing either identity', () => {
  const { owner, admission } = fixture(3)
  for (const patch of [
    { deltaV: fixture(0).owner.ship.deltaV },
    { dryMass: 5999 },
    ...[-1, NaN, Infinity, 18000.01].map((fuel) => ({ fuel })),
  ]) {
    const saved = { ...owner.ship }
    for (const ship of [owner.ship, admission.ship]) Object.assign(ship, patch)
    const initial = structuredClone(owner)
    expect(() => createSurfaceSession(owner, admission)).toThrow(
      Number.isNaN(owner.ship.fuel) ? /Stale/ : /Unsupported/,
    )
    expect(owner).toEqual(initial)
    for (const ship of [owner.ship, admission.ship])
      Object.assign(ship, { fuel: saved.fuel, deltaV: saved.deltaV, dryMass: saved.dryMass })
  }
  createSurfaceSession(owner, admission).dispose()
})

test.each(['owner', 'admission', 'identity', 'restore', 'dispose'])(
  'preserve a prior powered arc when entry is interrupted by %s',
  async (change) => {
    const { owner, admission, bridge } = fixture(3, 9000, 38.3)
    const s = createSurfaceSession(owner, admission)
    try {
      expect((await s.advance(0.1)).hit.outcome).toBe('clear')
      const accepted = structuredClone(owner)
      const previous = s.stats()
      const pending = s.advance(0.23)
      expect(s.stats().pending).toBe(true)
      if (change === 'owner') owner.engineLevel--
      if (change === 'admission') admission.engineLevel--
      if (change === 'identity') admission.ship = structuredClone(admission.ship)
      if (change === 'dispose') s.dispose()
      if (change === 'restore') {
        owner.engineLevel = admission.engineLevel = 2
        expect(() => s.local()).toThrow(/Stale/)
        owner.engineLevel = admission.engineLevel = 3
      }
      await expect(pending).rejects.toThrow(/Stale|Disposed/)
      owner.engineLevel = 3
      expect(owner).toEqual(accepted)
      expect(s.stats()).toEqual({
        ...previous,
        disposed: change === 'dispose',
        refusal: expect.stringMatching(/Stale|Disposed/),
      })
      await expect(s.advance(0)).rejects.toThrow()
    } finally {
      s.dispose()
    }
    bridge.sample(owner.time)
    createSurfaceSession(owner, {
      ...admission,
      ...structuredClone(owner),
      site: bridge.origin.position,
    }).dispose()
  },
)

test.each([0, 1, 2, 3])('meter the split, local force and cutoff at level %i', async (level) => {
  const exhaust = (450 + 15 * level) * 9.80665
  const { owner, admission } = fixture(level, 0.4)
  const s = createSurfaceSession(owner, admission)
  try {
    expect(s.stats()).toMatchObject({ engineLevel: level, throttle: 0 })
    const { entry, hit } = await s.advance(0.1)
    expect(entry!.ship.fuel).toBeCloseTo(0.4 - (24000 * hit.seconds) / exhaust, 12)
    expect(owner.ship.fuel).toBeCloseTo(0.4 - (24000 * tick) / exhaust, 12)
    expect(s.stats().throttle).toBe(0.1)
    s.local({ ...neutral, throttle: 0.2, yaw: -0.5 })
    expect(owner.ship.fuel).toBeCloseTo(0.4 - tick * (72000 / exhaust + 1500 / (300 * 9.80665)), 12)
    expect(s.stats().throttle).toBe(0.2)
    s.local({ ...neutral, throttle: 1 })
    expect(owner.ship.fuel).toBe(0)
    expect(owner.ship.deltaV).toBe(0)
    s.local({ ...neutral, throttle: 1 })
    expect(s.stats()).toMatchObject({ throttle: 0, ticks: 4, debits: 3, spentKg: 0.4 })
    expect(s.stats().meteredKg).toBeCloseTo(0.4, 12)
    expect(owner.time).toBe(admission.time + 4 * tick)
  } finally {
    s.dispose()
  }
})

test.each(['level', 'tank', 'override'])(
  'quarantine %s without publishing a new plume, time or debit',
  async (change) => {
    const { owner, admission } = fixture(2)
    const s = createSurfaceSession(owner, admission)
    try {
      await s.advance(0.1)
      s.land()
      const previous = s.read()
      if (change === 'level') Reflect.deleteProperty(owner, 'engineLevel')
      if (change === 'tank') owner.ship.fuel++
      const initial = structuredClone(owner)
      expect(() => s.local({ ...neutral, throttle: 1 })).toThrow(/Stale|override/)
      expect(s.read()).toEqual({ ...previous, refusal: expect.stringMatching(/Stale|override/) })
      expect(owner).toEqual(initial)
    } finally {
      s.dispose()
    }
  },
)
