import { expect, it, vi } from 'vitest'
import { createLoop } from '../core'
import type { ShieldState } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { createTidalClock } from './tidalClock'

const dt = 1 / 60,
  time = 21074220
const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
const top = earth.atmosphere!.top
function start(
  numerical = true,
  altitude = 400000,
  radial = 0,
  thermal: ShieldState = { temperatureK: 300, shieldKg: 24, integrity: 1 },
) {
  const ship = createShip('earth', {
    position: { x: earth.radius + altitude, y: 0, z: 0 },
    velocity: { x: radial, y: 7700, z: 0 },
  })
  ship.dryMass = 5976 + thermal.shieldKg
  ship.integrity = thermal.integrity
  ship.heat = Math.min(1, (thermal.temperatureK - 300) / 1200)
  return createTidalClock({ ship, time, engineLevel: 0, thermal, numerical })
}

it.each([true, false])(
  'clips at the burn margin and replays the actual integrator after the drop (%s)',
  (numerical) => {
    const clock = start(numerical)
    const { ticks: t } = clock
    expect(t.planning.edit([{ time: time + 425, prograde: 5, normal: 0, radial: 0 }], time)).toBe(
      '',
    )
    expect(t.warp(100000)).toBe(true)
    expect(t.nav.warp).toBe(numerical ? 10000 : 100000)
    if (numerical) expect(clock.warpMessage()).toContain('limited to 10000×')
    t.tick(dt, 0)
    expect(clock.status()).toMatchObject({
      requested: 100000,
      rate: 1,
      accepted: 25,
      effective: 1500,
      rails: !numerical,
      transition: 'approaching burn',
    })
    expect(t.nav.rails).toBe(false)
    const before = structuredClone(t.ship)
    expect(t.present(0.5).time).toBe(time + 12.5)
    expect(clock.previewStats().rails).toBe(!numerical)
    expect(t.ship).toEqual(before)
    expect(t.warp(100000)).toBe(false)
    expect(clock.warpMessage()).toContain('burn')
    t.tick(dt, 0)
    expect(t.stats().accepted).toBe(dt)
    t.dispose()
  },
)

it('never repays dropped scheduler time, including across a warp stop and restart', () => {
  const { ticks: t } = start()
  t.planning.edit([{ time: time + 425, prograde: 10, normal: 0, radial: 0 }], time)
  t.warp(100000)
  const loop = createLoop({
    step: (s) => t.tick(s, 0),
    render: (a) => {
      t.present(a)
    },
  })
  loop.tick(0)
  loop.tick(1000)
  expect(loop.stats().droppedSeconds).toBe(52 / 60)
  expect(t.stats()).toMatchObject({ ticks: 8, warpDrops: 1 })
  expect(t.current().time - time).toBeCloseTo(25 + 7 * dt, 8)
  loop.stop()
  loop.tick(60000)
  expect(t.stats().ticks).toBe(8)
  t.pause(true)
  loop.tick(60100)
  expect(t.stats().ticks).toBe(8)
  t.pause(false)
  loop.tick(60117)
  expect(t.stats().ticks).toBe(9)
  loop.dispose()
  t.dispose()
})

it('charges only the powered boundary and refuses warp in gas and on attitude hold', () => {
  const clock = start(true, top + 1, -200)
  const { ticks: t } = clock
  t.hold('prograde')
  expect(t.warp(1000)).toBe(false)
  t.hold('manual')
  expect(t.warp(100000)).toBe(true)
  t.refresh(3)
  t.nav.controls.throttle = 1
  t.tick(dt, 3)
  expect(t.stats().reason).toBe('atmosphere')
  const h = t.stats().accepted
  expect(h).toBeCloseTo(0.005, 6)
  expect(t.ship.fuel).toBeCloseTo(18000 - (240000 * h) / (495 * 9.80665), 9)
  expect(t.entry.sample().bodyId).toBeNull()
  t.tick(dt, 3, 1)
  expect(t.entry.sample().bodyId).toBe('earth')
  expect(t.warp(2)).toBe(false)
  expect(clock.warpMessage()).toContain('atmosphere')
  t.dispose()
})

it('refuses stale upgrades and bad intervals without losing preview, gas or shield state', () => {
  const clock = start(true, 40000, -200, { temperatureK: 1200, shieldKg: 24, integrity: 1 })
  const { ticks: t } = clock
  t.nav.controls.throttle = 1
  t.tick(dt, 0, 2)
  const heat = t.entry.read()
  const lost = ((heat.convectiveWm2 - heat.radiativeWm2) * 8 * dt) / 40000000
  expect(lost).toBeGreaterThan(0)
  expect(t.ship.dryMass).toBeCloseTo(6000 - lost, 10)
  const read = () =>
    structuredClone({
      ship: t.ship,
      time: t.current().time,
      preview: t.present(0.5).ship,
      heat: t.entry.read(),
      air: t.entry.sample(),
      stats: t.stats(),
      accepted: clock.status(),
    })
  const before = read()
  expect(() => t.tick(dt, 1, 2)).toThrow()
  expect(() => t.tick(dt, 0, 4)).toThrow()
  expect(() => t.tick(2 * dt, 0)).toThrow()
  expect(() => t.refresh(-1)).toThrow()
  expect(read()).toEqual(before)
  t.tick(dt, 0, 2)
  expect(t.ship.fuel).toBeCloseTo(18000 - (240000 * dt * 2) / (450 * 9.80665), 9)
  t.dispose()
  expect(() => t.tick(dt, 0)).toThrow()
})

it('commits only the first vacuum hull failure and locks the clock', () => {
  const thermal = { temperatureK: 2400, shieldKg: 0, integrity: 0.02 }
  const clock = start(true, 400000, 0, thermal)
  const { ticks: t } = clock
  const { ticks: control } = start(true, 400000, 0, thermal)
  let elapsed = 0
  for (let tick = 1; tick <= 27; tick++) {
    expect(t.warp(100000)).toBe(false)
    expect(clock.warpMessage()).toContain('hull too hot')
    t.tick(dt, 0)
    control.tick(dt, 0)
    const { accepted, rate } = clock.status()
    expect(rate).toBe(1)
    expect(accepted).toBe(control.stats().accepted)
    if (tick < 27) expect(accepted).toBe(dt)
    else expect(accepted).toBeLessThan(dt)
    elapsed += accepted
    expect(t.current().time).toBe(time + elapsed)
    expect(t.entry.read()).toEqual(control.entry.read())
    expect(t.ship).toEqual(control.ship)
    expect(t.destroyed).toBe(tick === 27)
  }
  expect(elapsed).toBeCloseTo(0.44664835, 6)
  expect(t.stats()).toMatchObject({ ticks: 27, reason: 'hull destroyed' })
  expect(t.ship.fuel).toBe(18000)
  expect(t.warp(1)).toBe(false)
  t.pause(false)
  t.tick(dt, 0)
  expect(t.stats().ticks).toBe(27)
  t.dispose()
  control.dispose()
})

it('cancels stale projection work and lets an unarmed node expire at 1×', () => {
  const { ticks: t } = start()
  t.pause(true)
  t.planning.project(time)
  expect(t.planning.edit([{ time: time + 0.01, prograde: 1, normal: 0, radial: 0 }], time)).toBe('')
  expect(t.planning.stats.cancellations).toBe(1)
  expect(t.planning.arm(time, 0)).toContain('current projection')
  t.planning.close()
  t.pause(false)
  expect(t.warp(1000)).toBe(false)
  t.tick(dt, 0)
  expect(t.planning.message()).toContain('time passed')
  expect(t.nav.nodes).toHaveLength(0)
  expect(t.ship.fuel).toBe(18000)
  t.dispose()
})

it('retains accepted state and quarantines the numerical history on a post-solve rejection', () => {
  const clock = start(true, top + 4100, -350)
  const { ticks: t } = clock
  t.warp(100000)
  t.tick(dt, 0)
  expect(t.stats().reason).toBe('atmosphere')
  const read = () =>
    structuredClone({
      time: t.current().time,
      ship: t.ship,
      preview: t.present(0.5).ship,
      stats: t.stats(),
      shield: t.entry.read(),
      air: t.entry.sample(),
    })
  const saved = read()
  const last = clock.status()
  const prepare = t.entry.prepare
  vi.spyOn(t.entry, 'prepare').mockImplementationOnce((h, level) => {
    prepare(h, level)
    throw Error('rejected thermal candidate')
  })
  t.nav.controls.throttle = 1
  expect(() => t.tick(dt, 0)).toThrow('rejected thermal candidate')
  expect(clock.status()).toEqual({ ...last, failed: true })
  expect(read()).toEqual(saved)
  expect(() => t.tick(dt, 0)).toThrow('Inactive')
  expect(() => t.warp(1)).toThrow('Inactive')
  t.dispose()
})

it('lets guidance cancel after an engine change and leaves the unused node with the pilot', () => {
  const { ticks: t } = start()
  t.pause(true)
  expect(t.planning.edit([{ time: time + 90, prograde: 10, normal: 0, radial: 0 }], time)).toBe('')
  for (let i = 0; i < 10000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
  expect(t.planning.arm(time, 0)).toBe('')
  t.pause(false)
  expect(t.warp(1000)).toBe(false)
  t.refresh(1)
  t.tick(dt, 1)
  expect(t.planning.message()).toContain('cancelled')
  expect(t.ship.fuel).toBe(18000)
  expect(t.nav.nodes).toHaveLength(1)
  expect(t.nav.controls.throttle).toBe(0)
  expect(t.ship.hold).toBe('manual')
  t.dispose()
})

it('uses stock warp when the option is omitted and rejects unrecognised requests', () => {
  const first = start()
  const ship = structuredClone(first.ticks.ship)
  first.ticks.dispose()
  const { ticks: t, status } = createTidalClock({ ship, time, engineLevel: 0 })
  expect(t.warp(999)).toBe(false)
  expect(t.warp(100000)).toBe(true)
  t.tick(dt, 0)
  expect(status()).toMatchObject({
    numerical: false,
    selected: 100000,
    rails: true,
    accepted: dt * 100000,
  })
  t.dispose()
})

it('keeps a rejected numerical epoch outside the live trial', () => {
  const first = start()
  const ship = structuredClone(first.ticks.ship)
  first.ticks.dispose()
  const clock = createTidalClock({ ship, time: 1e10, engineLevel: 0, numerical: true })
  expect(() => clock.ticks.tick(dt, 0)).toThrow('epoch')
  expect(clock.ticks.stats().ticks).toBe(0)
  expect(clock.status().accepted).toBe(0)
  clock.ticks.dispose()
})
