import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { Flight } from '../../src/core/contracts'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { insertion, restoredShip } from '../../src/flight/journeyOrbit'
import { telemetry, zeroControls } from '../../src/flight/telemetry'
import {
  advanceHistory,
  createEventLog,
  createProgression,
  indexRecords,
  quoteJump,
  readHistory,
} from '../../src/game'
import { campaignHint } from '../../src/game/campaignHint'
import { verifyFlight } from '../../src/game/flightRecord'
import { createEphemeris } from '../../src/physics'
import { times } from '../../src/physics/vectors'
import { destinations } from '../../src/ui/autopilotPrograms'
import { openJourney } from '../fixtures/journey'
import { openVoyage } from '../fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

it('checks the cost of reaching dust before a World 2 scan ends the shield trade', async () => {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const voyage = await openVoyage('unknown', 42, new AbortController().signal)
  const { home } = voyage
  const system = voyage.system(home)
  const world = system.bodies.find((body) => body.name === 'World 2')!
  const ship = circularStart(world, arrivalTime, 800_000, 0, 0, 0)
  ship.fuel = 1100
  const run = openJourney(system, 42, 'unknown', { ship, time: arrivalTime })
  try {
    const { game, play, t } = run
    const { journal } = game
    const first = insertion(system, (await voyage.resolve(home.id))!)
    const view = telemetry(createEphemeris(system), { ...t.nav, target: first.frameId }, first)
    const start = view.read(first, arrivalTime)
    expect(game.act({ type: 'scan' }, start).accepted).toBe(true)
    game.advance(start, 4)
    expect(game.act({ type: 'collect' }, start).accepted).toBe(true)
    expect(game.act({ type: 'upgrade', item: 'shield' }, start).accepted).toBe(true)
    expect(journal).toMatchObject({ data: 3, resources: 0 })
    const advice = (flight: Flight) => {
      game.advance(flight, 0)
      return campaignHint(
        { flight, journal, scanProgress: 0, panel: 'flight' },
        { home, scanning: false, journalProblem: '' },
      )!
    }
    t.select(world.id)
    const f = t.current()
    const previous = f.sources.find((s) => s.body.id === first.frameId)!
    for (const target of [previous, null, f.primary]) {
      const guide = advice({ ...f, target })
      expect(guide.title).toBe('Check dust range before scanning')
      expect(journal.objective).toBe(guide.title)
      expect(guide.targetId).toBe(world.id)
      expect(guide.reason).toMatch(/Change altitude.*450 km.*m\/s.*500 kg.*scan World 2.*shield/)
    }
    expect(indexRecords(journal).driveTrade?.item).toBe('shield')
    const pass = (speed: number) => {
      const flight = view.read({ ...ship, velocity: times(ship.velocity, speed) }, arrivalTime)
      return advice({ ...flight, target: flight.primary })
    }
    expect(pass(1.5).title).toBe('Review the approach')
    expect(journal.objective).toContain('Review course')
    // Already coming back through dust range, so no paid orbit change is needed.
    const periapsis = world.radius + 400_000
    expect(pass(Math.sqrt((2 * periapsis) / (periapsis + world.radius + 800_000))).title).toBe(
      'Scan World 2',
    )
    expect(journal.objective).toContain('Scan')
    const low = (fuel: number) => ({ ...f, ship: { ...ship, fuel } })
    expect(advice(low(499)).reason).toMatch(/500 kg.*saved flights/)
    expect(journal.objective).toContain('Low fuel')
    expect(advice(low(500))).toMatchObject({
      title: 'Review drive trade-in',
      reason: expect.stringMatching(/Trade your shield.*500 kg/),
    })
    expect(journal.objective).toContain('Trade shield')
    const outfit = { finish: 'ivory', payload: 'relay' } as const
    expect(advice({ ...low(400), outfit }).reason).toMatch(/Trade your shield.*400 kg/)
    const trade = { type: 'upgrade', item: 'jump', tradeIn: 'shield' } as const
    const fallback = createProgression('unknown', 42, journal)
    expect(fallback.act(trade, low(500)).accepted).toBe(true)
    expect(fallback.journal.upgrades).toMatchObject({ shield: 0, jump: 1 })
    const early = createProgression('unknown', 42, journal)
    expect(early.act({ type: 'scan' }, f).accepted).toBe(true)
    early.advance(f, 4)
    expect(early.act(trade, f).accepted).toBe(false)
    expect(early.act({ type: 'collect' }, f).message).toContain('within 500 km')
    expect(early.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(false)

    const limit = (flight: Flight) => Number(advice(flight).reason.match(/(\d+) m\/s/)![1])
    const tight = limit(low(650))
    const available = limit(f)
    const request = { program: 'altitude', altitude: 450_000 } as const
    play.dispatch({ type: 'panel', panel: 'autopilot' })
    play.dispatch({ type: 'quote', request })
    const display = () => play.read().autopilot!
    for (let i = 0; display().draft?.state === 'computing' && i < 6000; i++) play.present(1, 1 / 60)
    expect(display().draft?.quote?.deltaV).toBeGreaterThan(tight)
    expect(display().draft?.quote?.deltaV).toBeLessThan(available)
    play.dispatch({ type: 'engage', request })
    expect(display().engaged).toBe(true)
    for (let i = 0; display().engaged && i < 60_000; i++) {
      play.step(1 / 60)
      play.present(1, 1 / 60)
    }
    expect(display().engaged).toBe(false)
    const close = t.current()
    expect(close.altitude).toBeLessThan(500_000)
    expect(close.ship.fuel).toBeGreaterThan(600)
    expect(advice(close).title).toBe('Scan World 2')
    expect(journal.objective).toContain('Scan')
    expect(game.act({ type: 'scan' }, close).accepted).toBe(true)
    game.advance(close, 4)
    expect(advice(close).title).toBe('Collect orbital dust')
    expect(game.act({ type: 'collect' }, close).accepted).toBe(true)
    expect(advice(close).title).toBe('Review Jump drive 1')
    expect(game.act({ type: 'upgrade', item: 'jump' }, close).accepted).toBe(true)
    expect(journal.upgrades).toMatchObject({ shield: 1, jump: 1 })
    expect(quoteJump((await voyage.resolve('sun'))!.star, journal, close).blocked).toBeNull()
  } finally {
    run.close()
    voyage.dispose()
  }
})

it.each([1, 7, 42])(
  'keeps the engine during an interrupted distant transfer on seed %i',
  async (seed) => {
    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
    const voyage = await openVoyage('unknown', seed, new AbortController().signal)
    try {
      const { home } = voyage
      const system = voyage.system(home)
      const first = insertion(system, (await voyage.resolve(home.id))!)
      const tree = createEphemeris(system)
      const game = createProgression('unknown', seed)
      const nav = {
        controls: zeroControls(),
        target: first.frameId,
        warp: 1,
        paused: false,
        rails: false,
        nodes: [],
        trajectory: null,
      }
      const view = telemetry(tree, nav, first)
      const start = view.read(first, arrivalTime)
      expect(game.act({ type: 'scan' }, start).accepted).toBe(true)
      game.advance(start, 4)
      expect(game.act({ type: 'collect' }, start).accepted).toBe(true)
      expect(game.act({ type: 'upgrade', item: 'engine' }, start).accepted).toBe(true)
      const signals = { home, scanning: false, journalProblem: '' }
      const advice = (ship: typeof first) => {
        const flight = view.read(ship, arrivalTime + 1000)
        game.advance(flight, 0)
        return campaignHint(
          { flight, journal: game.journal, scanProgress: 0, panel: 'flight' },
          signals,
        )
      }
      expect(advice(first)?.title).toBe('Review drive trade-in')
      const star = system.bodies.find((body) => body.id === home.id)!
      const coast = circularStart(star, arrivalTime, 120e9, 0, 0, 0)
      expect(advice(coast)?.title).toBe('Review the transfer')
      expect(game.journal.objective).toContain('Review course')
      const world = system.bodies.find((body) => body.name === 'World 2')!
      const high = circularStart(world, arrivalTime, 5_000_000, 0, 0, 0)
      const pass = { ...high, velocity: times(high.velocity, 1.5) }
      expect(destinations(view.read(pass, arrivalTime))[0]?.title).toBe('Here · enter orbit')
      expect(advice(pass)?.title).toBe('Review the approach')
      expect(game.journal.objective).toContain('Review course')
      const close = circularStart(world, arrivalTime, 400_000, 0, 0, 0)
      expect(advice(close)?.title).toBe('Select World 2')
      expect(game.journal.objective).toContain('World 2 → Scan')
      const flyby = { ...close, velocity: times(close.velocity, 1.5) }
      expect(advice(flyby)?.title).toBe('Select World 2')
      expect(game.journal.objective).toContain('World 2 → Scan')
      const highPoint = circularStart(world, arrivalTime, 4_000_000, 0, 0, 0)
      const periapsis = world.radius + 400_000
      const apoapsis = world.radius + 4_000_000
      const scale = Math.sqrt((2 * periapsis) / (apoapsis + periapsis))
      const returning = { ...highPoint, velocity: times(highPoint.velocity, scale) }
      expect(advice(returning)?.title).toBe('Coast to periapsis')
      expect(game.journal.objective).toContain('periapsis')
      expect(advice(first)?.title).toBe('Review drive trade-in')
      expect(game.journal.objective).toContain('Trade engine')
      expect(game.journal.upgrades).toMatchObject({ engine: 1, jump: 0 })
      nav.target = world.id
      expect(advice(flyby)?.title).toBe('Scan World 2')
      const flight = view.read(flyby, arrivalTime + 1000)
      expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
      game.advance(flight, 4)
      expect(advice(flyby)?.title).toBe('Review Jump drive 1')
      expect(game.act({ type: 'upgrade', item: 'jump' }, flight).accepted).toBe(true)
      expect(game.journal.upgrades).toMatchObject({ engine: 1, jump: 1 })
    } finally {
      voyage.dispose()
    }
  },
)

it.each([
  ['engine', false],
  ['shield', false],
  ['shield', true],
  ['scanner', false],
  ['jump', false],
] as const)(
  'funds travel after buying %s first on seed 42 (extra scanner %s)',
  async (item, extra) => {
    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
    const signal = new AbortController().signal
    const voyage = await openVoyage('unknown', 42, signal)
    const home = voyage.home
    const system = voyage.system(home)
    const ship = insertion(system, (await voyage.resolve(home.id))!)
    const stock = ship.deltaV
    let run = openJourney(system, 42, 'unknown', { ship, time: arrivalTime })
    try {
      run.t.select(ship.frameId)
      run.play.dispatch({ type: 'scan' })
      for (let i = 0; i < 240; i++) {
        run.play.step(1 / 60)
        run.play.present(1, 1 / 60)
        run.log.observe()
      }
      run.play.dispatch({ type: 'collect' })
      run.log.observe()
      expect(run.game.journal).toMatchObject({ data: 4, resources: 2 })
      run.play.dispatch({ type: 'upgrade', item })
      expect(run.game.journal.upgrades[item]).toBe(1)
      if (extra) run.play.dispatch({ type: 'upgrade', item: 'scanner' })
      const saved = await verifyFlight(run.log.snapshot(), voyage.authority, signal)
      run.close()
      const { time, journal } = saved.voyage.snapshot
      run = openJourney(system, 42, 'unknown', { ship: restoredShip(system, saved), time }, saved)
      const { t, game, play } = run
      const offer = indexRecords(game.journal).driveTrade
      const old = await readHistory(saved.voyage, voyage.authority, signal)
      if (item === 'shield') {
        // A refund without a drive balances the ledger, but is not a legal transition.
        const refund = {
          ...journal,
          upgrades: { ...journal.upgrades, shield: 0 },
          resources: 2,
          data: journal.data + 1,
        }
        const next = { ...saved.voyage.snapshot, journal: refund }
        const log = createEventLog(old.record)
        expect(() => log.observe(home.id, t.current(), refund)).toThrow()
        log.dispose()
        await expect(advanceHistory(old, next, [], voyage.authority, signal)).rejects.toThrow()
      }
      if (item === 'engine' || item === 'shield') {
        expect(offer?.item).toBe(item)
        expect(journal.objective).toContain('Trade ' + item)
        expect(
          campaignHint(
            { flight: t.current(), journal: game.journal, scanProgress: 0, panel: 'flight' },
            { home, scanning: false, journalProblem: '' },
          )?.title,
        ).toBe('Review drive trade-in')
        const trade = { type: 'upgrade', item: 'jump', tradeIn: item } as const
        const before = structuredClone(game.journal)
        for (const action of [
          { type: 'upgrade', item: 'jump' },
          { ...trade, tradeIn: item === 'engine' ? 'shield' : 'engine' },
          { ...trade, item: 'scanner' },
        ] as const) {
          expect(game.act(action, t.current()).accepted).toBe(false)
          expect(game.journal).toEqual(before)
        }
        play.dispatch({ type: 'panel', panel: 'upgrades' })
        expect(t.nav.paused).toBe(true)
        if (item === 'engine') expect(t.ship.deltaV).toBeGreaterThan(stock)
        play.dispatch(trade)
        run.log.observe()
        expect(t.ship.deltaV).toBeCloseTo(stock, 8)
        expect(t.entry.read().shieldKg).toBe(saved.shieldKg)
        expect(game.act(trade, t.current()).accepted).toBe(false)
        play.dispatch({ type: 'panel', panel: 'flight' })
      } else {
        expect(offer).toBeNull()
        if (item === 'scanner') play.dispatch({ type: 'upgrade', item: 'jump' })
      }
      expect(indexRecords(game.journal).driveTrade).toBeNull()
      const after = await verifyFlight(run.log.snapshot(), voyage.authority, signal)
      const scanner = Number(extra || item === 'scanner')
      expect(after.voyage.snapshot.journal).toMatchObject({
        upgrades: { engine: 0, shield: 0, jump: 1, scanner },
        data: scanner ? 0 : 2,
        resources: 1,
        discoveries: journal.discoveries,
        sampled: journal.sampled,
      })
      expect(after.voyage.events).toEqual(saved.voyage.events)
      const next = await advanceHistory(old, after.voyage.snapshot, [], voyage.authority, signal)
      expect(next.record).toEqual(after.voyage)
      const star = (await voyage.resolve('sun'))!.star
      expect(quoteJump(star, game.journal, t.current())).toMatchObject({
        blocked: null,
        fuelKg: 500,
      })
      expect(game.act({ type: 'jump', star }, t.current())).toMatchObject({
        accepted: true,
        jump: { fuelKg: 500, cooldownSeconds: 60 },
      })
    } finally {
      run.close()
      voyage.dispose()
    }
  },
)
