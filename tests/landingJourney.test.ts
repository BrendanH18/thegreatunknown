import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { receive } from '../tools/cloud/api'
import { digest } from '../tools/cloud/storage'
import { afterEach, expect, it, vi } from 'vitest'
import type { FlightRecord, PortCommand } from '../src/core/contracts'
import { axis } from '../src/core/input-pads'
import { serialize } from '../src/game/archiveCodec'
import { assembler, authorize, pieces } from '../src/game/chunkedCodec'
import { currentRecord } from '../src/game/flightRecord'
import { createEphemeris } from '../src/physics'
import * as contact from '../src/physics/landingContact'
import * as terrain from '../src/planet/landingMap'
import { createDockPilot } from '../src/ship/dockPilot'
import { thrust } from '../src/ship/burn'
import { planMeeting } from '../src/physics/meeting'
import { solarSystem } from '../src/universe'
import {
  arrivalTime,
  arrive,
  circularStart,
  createCamera,
  createGroundCheck,
} from '../src/flight/arrival'
import { checkOrbit, flightSurface } from '../src/flight/journeyOrbit'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { createBackdrop } from '../src/flight/warm'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const seed = 1
const dt = 1 / 60
const signal = new AbortController().signal
const cleanup: (() => void)[] = []
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const close of cleanup.splice(0)) close()
  vi.unstubAllGlobals()
})

async function flight(bodyId = 'moon', record?: FlightRecord, opening?: 'orbit' | 'campaign') {
  const mode = opening === 'campaign' ? 'sol' : 'sandbox'
  const start =
    opening === 'campaign'
      ? {
          ...arrive(
            system.bodies.find((b) => b.id === 'earth')!,
            false,
          ),
          practice: false,
        }
      : opening === 'orbit'
        ? {
            time: arrivalTime,
            ship: circularStart(
              system.bodies.find((b) => b.id === bodyId)!,
              arrivalTime,
              104_000,
              0,
              0,
              90,
            ),
            practice: false,
          }
        : await nearSurfaceStart(
            system,
            seed,
            record ? undefined : { bodyId, site: null },
            record,
            signal,
          )
  const { t, ship, time, game, play, log, close } = openJourney(system, seed, mode, start, record)
  cleanup.push(close)
  const landing = t.landing!
  const step = () => {
    play.step(dt)
    log.switched()
  }
  async function until(done: () => boolean, seconds = 120) {
    let waits = 0
    for (let i = 0; !done() && i < seconds / dt; i++) {
      const before = t.current().time
      const kg = ship.fuel
      step()
      if (t.nav.paused) break
      if (t.stats().accepted === 0 && landing.local) {
        // Initialising the WASM engine cannot advance the game clock.
        expect(t.current().time).toBe(before)
        expect(ship.fuel).toBe(kg)
        if (++waits > 2000) throw Error('Contact solver did not start')
        await new Promise((resolve) => setTimeout(resolve, 2))
      }
    }
    expect(
      done(),
      JSON.stringify({
        ...landing.stats(),
        ...t.stats(),
        gap: landing.view()?.reading.gap,
        message: landing.view()?.message,
        phase: t.autopilot?.display.phase,
        last: play.read().message,
      }),
    ).toBe(true)
  }
  function save() {
    game.advance(t.current(), 0)
    log.observe()
    return log.snapshot()
  }
  return { landing, t, ship, log, play, step, until, save, time, game }
}

it('reuses a paused landing backdrop until the pilot moves the camera', async () => {
  const { t, ship, step, play } = await flight()
  const tree = createEphemeris(system)
  const camera = createCamera(tree, ship)
  const protect = createGroundCheck(flightSurface(seed))
  const backdrop = createBackdrop()
  function skip(alpha: number) {
    const session = play.present(alpha, 0)
    const f = session.flight
    tree.sample(f.time)
    const pose = camera(
      f.ship,
      'chase',
      920 / 620,
      session.settings.fov,
      play.look.yaw,
      play.look.pitch,
      undefined,
      false,
      f,
    )
    protect(pose, f)
    return backdrop.skip(session, true, false, pose)
  }
  for (let i = 0; i < 6; i++) {
    step()
    t.pause(true)
    expect(skip(0)).toBe(false)
    expect(skip(0.25)).toBe(true)
    expect(skip(0.7)).toBe(true)
    play.dispatch({ type: 'look', yaw: 0.2, pitch: 0.1 })
    expect(skip(0.8)).toBe(false)
    expect(skip(0.9)).toBe(true)
    play.dispatch({ type: 'recenter' })
    expect(skip(0.9)).toBe(false)
    expect(skip(0.9)).toBe(true)
    t.pause(false)
  }
})

it('keeps hover telemetry through pause without rearming a held control or cutting the assist', async () => {
  const { t, landing, play, step, ship } = await flight()
  step()
  const { throttle, reading } = landing.view()!
  expect(throttle).toBeGreaterThan(0)
  const { gap, vertical, east, north } = reading
  const { fuel } = ship
  const time = t.current().time
  play.dispatch({ type: 'pause' })
  play.dispatch({ type: 'hold', hold: 'manual' })
  play.dispatch({ type: 'abortBurn' })
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  step()
  expect(t.current().time).toBe(time)
  expect(t.nav.controls.throttle).toBe(0)
  expect(ship.fuel).toBe(fuel)
  expect(landing.view()).toMatchObject({
    mode: 'rate',
    throttle,
    reading: { gap, vertical, east, north },
  })
  play.dispatch({ type: 'pause' })
  // The display can refresh more than once before the next physics step.
  expect(landing.view()?.throttle).toBe(throttle)
  expect(landing.instruments()?.throttle).toBe(throttle)
  expect(t.nav.controls.throttle).toBe(0)
  expect(ship.fuel).toBe(fuel)
  step()
  expect(landing.view()?.throttle).toBeCloseTo(throttle, 3)
  expect(ship.fuel).toBeLessThan(fuel)
  play.dispatch({ type: 'abortBurn' })
  step()
  expect(landing.view()).toMatchObject({ mode: 'manual', throttle: 0 })
})

it('replaces paused throttle telemetry immediately on trim or Cut before the next step', async () => {
  const { t, landing, play, step } = await flight()
  landing.command({ type: 'mode', mode: 'level' })
  landing.command({ type: 'throttle', value: 0.25 })
  step()
  expect(landing.view()?.throttle).toBe(0.25)
  play.pause(true)
  expect(landing.view()?.throttle).toBe(0.25)
  play.pause(false)
  expect(landing.view()?.throttle).toBe(0.25)
  expect(t.nav.controls.throttle).toBe(0)
  landing.command({ type: 'throttle', value: 0 })
  expect(landing.view()?.throttle).toBe(0)
  landing.command({ type: 'throttle', value: 0.4 })
  expect(landing.view()?.throttle).toBe(0.4)
  play.pause(true)
  play.pause(false)
  landing.command({ type: 'cut' })
  expect(landing.view()).toMatchObject({ mode: 'manual', throttle: 0, throttleDemand: 0 })
  expect(t.nav.controls.throttle).toBe(0)
})

it('only reports terrain errors from the current primary and latest preparation', async () => {
  const map = terrain.createLandingMap(flightSurface(seed))
  let rejectOld!: (error: Error) => void
  let rejectCurrent!: (error: Error) => void
  vi.spyOn(map, 'prepare')
    .mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectOld = reject
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectCurrent = reject
        }),
    )
  vi.spyOn(terrain, 'createLandingMap').mockReturnValueOnce(map)
  const { landing, ship, time } = await flight('earth', undefined, 'orbit')
  landing.command({ type: 'toggle' })
  expect(landing.view()?.reading.bodyId).toBe('earth')
  ship.frameId = 'moon'
  landing.updateClock(time)
  expect(landing.view()?.reading.bodyId).toBe('moon')
  rejectOld(Error('Earth coast offline'))
  await Promise.resolve()
  expect(landing.view()?.message).toBe('')
  rejectCurrent(Error('Current map offline'))
  await Promise.resolve()
  expect(landing.view()?.message).toMatch(/Terrain data unavailable/)
  ship.frameId = 'mars'
  landing.updateClock(time)
  expect(landing.view()?.message).toBe('')
})

it('flies all 25 metres on manual power with the attitude and rate assists off', async () => {
  const { landing, ship, t, until, save } = await flight()
  const fuel = ship.fuel
  landing.command({ type: 'mode', mode: 'manual' })
  // Coast to walking speed, then tap the displayed hover throttle every
  // three seconds to account for mass loss. No velocity or attitude target.
  await until(() => landing.view()!.reading.vertical <= -0.5, 2)
  let nextTrim = 0
  await until(() => {
    if (ship.landed) return true
    if (t.current().time >= nextTrim) {
      expect(landing.view()!.mode).toBe('manual')
      expect(ship.hold).toBe('manual')
      expect(landing.aim).toBeNull()
      expect(t.autopilot?.engaged).toBe(false)
      landing.command({ type: 'throttle', value: landing.view()!.hover })
      nextTrim = t.current().time + 3
    }
    return false
  }, 90)
  expect(landing.view()?.phase).toBe('supported')
  expect(ship.fuel).toBeLessThan(fuel)
  expect(save()).toMatchObject({ version: 7, surface: { bodyId: 'moon' } })
})

it.each(['rejection', 'timeout'])(
  'keeps the ship flyable after a gear download %s',
  async (kind) => {
    const runtime = vi.spyOn(contact, 'landingRuntime')
    if (kind === 'rejection') runtime.mockRejectedValue(Error('Offline'))
    else runtime.mockReturnValue(new Promise(() => {}))
    const { landing, ship, t, until, step } = await flight()
    landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    step()
    expect(runtime).toHaveBeenCalledOnce()
    expect(landing.view()!.reading.gap).toBeGreaterThan(24)
    await until(() => landing.view()!.reading.gap < 3.2)
    vi.useFakeTimers()
    for (let i = 0; i < 60 && !landing.local; i++) step()
    expect(landing.view()?.phase).toBe('preparing')
    const fuel = ship.fuel
    const time = t.current().time
    await vi.advanceTimersByTimeAsync(10_001)
    vi.useRealTimers()
    expect(landing.view()?.phase).toBe('offline')
    expect(landing.local).toBe(false)
    expect(t.current().time).toBe(time)
    expect(ship.fuel).toBe(fuel)
    for (let i = 0; i < 180; i++) step()
    expect(landing.view()?.vertical).toBe(0)
    expect(landing.view()!.reading.gap).toBeGreaterThan(1)
    expect(t.nav.paused || t.contact || t.destroyed).toBe(false)
    expect(runtime).toHaveBeenCalledTimes(2)
    expect(ship.fuel).toBeLessThan(fuel)
    if (kind === 'timeout') {
      landing.command({ type: 'mode', mode: 'manual' })
      landing.command({ type: 'throttle', value: 0.5 })
      await until(() => landing.view()!.reading.gap > 25)
      expect(t.contact).toBe(false)
      expect(runtime).toHaveBeenCalledTimes(2)
    } else {
      runtime.mockRestore()
      landing.command({ type: 'retry' })
      landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
      await until(() => ship.landed)
      expect(landing.site()?.bodyId).toBe('moon')
    }
  },
)

// Run the same surface and station procedures on a stock campaign ship
// and on the fully upgraded Sandbox ship.
function expedition({
  landing,
  ship,
  t,
  until,
  save,
  game,
  log,
}: Awaited<ReturnType<typeof flight>>) {
  // The ship coasts between planning slices. Give the autopilot a repeatable
  // clock so each trip reaches the same terrain on fast and slow machines.
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 0.5))
  const tracker = t.missions!
  const ports = t.ports!
  const { engine, shield } = game.journal.upgrades
  function command(c: PortCommand) {
    const dt = t.portCommand(c, engine, shield)
    if (dt) game.advance(t.current(), dt)
    log.observe()
  }
  async function dock() {
    command({ type: 'mode', mode: 'approach' })
    await until(() => !!ports.display.reading?.ready, 170)
    command({ type: 'capture' })
    expect(ports.attached).toBe(true)
  }
  async function meetFarLantern() {
    expect(t.openPort({ createDockPilot, planMeeting })).toBe('')
    command({ type: 'quote' })
    expect(ports.frozen, ports.display.message).toBe(true)
    const trip = ports.display.quote!
    const before = ship.fuel
    command({ type: 'confirm' })
    expect(ship.fuel).toBe(before - trip.fuel)
    await dock()
    expect(ports.log.berth?.bodyId).toBe('moon')
  }
  async function refuelAndLeave() {
    command({ type: 'service' })
    command({ type: 'depart' })
    expect(ship.fuel).toBe(18000)
    command({ type: 'mode', mode: 'clear' })
    await until(() => ports.display.message.startsWith('Clear of arrays'), 220)
    expect(ports.display.reading!.offset).toBeGreaterThan(120)
    expect(ship.fuel).toBeLessThan(18000)
    expect(ship.fuel).toBeGreaterThan(17700)
    command({ type: 'close' })
  }
  async function lowerOrbit() {
    t.autopilot!.engage({ program: 'altitude', altitude: 104000 }, t.current().time)
    expect(t.autopilot!.engaged).toBe(true)
    await until(() => !t.autopilot?.engaged, 2400)
    expect(ports.stats().fenderContacts).toBe(0)
    expect(Math.abs(t.current().altitude - 104000)).toBeLessThan(120)
  }
  async function approach() {
    landing.command({ type: 'toggle' })
    landing.command({ type: 'mode', mode: 'approach' })
    expect(t.autopilot?.engaged).toBe(true)
    await until(() => !t.autopilot?.engaged, 1200)
    expect(landing.view()?.mode).toBe('approach')
    await until(() => landing.view()!.message.startsWith('Hover'), 120)
    expect(landing.view()!.reading.gap).toBeCloseTo(8, 0)
  }
  async function sampleAndLaunch(indices: readonly number[]) {
    const fuel = ship.fuel
    expect(landing.view()!.reading.hazard).toBe('')
    landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    await until(() => ship.landed)
    const surfaceFuel = ship.fuel
    expect(surfaceFuel).toBeLessThan(fuel)
    // Voyage records the first landing per world. The surface record
    // and field log identify the site on each successive visit.
    const grounded = currentRecord(save())
    expect(grounded.surface?.bodyId).toBe('moon')
    expect(grounded.voyage.events.filter((e) => e.kind === 'landing')).toHaveLength(1)
    landing.command({ type: 'disembark' })
    const walk = landing.field.display!
    const forward = { type: 'walk', forward: 1, strafe: 0, turn: 0, brisk: true } as const
    for (const index of [...indices, -1]) {
      landing.command({ type: 'guide', index })
      landing.command({ type: 'face' })
      landing.command(forward)
      await until(() => (index === -1 ? walk.canBoard : walk.canSample), 80)
      landing.command({ ...forward, forward: 0 })
      if (index < 0) break
      landing.command({ type: 'sample' })
      log.observe()
      expect(tracker.ledger.active!.proofs).toHaveLength(index + 1)
    }
    landing.command({ type: 'board' })
    expect(ship.fuel).toBe(surfaceFuel)
    landing.command({ type: 'launch' })
    await until(() => !landing.local && !ship.landed, 20)
    landing.command({ type: 'mode', mode: 'ascent' })
    await until(() => !landing.assisted, 900)
    const f = t.current()
    checkOrbit(system, ship, f.time)
    expect(f.orbit.periapsis).toBeGreaterThan(f.primary.body.radius + 16000)
    expect(f.orbit.apoapsis).not.toBeNull()
    expect(ship.fuel).toBeLessThan(surfaceFuel)
    expect(ship.fuel).toBeGreaterThan(0)
  }

  return {
    command,
    dock,
    refuelAndLeave,
    meetFarLantern,
    lowerOrbit,
    approach,
    sampleAndLaunch,
    tracker,
    ports,
  }
}

it('flies two paid lunar round trips with a refuelling stop and files both field reports', async () => {
  const run = await flight('moon', undefined, 'orbit')
  const { landing, t, save, game } = run
  const { approach, sampleAndLaunch, meetFarLantern, refuelAndLeave, lowerOrbit, tracker, ports } =
    expedition(run)
  const order = { kind: 'field', bodyId: 'moon', systemId: 'sun' } as const
  expect(tracker.accept(order, t.current(), game.journal, t.ports!.log, [])).toBe(
    'Ground truth accepted',
  )
  await approach()
  await sampleAndLaunch([0, 1])
  expect(tracker.ledger.active?.proofs).toMatchObject([
    { type: 'sample', index: 0 },
    { type: 'sample', index: 1 },
    { type: 'orbit' },
  ])
  expect(tracker.file(t.current().time)).toContain('+4 merit')
  const returned = await throughCloud(save())
  expect(returned.missions.reports).toMatchObject([{ kind: 'field', bodyId: 'moon' }])
  expect(returned.expedition.samples).toHaveLength(2)
  expect(returned.expedition.walker).toBeNull()

  // A second landing needs more fuel. Meet Far Lantern, fly the last
  // 160 m, refuel and leave the lane before making a retrograde burn.
  await meetFarLantern()
  await refuelAndLeave()
  expect(
    tracker.accept(
      { ...order, kind: 'transect' },
      t.current(),
      game.journal,
      ports.log,
      landing.field.samples,
    ),
  ).toBe('Second camp accepted')
  expect(tracker.ledger.active?.reference).toBe(1)
  await lowerOrbit()
  await approach()
  await sampleAndLaunch([0])
  expect(tracker.file(t.current().time)).toContain('+5 merit')
  expect(tracker.merit).toBe(9)
  const secured = await throughCloud(save())
  expect(secured.expedition.samples).toHaveLength(3)
  expect(secured.missions.reports.map((r) => r.kind)).toEqual(['field', 'transect'])
}, 75000)

it('delivers a sample to Far Lantern on the stock Sol ship after flying from Meridian', async () => {
  const run = await flight('earth', undefined, 'campaign')
  const { ship, t, game, until, save, landing } = run
  const {
    command,
    dock,
    approach,
    sampleAndLaunch,
    meetFarLantern,
    refuelAndLeave,
    lowerOrbit,
    tracker,
    ports,
  } = expedition(run)
  function accept(kind: 'shakedown' | 'circuit' | 'delivery') {
    const order = { kind, bodyId: ship.frameId, systemId: 'sun' }
    tracker.accept(order, t.current(), game.journal, ports.log, [])
    expect(tracker.ledger.active).toMatchObject({ ...order, proofs: [] })
  }
  expect(game.journal.upgrades.engine).toBe(0)
  accept('shakedown')
  expect(t.openPort({ createDockPilot, planMeeting })).toBe('')
  await dock()
  command({ type: 'fit', outfit: { finish: 'graphite', payload: 'spectrometer' } })
  command({ type: 'depart' })
  expect(tracker.file(t.current().time)).toContain('+2 merit')

  // The earlier visit cannot satisfy the first stop on this new circuit.
  accept('circuit')
  await dock()
  await refuelAndLeave()
  t.autopilot!.engage({ program: 'transfer', targetId: 'moon' }, t.current().time)
  expect(t.autopilot!.engaged).toBe(true)
  await until(() => !t.autopilot?.engaged, 3400)
  expect(ship.frameId).toBe('moon')
  expect(t.current().orbit.energy).toBeLessThan(0)
  await meetFarLantern()
  expect(tracker.file(t.current().time)).toContain('+6 merit')

  await refuelAndLeave()
  accept('delivery')
  await lowerOrbit()
  await approach()
  // The gentler flare ends a little east of the rough patch. Fly to
  // its edge and let Approach assess the site before settling.
  landing.command({ type: 'rate', vertical: 0, east: -0.35, north: 0 })
  await until(() => !!landing.view()!.reading.hazard, 30)
  landing.command({ type: 'mode', mode: 'approach' })
  await until(() => landing.view()!.message.startsWith('Hover'), 30)
  expect(landing.view()!.reading.hazard).toBe('Uneven ground')
  expect(landing.view()!.message).toContain('Rate')
  // Translate clear using the same Rate and Zero rates controls as the pilot.
  const start = t.current().time
  landing.command({ type: 'rate', vertical: 0, east: 1, north: 0 })
  await until(() => t.current().time >= start + 5, 6)
  landing.command({ type: 'rate', vertical: 0, east: 0, north: 0 })
  await until(() => Math.abs(landing.view()!.reading.east) < 0.01, 20)
  await sampleAndLaunch([0])
  expect(tracker.ledger.active?.proofs).toMatchObject([{ type: 'sample', index: 0 }])
  await meetFarLantern()
  expect(tracker.file(t.current().time)).toContain('+5 merit')
  expect(tracker.merit).toBe(13)
  expect(ship.fuel).toBeGreaterThan(0)
  const restored = await throughCloud(save())
  expect(restored.missions.reports.map((r) => r.kind)).toEqual(['shakedown', 'circuit', 'delivery'])
  expect(restored.shipLog.calls).toMatchObject([
    { bodyId: 'earth', count: 2 },
    { bodyId: 'moon', count: 2 },
  ])
  expect(restored.shipLog.berth?.bodyId).toBe('moon')
  expect(restored.expedition.samples).toHaveLength(1)
}, 75000)

it.each(['earth', 'mars'])(
  'holds on %s through cooling, restores a walk in atmosphere and leaves the pads',
  async (body) => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response(new Uint8Array(readFileSync('public/approach.bin')))),
    )
    const { landing, ship, t, until, save } = await flight(body)
    expect(t.inGas()).toBe(true)
    landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    await until(() => ship.landed)
    expect(t.entry.sample().bodyId).toBe(body)
    landing.command({ type: 'disembark' })
    const outside = landing.field.display!
    expect(outside.walker.bodyId).toBe(body)
    expect(outside.sites.length).toBeGreaterThan(0)
    landing.command({ type: 'face' })
    landing.command({ type: 'walk', forward: 1, strafe: 0, turn: 0, brisk: true })
    await until(() => outside.canSample, 30)
    landing.command({ type: 'sample' })
    // Restore the parked ship as if it were still hot from entry.
    const parked = save()
    const { voyage } = parked
    const { snapshot } = voyage
    const next = await flight(body, {
      ...parked,
      temperatureK: 900,
      voyage: { ...voyage, snapshot: { ...snapshot, ship: { ...snapshot.ship, heat: 0.5 } } },
    })
    expect(next.ship.landed).toBe(true)
    expect(next.t.entry.read().temperatureK).toBe(900)
    const restored = next.landing.field.display!
    expect(restored.walker).toEqual(outside.walker)
    expect(next.landing.field.samples).toHaveLength(1)
    next.landing.command({ type: 'guide', index: -1 })
    next.landing.command({ type: 'face' })
    next.landing.command({ type: 'walk', forward: 1, strafe: 0, turn: 0, brisk: true })
    await next.until(() => restored.canBoard, 30)
    expect(next.save().temperatureK).toBeLessThan(899.5)
    next.landing.command({ type: 'board' })
    next.landing.command({ type: 'launch' })
    await next.until(() => !next.landing.local && !next.ship.landed, 20)
    expect(next.t.inGas()).toBe(true)
    expect(next.ship.fuel).toBeLessThan(ship.fuel)
    expect(next.log.problem()).toMatch(/atmosphere/)
  },
  15000,
)

async function throughCloud(checkpoint: FlightRecord) {
  const { mode } = checkpoint.voyage.snapshot.journal
  const header = {
    mode,
    seed,
    revision: 1,
    time: checkpoint.voyage.snapshot.time,
  }
  const bytes = await serialize(header, checkpoint, signal)
  const payload = Buffer.from(bytes)
  async function* upload() {
    yield payload.subarray(0, 80)
    yield payload.subarray(80)
  }
  const received = await receive(upload(), payload.length, digest(payload), mode)
  const cloudCopy = gunzipSync(received.data.compressed)
  expect(cloudCopy).toEqual(payload)
  const downloaded = currentRecord(JSON.parse(cloudCopy.toString('utf8')).record)
  const streamed = assembler()
  for (const piece of pieces(header, downloaded)) streamed.append(piece)
  const verified = await authorize(
    mode,
    streamed.finish(header),
    {
      mode,
      seed,
      homeId: 'sun',
      generatorVersion: 1,
      star: async (id) => (id === 'sun' ? system.star : null),
      bodies: async (ids) =>
        ids.map((id) =>
          system.bodies.some((body) => body.id === id)
            ? { id, systemId: 'sun', landable: id === 'moon' }
            : null,
        ),
    },
    signal,
  )
  const record = currentRecord(verified)
  expect(record).toEqual(currentRecord(checkpoint))
  return record
}

it('walks to a real site, restores the expedition and returns to a still-supported ship', async () => {
  const { landing, play, ship, t, until, step, save, game } = await flight()
  const order = { kind: 'field', bodyId: 'moon', systemId: 'sun' } as const
  t.missions!.accept(order, t.current(), game.journal, t.ports!.log, [])
  expect(t.missions!.ledger.active?.kind).toBe('field')
  landing.command({ type: 'disembark' })
  expect(landing.field.display).toBeNull()
  landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await until(() => ship.landed)
  const kg = ship.fuel
  const parked = save()
  const station = landing.site()!
  expect(landing.shareSite()).toEqual({ latitude: station.latitude, longitude: station.longitude })
  landing.command({ type: 'disembark' })
  const out = landing.field.display!
  expect(out.canBoard).toBe(true)
  expect(out.sites.length).toBeGreaterThanOrEqual(3)
  expect(out.canSample).toBe(false)
  expect(t.current().excursion).toBe(out)
  expect(t.present(0).excursion).toBe(out)
  const walker = { ...out.walker }
  play.dispatch({ type: 'look', yaw: 1, pitch: -0.3 })
  expect(play.look.yaw).toBe(1)
  play.dispatch({ type: 'recenter' })
  expect(play.look).toEqual({ yaw: 0, pitch: 0 })
  expect(out.walker).toEqual(walker)
  expect(t.warp(100)).toBe(false)
  play.dispatch({ type: 'collect' })
  expect(out.message).toContain('Move within 2.5 m')
  expect(landing.field.samples).toHaveLength(0)
  landing.command({ type: 'launch' })
  landing.command({ type: 'throttle', value: 1 })
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  play.dispatch({ type: 'view', view: 'cockpit' })
  step()
  expect(play.read().view).toBe('chase')
  expect(t.nav.controls.throttle).toBe(0)
  expect(ship.landed).toBe(true)
  expect(ship.fuel).toBe(kg)

  const forward = { type: 'walk', forward: 1, strafe: 0, turn: 0, brisk: true } as const
  landing.command({ type: 'face' })
  landing.command(forward)
  play.dispatch({ type: 'collect' })
  await until(() => out.canSample, 30)
  expect(out.message).toBe('')
  const distance = out.walker.distance
  expect(distance).toBeGreaterThan(2)
  expect(out.canBoard).toBe(false)
  play.pause(true)
  play.dispatch({ type: 'collect' })
  expect(landing.field.samples).toHaveLength(0)
  step()
  play.pause(false)
  for (let i = 0; i < 30; i++) step()
  expect(out.walker.distance).toBe(distance)
  const selected = out.selected
  play.dispatch({ type: 'collect' })
  expect(out.message).toBe(out.sites[selected]!.finding)
  play.dispatch({ type: 'collect' })
  expect(out.message).toContain('Already sampled')
  // Delay observing the log until the next physics step. The original
  // collection time must survive validation and both storage codecs.
  step()
  const taken = landing.field.samples[0]!.time
  expect(t.current().time).toBeGreaterThan(taken)
  expect(t.missions!.ledger.active?.proofs).toMatchObject([
    { type: 'sample', index: 0, time: taken },
  ])
  expect(out.sites[selected]!.sampled).toBe(true)
  expect(landing.field.samples).toHaveLength(1)
  expect(landing.field.samples[0]).toMatchObject({
    bodyId: 'moon',
    kind: out.sites[selected]!.kind,
  })
  landing.command({ type: 'board' })
  expect(landing.field.display).toBe(out)
  expect(out.selected).toBe(-1)
  play.dispatch({ type: 'collect' })
  expect(out.message).toContain('Choose a site')
  expect(landing.field.samples).toHaveLength(1)
  // Share the landed ship's location even while its pilot is away.
  expect(landing.shareSite()!.latitude).toBeCloseTo(station.latitude, 6)
  expect(landing.shareSite()!.longitude).toBeCloseTo(station.longitude, 6)
  expect(landing.site()!.latitude).toBeCloseTo(station.latitude, 6)
  expect(landing.site()!.longitude).toBeCloseTo(station.longitude, 6)
  expect(parked.version === 7 && parked.expedition.samples).toEqual([])
  const checkpoint = save()
  const record = await throughCloud(checkpoint)
  expect(record.missions.active?.proofs).toMatchObject([{ type: 'sample', index: 0 }])
  // Older devices send the original v5 envelope, with all field data
  // present but no ship ledger. Verify both the direct and upgraded path.
  const v5 = {
    version: 5,
    voyage: record.voyage,
    surface: record.surface,
    temperatureK: record.temperatureK,
    shieldKg: record.shieldKg,
    expedition: record.expedition,
  } as const
  for (const archived of [v5, currentRecord(v5)]) {
    const restored = await flight('moon', archived)
    expect(restored.landing.field.display!.walker).toEqual(out.walker)
    const resaved = currentRecord(restored.save())
    expect(resaved.expedition).toEqual(record.expedition)
    expect(resaved.missions).toEqual({ active: null, reports: [] })
    expect(resaved.shipLog).toEqual({
      berth: null,
      calls: [],
      outfit: { finish: 'ivory', payload: 'standard' },
    })
  }
  const wrongBoots = { ...record.expedition.walker!, altitude: 10000 }
  const altered = { ...record, expedition: { ...record.expedition, walker: wrongBoots } }
  await expect(nearSurfaceStart(system, seed, undefined, altered, signal)).rejects.toThrow(
    /surface walk/i,
  )
  const next = await flight('moon', record)
  const back = next.landing.field.display!
  expect(back.walker).toEqual(out.walker)
  expect(back.speed).toBe(0)
  expect(back.sites[selected]!.sampled).toBe(true)
  next.landing.command({ type: 'guide', index: selected })
  next.landing.command({ type: 'sample' })
  expect(next.landing.field.samples).toHaveLength(1)
  next.landing.command({ type: 'guide', index: -1 })
  next.landing.command({ type: 'face' })
  next.landing.command(forward)
  await next.until(() => back.canBoard, 30)
  next.landing.command({ type: 'board' })
  expect(next.t.current().excursion).toBeNull()
  expect(next.ship.fuel).toBe(kg)
  expect(next.save()).toMatchObject({
    version: 7,
    expedition: { walker: null, samples: record.expedition.samples },
  })
  next.landing.command({ type: 'disembark' })
  const revisit = next.landing.field.display!
  expect(revisit.sites[selected]!.sampled).toBe(true)
  expect(revisit.selected).not.toBe(selected)
  expect(revisit.canBoard).toBe(true)
  next.landing.command({ type: 'board' })
  next.landing.command({ type: 'launch' })
  await next.until(() => !next.landing.local && !next.ship.landed, 20)
  expect(next.ship.fuel).toBeLessThan(kg)
  expect(next.landing.view()!.samples).toEqual(record.expedition.samples)
  expect(next.landing.view()!.sampleReport!(record.expedition.samples[0]!)).toEqual({
    world: 'Moon',
    finding: out.sites[selected]!.finding,
  })
  expect(record.expedition.walker).toEqual(out.walker)
  next.landing.command({ type: 'mode', mode: 'ascent' })
  await next.until(() => !next.landing.assisted, 900)
  const orbital = await throughCloud(next.save())
  expect(orbital.surface).toBeNull()
  expect(orbital.expedition).toEqual({ walker: null, samples: record.expedition.samples })
  // A duplicate measurement and returning to orbit cannot replace the missing second site.
  expect(orbital.missions).toEqual(record.missions)
}, 30000)

it('flies one paid surface journey, checks the archive, and launches into a bound orbit', async () => {
  const { landing, t, ship, log, until, save, time, step } = await flight()
  const fuel = ship.fuel
  expect(landing.view()?.reading.gap).toBeCloseTo(25, 3)
  expect(landing.view()?.mode).toBe('rate')
  landing.command({ type: 'rate', vertical: -0.45, east: 0, north: 0 })
  await until(() => landing.view()!.reading.gap < 5)
  const hold = landing.view()!.hover
  landing.command({ type: 'mode', mode: 'manual' })
  landing.command({ type: 'throttle', value: hold })
  landing.command({ type: 'close' })
  await until(() => ship.landed)
  expect(t.contact || t.destroyed).toBe(false)
  expect(t.nav.paused).toBe(false)
  expect(landing.view()?.phase).toBe('supported')
  expect(ship.fuel).toBeLessThan(fuel)
  const balance = ship.fuel
  const before = landing.site()!
  const position = { ...ship.position }
  expect(t.warp(100)).toBe(false)
  for (let i = 0; i < 600; i++) step()
  expect(t.current().time).toBeCloseTo(time + t.stats().ticks * dt, 5)
  expect(ship.fuel).toBe(balance)
  expect(ship.position).not.toEqual(position)
  expect(landing.site()!.longitude).toBeCloseTo(before.longitude, 5)
  expect(landing.site()!.latitude).toBeCloseTo(before.latitude, 5)
  expect(log.problem()).toBe('')
  const checkpoint = save()
  const record = await throughCloud(checkpoint)
  expect(record.surface?.bodyId).toBe('moon')
  const { voyage, surface, shieldKg, temperatureK } = record
  const earlier = { version: 4, voyage, surface, shieldKg, temperatureK } as const
  const migrated = await throughCloud(earlier)
  expect(earlier).not.toHaveProperty('expedition')
  expect(migrated.expedition).toEqual({ walker: null, samples: [] })
  const returned = await flight('moon', migrated)
  expect(returned.ship).toEqual(ship)
  returned.landing.command({ type: 'disembark' })
  expect(returned.landing.field.display?.canBoard).toBe(true)
  expect(record.voyage.events.filter((e) => e.kind === 'landing')).toHaveLength(1)
  const altered = { ...record, surface: { ...record.surface!, latitude: 20 } }
  await expect(nearSurfaceStart(system, seed, undefined, altered, signal)).rejects.toThrow(
    /landing site/i,
  )
  const drift = structuredClone(record)
  drift.voyage.snapshot.ship.velocity.y += 1
  await expect(nearSurfaceStart(system, seed, undefined, drift, signal)).rejects.toThrow(
    /landing site/i,
  )
  const second = await flight('moon', record)
  expect(second.ship).toEqual(ship)
  expect(second.landing.view()?.phase).toBe('supported')
  expect(second.t.current().time).toBe(t.current().time)
  second.landing.command({ type: 'launch' })
  await second.until(() => !second.landing.local && !second.ship.landed, 20)
  expect(second.ship.fuel).toBeLessThan(balance)
  second.landing.command({ type: 'mode', mode: 'ascent' })
  await second.until(() => !second.landing.assisted, 900)
  const f = second.t.current()
  checkOrbit(system, second.ship, f.time)
  expect(f.orbit.periapsis).toBeGreaterThan(f.primary.body.radius + 16000)
  expect(f.orbit.apoapsis).not.toBeNull()
  const orbital = second.save()
  expect(orbital.version === 7 && orbital.surface === null).toBe(true)
  expect(orbital.voyage.events.filter((e) => e.kind === 'landing')).toHaveLength(1)
  const orbit = second.t
  expect(orbit.openPort({ createDockPilot, planMeeting })).toBe('')
  second.play.dispatch({ type: 'collect' })
  expect(second.play.read().message).toBe('Close station controls first')
  const ports = orbit.ports!
  const tank = second.ship.fuel
  orbit.portCommand({ type: 'quote' }, 3)
  expect(ports.frozen, ports.display.message).toBe(true)
  const trip = ports.display.quote!
  orbit.portCommand({ type: 'confirm' }, 3)
  expect(orbit.current().time).toBe(trip.arrival)
  expect(second.ship.fuel).toBe(tank - trip.fuel)
  orbit.portCommand({ type: 'mode', mode: 'approach' }, 3)
  await second.until(() => !!ports.display.reading?.ready, 160)
  orbit.portCommand({ type: 'capture' }, 3)
  expect(ports.attached).toBe(true)
  second.play.dispatch({ type: 'collect' })
  expect(second.play.read().message).toBe('Depart the station first')
  const secured = await throughCloud(second.save())
  expect(secured.shipLog.berth?.bodyId).toBe('moon')
  expect(secured.voyage.events.filter((e) => e.kind === 'landing')).toHaveLength(1)
  expect(secured.voyage.snapshot.ship.fuel).toBeLessThan(tank - trip.fuel)

  expect(ship.landed).toBe(true)
}, 30000)

it.each(['moon', 'mars'])('rejects a hard impact on %s without recording support', async (body) => {
  const { t, ship, landing, until, log } = await flight(body)
  const fuel = ship.fuel
  landing.command({ type: 'cut' })
  await until(() => t.contact, 40)
  expect(t.endCause).toContain('Hard landing')
  expect(t.destroyed).toBe(true)
  expect(ship.integrity).toBe(0)
  expect(t.entry.read()).toMatchObject({ integrity: 0, hullWarning: 'destroyed' })
  expect(t.present(0).ship.integrity).toBe(0)
  t.pause(false)
  expect(t.nav.paused).toBe(true)
  expect(ship.fuel).toBe(fuel)
  expect(ship.landed).toBe(false)
  expect(landing.site()).toBeNull()
  expect(log.problem()).not.toBe('')
})

it('steering takes priority over a rate command in the very same tick', async () => {
  const { t, ship, landing, play, step } = await flight()
  const fuel = ship.fuel
  landing.command({ type: 'pace' })
  expect(landing.pace).toBe(4)
  const spin = ship.angularVelocity.x
  play.dispatch({ type: 'control', axis: 'pitch', value: 1 })
  step()
  expect(ship.angularVelocity.x).toBeGreaterThan(spin)
  expect(landing.view()?.mode).toBe('manual')
  expect(landing.pace).toBe(1)
  expect(t.nav.controls.pitch).toBe(1)
  expect(t.nav.controls.throttle).toBe(0)
  expect(ship.fuel).toBeLessThan(fuel)
  expect(ship.landed).toBe(false)
})

it.each([
  ['moon', 'settle'],
  ['mars', 'settle'],
  ['moon', 'drift'],
  ['moon', 'braking'],
  ['moon', 'lifting'],
  ['moon', 'climb'],
  ['moon', 'low hover'],
  ['mars', 'low hover'],
] as const)('hands a powered %s %s to the stick at upright hover trim', async (body, stage) => {
  const { t, landing, ship, play, step, until } = await flight(body)
  const deck = () => landing.view()!
  if (stage === 'low hover') {
    landing.command({ type: 'mode', mode: 'approach' })
    await until(() => deck().message === 'Hover · take control to land')
  } else if (stage === 'drift') {
    landing.command({ type: 'rate', vertical: 0, east: 2, north: 0 })
    await until(() => deck().reading.east >= 1.95)
    expect(deck().reading.tilt).toBeGreaterThan(1)
  } else {
    landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    if (stage === 'settle') await until(() => deck().reading.gap <= 12)
    else if (stage === 'braking') {
      await until(() => deck().reading.vertical < -0.48)
      landing.command({ type: 'rate', vertical: 0, east: 0, north: 0 })
      step()
      expect(deck().throttle).toBeGreaterThan(deck().hover + 0.05)
    } else {
      await until(() => ship.landed)
      landing.command({ type: 'launch' })
      await until(() => deck().reading.gap > (stage === 'lifting' ? 2 : 9))
      expect(landing.local).toBe(stage === 'lifting')
    }
  }
  const { fuel } = ship
  const {
    hover,
    throttle,
    reading: { vertical, gravity },
  } = deck()
  expect(throttle).toBeGreaterThan(0)
  expect(hover).toBe(((ship.dryMass + fuel) * gravity) / thrust)
  const pitch = axis(0.2)
  play.dispatch({ type: 'control', axis: 'pitch', value: pitch })
  step()
  expect(t.nav.controls).toMatchObject({ pitch, throttle: hover })
  expect(ship.hold).toBe('manual')
  expect(landing.aim).toBeNull()
  expect(deck().mode).toBe('manual')
  for (let i = 1; i < 15; i++) step()
  play.dispatch({ type: 'control', axis: 'pitch', value: 0 })
  for (let i = 15; i < 360; i++) step()
  expect(t.endCause).toBe('')
  expect(deck().throttle).toBe(hover)
  expect(deck().reading.gap).toBeGreaterThan(7)
  expect(Math.abs(deck().reading.vertical - vertical)).toBeLessThan(0.2)
  expect(fuel - ship.fuel).toBeGreaterThan(40)
})

it.each(['moon', 'mars'])(
  'Rate can arrest a fast %s Approach after a steering takeover',
  async (body) => {
    const { landing, t, play, step, until } = await flight(body)
    const ground = () => landing.view()!.reading
    landing.command({ type: 'rate', vertical: 10, east: 0, north: 0 })
    await until(() => ground().gap >= 280)
    landing.command({ type: 'rate', vertical: 0, east: 0, north: 0 })
    await until(() => Math.abs(ground().vertical) < 0.05)
    landing.command({ type: 'mode', mode: 'approach' })
    await until(() => ground().gap <= 100)
    expect(ground().vertical).toBeLessThan(-15)
    play.dispatch({ type: 'control', axis: 'pitch', value: axis(0.2) })
    for (let i = 0; i < 15; i++) step()
    play.release()
    expect(landing.view()!.mode).toBe('manual')
    // Leave three seconds from takeover to act on the warning.
    // Hover trim balances weight but does not arrest the descent.
    for (let i = 15; i < 180; i++) step()
    expect(ground().vertical).toBeLessThan(-15)
    landing.command({ type: 'mode', mode: 'rate' })
    await until(() => Math.abs(ground().vertical) < 0.05)
    expect(ground().gap).toBeGreaterThan(5)
    expect(t.endCause).toBe('')
  },
)

it.each(['manual', 'level'] as const)(
  'selecting %s during the last braking correction uses fresh hover trim',
  async (mode) => {
    const { landing, step, until } = await flight()
    landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    await until(() => landing.view()!.reading.vertical < -0.48)
    landing.command({ type: 'rate', vertical: 0, east: 0, north: 0 })
    await until(() => landing.view()!.reading.vertical > -0.08)
    step()
    const { hover, throttle } = landing.view()!
    expect(throttle).toBeGreaterThan(hover + 0.01)
    landing.command({ type: 'mode', mode })
    expect(landing.view()?.throttle).toBe(hover)
    landing.command({ type: 'close' })
    step()
    expect(landing.view()).toMatchObject({ mode, throttle: hover })
    expect(landing.reminder).toContain(mode === 'level' ? 'Level on' : 'Throttle set')
  },
)

it('hands off above the pads but keeps the engines off once the gear takes the load', async () => {
  const { landing, ship, play, step, until } = await flight()
  landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await until(() => landing.view()!.reading.gap < 2)
  expect(landing.view()).toMatchObject({ phase: 'contact', settling: false })
  const { hover } = landing.view()!
  play.dispatch({ type: 'control', axis: 'roll', value: 0.1 })
  step()
  expect(landing.view()).toMatchObject({ mode: 'manual', throttle: hover })
  play.release()
  landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await until(() => landing.view()!.settling)
  const { fuel } = ship
  play.dispatch({ type: 'control', axis: 'roll', value: 0.1 })
  step()
  expect(landing.trimmed).toBe(false)
  expect(landing.view()?.throttle).toBe(0)
  await until(() => ship.landed)
  expect(ship.fuel).toBe(fuel)
})

it('selecting Manual cannot start the engine while Rate turns upright with thrust off', async () => {
  const { landing, play, step, until } = await flight()
  landing.command({ type: 'cut' })
  play.dispatch({ type: 'control', axis: 'pitch', value: 1 })
  await until(() => landing.view()!.reading.tilt > 60, 5)
  play.release()
  landing.command({ type: 'mode', mode: 'rate' })
  step()
  expect(landing.view()?.message).toContain('thrust off')
  landing.command({ type: 'mode', mode: 'manual' })
  step()
  expect(landing.view()).toMatchObject({ mode: 'manual', throttle: 0 })
  expect(landing.trimmed).toBe(false)
})

it.each(['moon', 'mars'])(
  'hands over the last metre of %s Approach before the hover prompt',
  async (body) => {
    for (const [gap, input] of [
      [9, 'manual'],
      [8.4, 'level'],
      [8.2, 'stick'],
    ] as const) {
      const { landing, play, step, until, t } = await flight(body)
      landing.command({ type: 'mode', mode: 'approach' })
      await until(() => landing.view()!.reading.gap <= gap)
      const { hover, message } = landing.view()!
      expect(message).toMatch(/^Approach/)
      if (input === 'stick') play.dispatch({ type: 'control', axis: 'pitch', value: axis(0.2) })
      else landing.command({ type: 'mode', mode: input })
      step()
      expect(landing.view()).toMatchObject({
        mode: input === 'level' ? 'level' : 'manual',
        throttle: hover,
      })
      for (let i = 1; i < 15; i++) step()
      play.dispatch({ type: 'control', axis: 'pitch', value: 0 })
      for (let i = 15; i < 360; i++) step()
      expect(t.endCause).toBe('')
      expect(landing.view()!.reading.gap).toBeGreaterThan(5)
    }
  },
)

it.each([
  ['moon', 3, 0, 1],
  ['mars', 3, 0, 1],
  ['moon', 9, 0, 45],
  ['mars', 9, 0, 5],
  ['moon', 9, -0.5, 20],
  ['moon', 0, -5, 20],
  ['mars', 0, -5, 20],
] as const)(
  'keeps %s trim after a %d m launch and Rate %d coasts for %d ticks',
  async (body, height, vertical, ticks) => {
    const { t, landing, ship, play, step, until } = await flight(body)
    if (height) {
      landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
      await until(() => ship.landed)
      landing.command({ type: 'launch' })
      await until(() => landing.view()!.reading.gap >= height)
    }
    landing.command({ type: 'rate', vertical, east: 0, north: 0 })
    for (let i = 0; i < ticks; i++) step()
    const { hover, throttle, mode } = landing.view()!
    expect(mode).toBe('rate')
    expect(throttle).toBe(0)
    play.dispatch({ type: 'control', axis: 'pitch', value: axis(0.2) })
    step()
    expect(landing.view()).toMatchObject({ mode: 'manual', throttle: hover })
    for (let i = 1; i < 15; i++) step()
    play.dispatch({ type: 'control', axis: 'pitch', value: 0 })
    for (let i = 15; i < 360; i++) step()
    expect(t.endCause).toBe('')
    expect(landing.view()!.reading.gap).toBeGreaterThan(5)
  },
)

it.each(['moon', 'mars'])(
  'hands over the whole local %s Approach and lets Rate brake the descent',
  async (body) => {
    for (const [gap, input] of [
      [25, 'manual'],
      [16, 'stick'],
      [13, 'level'],
      [10.5, 'manual'],
    ] as const) {
      const { landing, t, play, step, until } = await flight(body)
      const deck = () => landing.view()!
      landing.command({ type: 'mode', mode: 'approach' })
      step()
      await until(() => deck().reading.gap <= gap)
      const { hover, throttle, reading } = deck()
      if (gap === 25) expect(throttle).toBe(0)
      else {
        expect(throttle).toBeGreaterThan(0)
        expect(reading.vertical).toBeLessThan(-1)
      }
      if (input === 'stick') play.dispatch({ type: 'control', axis: 'pitch', value: axis(0.2) })
      else landing.command({ type: 'mode', mode: input })
      step()
      expect(deck()).toMatchObject({
        mode: input === 'level' ? 'level' : 'manual',
        throttle: hover,
      })
      for (let i = 1; i < 15; i++) step()
      play.dispatch({ type: 'control', axis: 'pitch', value: 0 })
      expect(deck().throttle).toBe(hover)
      // Hover trim balances weight. The pilot still needs to stop any sink.
      landing.command({ type: 'mode', mode: 'rate' })
      await until(() => Math.abs(deck().reading.vertical) < 0.05)
      expect(deck().reading.gap).toBeGreaterThan(4)
      expect(t.endCause).toBe('')
    }
  },
)

it.each(['descent', 'ascent'] as const)(
  'leaves thrust off when steering during %s',
  async (stage) => {
    const { t, landing, ship, play, step, until } = await flight(
      'moon',
      undefined,
      stage === 'descent' ? 'orbit' : undefined,
    )
    step()
    if (stage === 'descent') {
      landing.command({ type: 'mode', mode: 'approach' })
      step()
      await until(() => t.nav.controls.throttle > 0)
      expect(t.autopilot?.engaged).toBe(true)
    } else {
      landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
      await until(() => ship.landed)
      landing.command({ type: 'launch' })
      await until(() => !landing.local)
      landing.command({ type: 'mode', mode: 'ascent' })
      step()
      await until(() => t.nav.controls.throttle > 0)
    }
    expect(t.nav.controls.throttle).toBeGreaterThan(0)
    play.dispatch({ type: 'control', axis: 'roll', value: 0.25 })
    step()
    expect(t.nav.controls).toMatchObject({ roll: 0.25, throttle: 0 })
    expect(t.autopilot?.engaged).toBe(false)
    expect(t.planning.display.guidance).toBeNull()
    expect(landing.assisted).toBe(false)
  },
)

it.each(['manual', 'level'] as const)(
  'selecting %s while holding thrust does not turn the temporary input into trim',
  async (mode) => {
    const { landing, play, t, step } = await flight()
    step()
    play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    step()
    expect(landing.view()).toMatchObject({ mode: 'manual', throttle: 1 })
    landing.command({ type: 'mode', mode })
    play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
    step()
    expect(t.nav.controls.throttle).toBe(0)
    expect(landing.view()).toMatchObject({ mode, throttle: 0 })
    expect(landing.trimmed).toBe(false)
    // The deck's throttle setting, unlike a held key, is persistent.
    landing.command({ type: 'throttle', value: 0.24 })
    landing.command({ type: 'mode', mode })
    play.release()
    step()
    expect(landing.view()).toMatchObject({ mode, throttle: 0.24 })
  },
)

it('does not restore hover power after a quick thrust tap or the last fuel is spent', async () => {
  const { t, landing, ship, play, step } = await flight()
  step()
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  play.dispatch({ type: 'control', axis: 'pitch', value: 0.1 })
  step()
  expect(t.nav.controls).toMatchObject({ pitch: 0.1, throttle: 0 })
  expect(landing.assisted).toBe(false)

  play.release()
  landing.command({ type: 'mode', mode: 'rate' })
  ship.fuel = 0.001
  t.refresh(3)
  step()
  expect(ship.fuel).toBe(0)
  play.dispatch({ type: 'control', axis: 'roll', value: 0.25 })
  step()
  expect(landing.view()).toMatchObject({ mode: 'manual', throttleDemand: 0, throttle: 0 })
  expect(landing.assisted).toBe(false)
})

it('allows manual steering while trimmed and cuts even with a hidden panel', async () => {
  const { t, play, step, landing } = await flight()
  landing.command({ type: 'mode', mode: 'manual' })
  landing.command({ type: 'throttle', value: 0.162 })
  landing.command({ type: 'close' })
  play.dispatch({ type: 'control', axis: 'pitch', value: 0.25 })
  step()
  expect(t.nav.controls.throttle).toBeCloseTo(0.162)
  expect(t.nav.controls.pitch).toBe(0.25)
  expect(landing.reminder).toMatch(/Throttle/)
  play.dispatch({ type: 'control', axis: 'pitch', value: 0 })
  play.dispatch({ type: 'disengage' })
  step()
  expect(t.nav.controls.throttle).toBe(0)
  expect(landing.assisted).toBe(false)
  landing.command({ type: 'mode', mode: 'rate' })
  step()
  expect(t.nav.controls.throttle).toBeGreaterThan(0)
  play.dispatch({ type: 'disengage' })
  step()
  expect(t.nav.controls.throttle).toBe(0)
  expect(landing.assisted).toBe(false)
})

it('keeps dry throttle demand separate from thrust through trim, pause and Cut', async () => {
  const { ship, t, landing, play, step } = await flight()
  ship.fuel = 0
  t.refresh(3)
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  step()
  expect(landing.view()).toMatchObject({ mode: 'manual', throttleDemand: 1, throttle: 0 })
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  step()
  expect(landing.view()?.throttleDemand).toBe(0)
  landing.command({ type: 'throttle', value: 0.73 })
  step()
  expect(landing.view()).toMatchObject({ throttleDemand: 0.73, throttle: 0 })
  play.pause(true)
  expect(landing.view()).toMatchObject({ throttleDemand: 0.73, throttle: 0 })
  play.pause(false)
  landing.command({ type: 'cut' })
  expect(landing.view()).toMatchObject({ throttleDemand: 0, throttle: 0 })
  step()
  expect(landing.view()).toMatchObject({ throttleDemand: 0, throttle: 0 })
  expect(ship.fuel).toBe(0)
})

it('keeps an empty ship supported and saveable after a launch refusal', async () => {
  const { landing, ship, save, until, step, t } = await flight()
  landing.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  await until(() => ship.landed)
  ship.fuel = 0
  t.refresh(3)
  const at = t.current().time
  landing.command({ type: 'launch' })
  step()
  expect(t.current().time).toBeGreaterThan(at)
  expect(landing.view()?.message).toMatch(/fuel|empty/)
  expect(landing.view()?.phase).toBe('supported')
  expect(ship.fuel).toBe(0)
  expect(save().voyage.snapshot.ship.landed).toBe(true)
})
