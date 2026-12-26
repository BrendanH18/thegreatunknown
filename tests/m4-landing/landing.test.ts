import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { earthStand } from '../../src/ship/departure'
import { insertion, own } from '../../tools/flight/flying-return/owner'
import { reserve } from '../../tools/flight/landing-owner'
import { createRelease } from '../../tools/flight/earth-transfer'
import { prepareAir } from '../../tools/physics/air-resume'
import { check } from '../../tools/flight/earth-support/rig'
import type { ReleaseSequence } from '../../tools/flight/air-link'

const bits = new Uint8Array(gunzipSync(readFileSync('public/approach.bin')))
const open = createRelease(prepareAir)

function landAndLaunch(world: ReleaseSequence) {
  const gate = world.sample()
  const move = () => {
    const prev = world.sample()
    const accepted = world.step()
    const x = world.sample()
    if (x.phase === 'refused') throw Error(x.reason)
    check(
      accepted && x.tick === prev.tick + 1 && x.time === gate.time + x.contact.ticks / 60,
      'Clock',
    )
    check(!x.contact.stats.hull && x.fuel <= prev.fuel, 'Contact')
    if (x.offTicks > prev.offTicks) check(x.fuel === prev.fuel && !x.throttle, 'Unpowered')
    else check(x.fuel < prev.fuel && x.throttle > 0, 'Debit')
    return x
  }
  expect(world.depart(gate)).toBe(false)
  let hold = gate
  for (let i = 0; i < 2000 && hold.phase !== 'supported'; i++) hold = move()
  expect(hold.phase).toBe('supported')
  expect(hold.streak).toBeGreaterThanOrEqual(earthStand.ticks)
  expect(hold.ship.landed && hold.permitted && hold.departure).toBe(true)
  expect(world.step()).toBe(false)
  expect(world.sample()).toBe(hold)
  expect(world.depart(structuredClone(hold))).toBe(false)
  expect(world.sample()).toBe(hold)
  expect(world.depart(hold)).toBe(true)
  const armed = world.sample()
  expect(armed.ship).toEqual(hold.ship)
  expect(armed.tick).toBe(hold.tick)
  expect(world.depart(armed)).toBe(false)
  const first = move()
  expect(first.contact.stats.loadedPads).toBe(0)
  expect(first.contact.stats.padClearance).toBeGreaterThan(0)
  expect(first.contact.local.velocity.z).toBeGreaterThan(0)
  let exit = first
  for (let i = 1; i < 240 && exit.phase === 'departing'; i++) {
    exit = move()
    check(exit.contact.stats.firstLoad < 0 && !exit.contact.stats.loadedPads, 'Recontact')
  }
  expect(exit.phase).toBe('away')
  expect(exit.contact.stats.padClearance).toBeGreaterThanOrEqual(5)
  expect(exit.contact.stats.separationSeconds).toBeGreaterThan(1)
  expect(exit.ship.landed).toBe(false)
  console.info('Earth departure', {
    idleTicks: hold.offTicks,
    loaded: hold.contact.stats.loadedPadMask,
    nearby: hold.contact.stats.nearPadMask,
    drift: hold.driftMetres,
    depth: hold.peakDepth,
    firstUpNs: first.contact.stats.upNs,
    paidTicks: exit.tick - hold.tick,
    fuelSpent: hold.fuel - exit.fuel,
    exitGap: exit.contact.stats.padClearance,
  })
  return exit
}

it.each([
  { start: 1, input: 'coast' },
  { start: 60, input: 'burn' },
  { start: 180, input: 'coast' },
  { start: 1620, input: 'coast' },
  { start: 1800, input: 'coast' },
  { start: 1813, input: 'coast' },
  { start: 1098, input: 'coast' },
  { start: 840, input: 'coast' },
  { start: 1080, input: 'coast' },
  { start: 700, input: 'roll' },
])(
  'lands, holds and lifts from the actual orbit at tick $start ($input)',
  async ({ start, input }) => {
    const live = insertion()
    const root = own(live)
    const life = new AbortController()
    try {
      for (let i = 0; i < start; i++) {
        const burn = input === 'burn' && i < 6
        live.t.nav.controls.roll = input === 'roll' && i >= 20 && i < 25 ? 1 : 0
        check(root.advance(burn ? 1 : 0, burn ? 0.08 : 0), 'Orbit')
      }
      const held = root.hold()
      expect(held.ticks).toBe(start)
      expect(held.ship.fuel < 18000).toBe(input !== 'coast')
      const session = root.claim(await root.prepare(held, bits, life.signal), held)
      const { guide, owner } = session
      const land = reserve(session)(bits, open, life.signal)
      check(guide.send('begin', guide.sample()), 'Begin')
      for (let i = 0; i < 50000; i++) {
        guide.step(input === 'roll' ? 8 : 64, 8)
        const x = guide.sample()
        if (x.phase === 'gate' || x.phase === 'refused') break
        const action =
          guide.waiting() ??
          (x.phase === 'offer' ? 'descend' : x.phase === 'checkpoint' ? 'lower' : null)
        if (action) check(guide.send(action, x), action)
      }
      const gate = guide.sample()
      expect(live.t.ports!.stats()).toMatchObject({ port: 'Meridian', fenderContacts: 0 })
      expect(gate.phase, gate.notice).toBe('gate')
      const world = await land(bits, owner, gate, life.signal)
      try {
        expect(world.sample().ship).toEqual(gate.ship)
        const exit = landAndLaunch(world)
        expect(world.transfer(structuredClone(exit), 'ascent')).toBeUndefined()
        const air = world.transfer(exit, 'ascent')
        check(air, 'No air grant')
        try {
          expect(air.exit).toBe(exit)
          expect(air.sample()).toBeUndefined()
          expect(world.transfer(exit, 'ascent')).toBeUndefined()
          expect(air.step()).toBe(true)
          const next = air.sample()!
          expect(next.tick).toBe(exit.tick + 1)
          expect(next.ship.fuel).toBeLessThan(exit.fuel)
          expect(next.padGap).toBeGreaterThan(exit.contact.stats.padClearance)
          life.abort()
          expect(air.step()).toBe(false)
        } finally {
          air.dispose()
        }
      } finally {
        world.dispose()
      }
    } finally {
      life.abort()
      root.dispose()
    }
  },
  90000,
)
