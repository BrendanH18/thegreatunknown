import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../src/core'
import { portPose } from '../src/core/ports'
import { flightSurface } from '../src/flight/journeyOrbit'
import { currentRecord } from '../src/game/flightRecord'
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
  const game = createProgression(mode, seed, passage.record?.voyage.snapshot.journal)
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
      journal: game.journal,
      ...(passage.record?.version === 6 && {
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
  ['sol', 'relay', 400, 48],
  ['sol', 'standard', 500, 60],
  ['sandbox', 'relay', 400 / 3, 16],
  ['sandbox', 'spectrometer', 500 / 3, 20],
] as const)('charges a %s jump once with the %s payload', async (mode, payload, fuel, cooldown) => {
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
    ticks.portCommand({ type: 'fit', outfit }, level)
    ticks.portCommand({ type: 'depart' }, level)
    ticks.portCommand({ type: 'close' }, level)
    const departure = play.preview
    expect(departure().outfit).toEqual(outfit)
    if (mode === 'sol') {
      expect(game.act({ type: 'scan' }, departure()).accepted).toBe(true)
      game.advance(departure(), 4)
      log.observe()
      expect(game.act({ type: 'collect' }, departure()).accepted).toBe(true)
      log.observe()
      expect(game.act({ type: 'upgrade', item: 'jump' }, departure()).accepted).toBe(true)
      log.observe()
    }
    const id = 'hyg/16496'
    const destination = (await passage.voyage.resolve(id))!
    // A displayed 133.33 kg must not strand a fractional balance or overdraw the tank.
    if (mode === 'sandbox' && payload === 'relay') {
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
  } finally {
    app.dispose()
  }
})
