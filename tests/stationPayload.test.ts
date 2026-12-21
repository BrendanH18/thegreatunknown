import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../src/core'
import { portPose } from '../src/core/ports'
import { flightSurface } from '../src/flight/journeyOrbit'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { createMissionTracker } from '../src/game/missionTracker'
import { makePort, seatShip } from '../src/physics/ports'
import { planMeeting } from '../src/physics/meeting'
import { createDockPilot } from '../src/ship/dockPilot'
import { createActions } from '../src/flight/actions'
import { openGame, type Passage } from '../src/flight/journey'
import { trackFlight } from '../src/flight/journeyRecord'
import type { SceneLease } from '../src/flight/sceneBudget'
import { createTicks } from '../src/flight/ticks'
import { createProgression, quoteJump, readHistory } from '../src/game'
import { createOrbitStepper } from '../src/physics'
import { createPilot } from '../src/ship'

// Keep the real journey, debit, arrival and history checks. No account,
// audio device, graphics context or server is needed to exchange the flights.
vi.mock('../src/cloud/player', () => ({
  createPlayer: () => ({ archive: {}, dispose() {} }),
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
    undefined,
    surface,
    passage.system,
    {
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

it.each([
  ['sol', 'relay', 400, 48, false],
  ['sol', 'standard', 500, 60, false],
  ['sandbox', 'relay', 400 / 3, 16, false],
  ['sandbox', 'spectrometer', 500 / 3, 20, false],
  ['sandbox', 'relay', 120, 14.4, true],
] as const)(
  'charges a %s jump once with the %s payload at %d kg',
  async (mode, payload, fuel, cooldown, ranked) => {
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        hidden: false,
        querySelector: () => ({ style: {} }),
      }),
    )
    vi.stubGlobal('fetch', async (path: string) => {
      expect(path).toBe('/catalogue/hyg-4.4.bin')
      return new Response(readFileSync('public' + path))
    })
    const signal = new AbortController().signal
    const app = await openGame(signal, (error) => {
      throw error
    })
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
