import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../src/core'
import { portPose } from '../src/core/ports'
import { flightSurface } from '../src/flight/journeyOrbit'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { createMissionTracker } from '../src/game/missionTracker'
import { resolveReturns } from '../src/flight/missionRoutes'
import { buildMissionBoard } from '../src/game/missionBrief'
import { makePort, seatShip } from '../src/physics/ports'
import { planMeeting } from '../src/physics/meeting'
import { createDockPilot } from '../src/ship/dockPilot'
import { createActions } from '../src/flight/actions'
import { openGame, type Passage } from '../src/flight/journey'
import { trackFlight } from '../src/flight/journeyRecord'
import type { SceneLease } from '../src/flight/sceneBudget'
import { createLanding } from '../src/flight/landing'
import { createTicks } from '../src/flight/ticks'
import { createProgression, quoteJump, readHistory } from '../src/game'
import { createOrbitStepper } from '../src/physics'
import { createPilot } from '../src/ship'

const device = vi.hoisted(() => ({ autosave: undefined as { id: string } | undefined }))
// Keep the real journey, debit, arrival and history checks. No account,
// audio device, graphics context or server is needed to exchange the flights.
vi.mock('../src/cloud/player', () => ({
  createPlayer: () => ({
    archive: { inspect: async () => ({ revision: 0 }) },
    current: () => true,
    autosave: {
      protectExisting: vi.fn(),
      prepare: async () => null,
      read: async () => device.autosave,
    },
    dispose() {},
  }),
}))
vi.mock('../src/audio/flightSound', () => ({
  mountFlightSound: () => ({
    dispose() {},
    prepare: () => ({ audio: { dispose() {} }, commit() {} }),
  }),
}))
vi.mock('../src/flight/earthStream', () => ({ earthDecoder: () => ({ dispose() {} }) }))
vi.mock('../src/flight/view', () => ({
  taskWorker: vi.fn(),
  flightDisplay: () => ({ compact: false, settings: defaultSettings() }),
  openView: async (
    _route: unknown,
    _signal: unknown,
    _report: unknown,
    passage: Passage,
    _display: unknown,
    lease: SceneLease,
  ) => {
    lease.ticket.cancel()
    return makeView(passage)
  },
}))

let current: ReturnType<typeof makeView>
function makeView(passage: Passage) {
  const { mode, seed } = passage.voyage.authority
  const missions = createMissionTracker(
    passage.record && 'missions' in passage.record ? passage.record.missions : undefined,
  )
  const game = createProgression(mode, seed, passage.record?.voyage.snapshot.journal, missions)
  const surface = flightSurface(seed)
  const build = () => createOrbitStepper(passage.system, surface)
  const ticks = createTicks(
    passage.ship,
    passage.time,
    build(),
    build(),
    createPilot(),
    game.journal.upgrades.engine,
    undefined,
    passage.record && {
      temperatureK: passage.record.temperatureK,
      shieldKg: passage.record.shieldKg,
      integrity: passage.ship.integrity,
    },
    surface,
    passage.system,
    {
      createLanding,
      ...passage.landing,
      seed,
      missions,
      journal: game.journal,
      ...(passage.record &&
        'shipLog' in passage.record && {
          shipLog: passage.record.shipLog,
          expedition: passage.record.expedition,
        }),
    },
  )
  const settings = defaultSettings()
  const play = createActions(ticks, {
    game,
    settings,
    isolated: false,
    input: { read: vi.fn(), rebind: vi.fn(), stats: () => ({}), dispose: vi.fn() },
    audio: {
      update: vi.fn(),
      cue: vi.fn(),
      unlock: vi.fn(),
      stats: () => ({}),
      dispose: vi.fn(),
    },
    focus: vi.fn(),
    store: () => true,
    diagnostics: () => ({}),
  })
  const log = trackFlight(passage, game, ticks, play)
  const view = {
    passage,
    game,
    ticks,
    log,
    play: { ...play, settings },
    ready: () => true,
    canvas: { focus() {} },
    activate() {
      log.adopt()
      current = view
    },
    dispose() {
      log.dispose()
      play.dispose()
    },
    redraw() {},
  }
  return view
}

afterEach(() => vi.unstubAllGlobals())

async function startGame() {
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      hidden: false,
      querySelector: () => ({ style: {} }),
    }),
  )
  vi.stubGlobal('fetch', async (path: string) => {
    expect(['/catalogue/hyg-4.4.bin', '/approach.bin']).toContain(path)
    return new Response(readFileSync('public' + path))
  })
  const signal = new AbortController().signal
  const app = await openGame(signal, (error) => {
    throw error
  })

  return { app, signal }
}

it('restarts a chosen orbit at launch conditions after a saved flight or recovery', async () => {
  const { app, signal } = await startGame()
  try {
    const launch = { kind: 'new', mode: 'sandbox', seed: 27, orbit: 'jupiter' } as const
    await current.passage.exchange(launch, signal)
    const { passage, ticks, log } = current
    const ship = structuredClone(ticks.ship)
    expect(passage.retry).toEqual(launch)
    ticks.nav.controls.throttle = 1
    ticks.tick(1 / 60, 0)
    const record = log.snapshot()
    const time = record.voyage.snapshot.time
    expect(time).toBeGreaterThan(passage.time)
    expect(ticks.ship.fuel).toBeLessThan(ship.fuel)
    await passage.exchange(passage.retry!, signal)
    expect(current.ticks.ship).toEqual(ship)
    expect(current.passage.time).toBe(passage.time)

    const header = { mode: launch.mode, seed: launch.seed, revision: 1, time }
    current.passage.archive.read = async () => record
    const autosave = { id: crypto.randomUUID(), savedAt: Date.now(), record }
    device.autosave = autosave
    for (const restore of [
      { kind: 'load', header },
      { kind: 'recover', autosave },
    ] as const) {
      await current.passage.exchange(restore, signal)
      expect(current.ticks.ship.fuel).toBe(record.voyage.snapshot.ship.fuel)
      expect(current.passage.time).toBe(time)
      await current.passage.exchange(current.passage.retry!, signal)
      expect(current.passage.voyage.authority.seed).toBe(launch.seed)
      expect(current.ticks.ship).toEqual(ship)
      expect(current.passage.time).toBe(passage.time)
    }
  } finally {
    app.dispose()
  }
})

it('cancels a jump while the recovery check and writer open are both pending', async () => {
  const { app, signal } = await startGame()
  try {
    await current.passage.exchange({ kind: 'new', mode: 'sandbox', seed: 1 }, signal)
    const { passage, log, play } = current
    const record = log.snapshot()
    const caller = new AbortController()
    const check = vi.fn(
      (pending: AbortSignal) =>
        new Promise<void>((_, reject) => {
          pending.addEventListener('abort', () => reject(pending.reason), { once: true })
        }),
    )
    const prepare = vi.fn(() => new Promise<null>(() => {}))
    Object.assign(passage.player!.autosave, {
      reserved: 'unavailable',
      protectExisting: check,
      prepare,
    })
    const jumping = passage.exchange(
      { kind: 'jump', id: 'hyg/16496', record, departure: play.preview },
      caller.signal,
    )
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce())
    expect(check).toHaveBeenCalledOnce()
    caller.abort()
    await expect(jumping).rejects.toBe(caller.signal.reason)
    expect(check.mock.calls[0]![0].aborted).toBe(true)
    expect(current.passage).toBe(passage)
    expect(log.snapshot()).toEqual(record)
  } finally {
    app.dispose()
  }
})

it('takes two Earth samples, clears the atmosphere and returns via two paid jumps', async () => {
  const { app, signal } = await startGame()
  try {
    await current.passage.exchange(
      { kind: 'new', mode: 'sandbox', seed: 1, approach: { bodyId: 'earth', site: null } },
      signal,
    )
    const { ticks: t, game, play, passage, log } = current
    const tracker = t.missions!,
      deck = t.landing!
    const order = { kind: 'field', bodyId: 'earth', systemId: 'sun' } as const
    expect(tracker.accept(order, t.current(), game.journal, t.ports!.log, [])).toBe(
      'Ground truth accepted',
    )
    const dt = 1 / 60
    async function until(done: () => boolean, seconds = 120) {
      let waits = 0
      for (let i = 0; i < seconds / dt && !done() && !t.nav.paused; i++) {
        play.step(dt)
        log.switched()
        if (t.stats().accepted === 0 && deck.local) {
          if (++waits > 2000) throw Error('Contact solver did not start')
          await new Promise((resolve) => setTimeout(resolve, 2))
        }
      }
      expect(done(), deck.view()?.message).toBe(true)
    }
    // Leave time to find Settle and the throttle in the real controls.
    const started = t.current().time
    await until(() => t.current().time >= started + 10)
    deck.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    await until(() => t.ship.landed)
    deck.command({ type: 'disembark' })
    const walk = deck.field.display!
    const forward = { type: 'walk', forward: 1, strafe: 0, turn: 0, brisk: true } as const
    for (const index of [0, 1, -1]) {
      deck.command({ type: 'guide', index })
      deck.command({ type: 'face' })
      deck.command(forward)
      await until(() => (index < 0 ? walk.canBoard : walk.canSample))
      deck.command({ ...forward, forward: 0 })
      if (index >= 0) {
        deck.command({ type: 'sample' })
        log.observe()
      }
    }
    deck.command({ type: 'board' })
    deck.command({ type: 'launch' })
    await until(() => !deck.local && !t.ship.landed, 20)
    const lifted = t.current().time
    await until(() => t.current().time >= lifted + 10)
    deck.command({ type: 'mode', mode: 'level' })
    deck.command({ type: 'throttle', value: 1 })
    const top = t.current().primary.body.atmosphere!.top
    await until(() => t.current().altitude > top + 500, 420)
    deck.command({ type: 'cut' })
    play.step(dt)
    log.switched()
    expect(t.current().orbit.periapsis).toBeLessThan(t.current().primary.body.radius)
    const suborbital = currentRecord(log.snapshot())
    expect(suborbital.missions.active?.proofs.map((p) => p.type)).toEqual(['sample', 'sample'])
    await verifyFlight(suborbital, passage.voyage.authority, signal)
    const before = t.ship.fuel
    const id = 'hyg/16496'
    const destination = (await passage.voyage.resolve(id))!
    const quote = quoteJump(destination.star, game.journal, play.preview())
    expect(quote.blocked).toBeNull()
    expect(before).toBeGreaterThan(2 * quote.fuelKg)
    await passage.exchange(
      { kind: 'jump', id, record: suborbital, departure: play.preview },
      signal,
    )
    const remote = current
    for (let i = 0; i < 21 * 60; i++) remote.play.step(dt)
    remote.game.advance(remote.ticks.current(), 21)
    const away = currentRecord(remote.log.snapshot())
    expect(away.missions.active?.proofs).toHaveLength(2)
    // An astronaut can collect samples without ever scanning from orbit.
    // The route must still exist when the pilot opens Missions at Ran.
    const scene = {
      journal: remote.game.journal,
      flight: remote.ticks.current(),
      ledger: away.missions,
      shipLog: away.shipLog,
      samples: away.expedition.samples,
      merit: 0,
    }
    expect(scene.journal.discoveries).toHaveLength(0)
    const targets = await resolveReturns(
      remote.passage.voyage,
      scene.journal,
      signal,
      away.missions.active,
    )
    const board = buildMissionBoard(scene, targets, '', false)
    expect(board.active).toMatchObject({
      destination: 'Earth',
      system: 'Sol',
      route: { label: 'Find Sol in Galaxy', bodyId: 'earth', systemId: 'sun' },
    })
    expect(board.active?.steps[2]?.hint).toContain('Galaxy')
    expect(board.returns).toHaveLength(0)
    await remote.passage.exchange(
      {
        kind: 'jump',
        id: board.active!.route!.systemId,
        record: away,
        departure: remote.play.preview,
      },
      signal,
    )
    const home = current
    home.play.step(dt)
    home.log.switched()
    expect(home.ticks.ship.fuel).toBeCloseTo(before - 2 * quote.fuelKg, 2)
    expect(home.ticks.missions!.file(home.ticks.current().time)).toContain('+4 merit')
    const verified = currentRecord(home.log.snapshot())
    expect(verified.expedition.samples).toHaveLength(2)
    await verifyFlight(verified, home.passage.voyage.authority, signal)
  } finally {
    app.dispose()
  }
}, 35000)

it.each([
  ['sol', 'relay', 400, 48, false],
  ['sol', 'standard', 500, 60, false],
  ['sandbox', 'relay', 400 / 3, 16, false],
  ['sandbox', 'spectrometer', 500 / 3, 20, false],
  ['sandbox', 'relay', 120, 14.4, true],
] as const)(
  'charges a %s jump once with the %s payload at %d kg',
  async (mode, payload, fuel, cooldown, ranked) => {
    const { app, signal } = await startGame()
    try {
      if (mode === 'sandbox') await current.passage.exchange({ kind: 'new', mode, seed: 1 }, signal)
      const { passage, game, ticks, log, play } = current
      const outfit = { finish: 'graphite', payload } as const
      const tracker = ticks.missions!
      const order = {
        kind: payload === 'standard' ? 'survey' : 'shakedown',
        bodyId: 'earth',
        systemId: 'sun',
      } as const
      tracker.accept(order, ticks.current(), game.journal, ticks.ports!.log, [])
      // Stage at the real lip. The flight has to earn the call, fit the
      // payload and release before a jump can be quoted.
      const seat = portPose()
      makePort(passage.system, 'earth')!.sample(passage.time, seat)
      seatShip(ticks.ship, seat)
      ticks.synchronize()
      expect(ticks.openPort({ createDockPilot, planMeeting })).toBe('')
      const level = game.journal.upgrades.engine
      ticks.portCommand({ type: 'capture' }, level)
      expect(ticks.ports!.attached).toBe(true)
      log.observe()
      ticks.portCommand({ type: 'fit', outfit }, level)
      ticks.portCommand({ type: 'depart' }, level)
      ticks.portCommand({ type: 'close' }, level)
      log.observe()
      const departure = play.preview
      expect(departure().outfit).toEqual(outfit)
      if (mode === 'sol' || ranked) {
        expect(game.act({ type: 'scan' }, departure()).accepted).toBe(true)
        game.advance(departure(), 4)
        log.observe()
        expect(game.act({ type: 'collect' }, departure()).accepted).toBe(true)
        log.observe()
        if (mode === 'sol')
          expect(game.act({ type: 'upgrade', item: 'jump' }, departure()).accepted).toBe(true)
        log.observe()
      }
      tracker.file(ticks.current().time)
      expect(tracker.merit).toBe(2)
      if (ranked) {
        // Earn Navigator on this ship. A second scan needs a real change
        // in bearing, and does not issue ordinary data or dust again.
        tracker.accept(
          { ...order, kind: 'baseline' },
          ticks.current(),
          game.journal,
          ticks.ports!.log,
          [],
        )
        const data = game.journal.data
        for (let n = 0; n < 2; n++) {
          if (n) {
            // Let the release rotation damp out before asking for time warp.
            for (let i = 0; i < 120; i++) play.step(1 / 60)
            expect(ticks.warp(100)).toBe(true)
            for (let i = 0; i < 540; i++) play.step(1 / 60)
            expect(ticks.nav.warp, JSON.stringify(ticks.stats())).toBe(100)
            expect(ticks.warp(1)).toBe(true)
            play.step(1 / 60)
          }
          const pass = game.act({ type: 'scan' }, ticks.current())
          expect(pass.accepted, pass.message).toBe(true)
          game.advance(ticks.current(), 4)
          log.observe()
          expect(tracker.ledger.active?.proofs).toHaveLength(n + 1)
        }
        expect(game.journal.data).toBe(data)
        tracker.file(ticks.current().time)
        expect(tracker.merit).toBe(5)
      }
      const kind = ranked ? 'voyage' : 'circuit'
      tracker.accept({ ...order, kind }, ticks.current(), game.journal, ticks.ports!.log, [])
      expect(tracker.ledger.active?.kind).toBe(kind)
      const id = 'hyg/16496'
      const destination = (await passage.voyage.resolve(id))!
      // A displayed 133.33 kg must not strand a fractional balance or overdraw the tank.
      if (mode === 'sandbox' && payload === 'relay' && !ranked) {
        ticks.ship.fuel = fuel
        ticks.refresh(game.journal.upgrades.engine)
      }
      const before = ticks.ship.fuel
      const quote = quoteJump(destination.star, game.journal, departure())
      expect(quote).toMatchObject({ blocked: null, fuelKg: fuel, afterJumpSeconds: cooldown })
      const record = log.snapshot()
      if (mode === 'sol' && payload === 'relay') {
        // Open station controls after the insertion was priced, before adoption.
        const station = {
          id: 'earth',
          pose: portPose(),
          range: 160,
          ready: false,
          selected: true,
          docked: false,
        } as const
        let priced = false
        function changed() {
          if (priced) return { ...departure(), station }
          priced = true
          return departure()
        }
        await expect(
          passage.exchange({ kind: 'jump', id, record, departure: changed }, signal),
        ).rejects.toThrow(/station/)
        expect(current.passage).toBe(passage)
        expect(log.snapshot()).toEqual(record)
      }
      await passage.exchange({ kind: 'jump', id, record, departure }, signal)
      const arrival = currentRecord(current.log.snapshot())
      expect(arrival.shipLog).toEqual(currentRecord(record).shipLog)
      expect(arrival.missions).toEqual(currentRecord(record).missions)
      expect(current.play.preview().merit).toBe(ranked ? 5 : 2)
      expect(arrival.shipLog.calls).toMatchObject([{ bodyId: 'earth', count: 1 }])
      expect(current.play.preview().outfit).toEqual(outfit)
      const arrived = arrival.voyage
      expect(arrived.snapshot.ship.fuel).toBe(before - quote.fuelKg)
      expect(arrived.snapshot.journal.cooldown).toBe(quote.afterJumpSeconds)
      expect(arrived.events.filter((e) => e.kind === 'arrival')).toHaveLength(1)
      expect(ticks.ship.fuel).toBe(before)
      expect(game.journal.cooldown).toBe(0)
      const history = await readHistory(arrived, current.passage.voyage.authority, signal)
      expect(history.record.snapshot).toEqual(arrived.snapshot)
      await verifyFlight(arrival, current.passage.voyage.authority, signal)
      if (ranked) {
        const remote = current
        const { game: survey, ticks: next, log: recorder } = remote
        expect(next.current().primary.body.kind).not.toBe('star')
        remote.play.dispatch({ type: 'target', id: next.ship.frameId })
        const scan = survey.act({ type: 'scan' }, next.current())
        expect(scan.accepted, scan.message).toBe(true)
        survey.advance(next.current(), 4)
        recorder.observe()
        const dust = survey.act({ type: 'collect' }, next.current())
        expect(dust.accepted, dust.message).toBe(true)
        recorder.observe()
        // Pay the drive cooldown in this system before confirming a return.
        for (let i = 0; i < 16 * 60; i++) remote.play.step(1 / 60)
        survey.advance(next.current(), 16)
        const halfway = currentRecord(recorder.snapshot())
        expect(halfway.missions.active?.proofs).toMatchObject([
          { type: 'discover' },
          { type: 'dust' },
        ])
        await verifyFlight(halfway, remote.passage.voyage.authority, signal)
        await remote.passage.exchange(
          { kind: 'jump', id: 'sun', record: halfway, departure: remote.play.preview },
          signal,
        )
        const home = current.ticks.current()
        expect(home.primary.body.id).toBe('earth')
        current.play.dispatch({ type: 'target', id: 'earth' })
        expect(current.game.act({ type: 'scan' }, current.ticks.current()).accepted).toBe(true)
        current.game.advance(current.ticks.current(), 4)
        current.log.observe()
        current.ticks.missions!.file(home.time)
        const complete = currentRecord(current.log.snapshot())
        expect(complete.missions.reports.map((r) => r.kind)).toEqual([
          'shakedown',
          'baseline',
          'voyage',
        ])
        expect(current.play.preview().merit).toBe(13)
        await verifyFlight(complete, current.passage.voyage.authority, signal)
      }
    } finally {
      app.dispose()
    }
  },
)
