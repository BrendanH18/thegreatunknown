import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { AutopilotRequest, Controls } from '../../src/core/contracts'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { insertion } from '../../src/flight/journeyOrbit'
import { readSurvey } from '../../src/flight/surveyGuide'
import { createProgression, quoteJump } from '../../src/game'
import { campaignHint } from '../../src/game/campaignHint'
import { verifyFlight } from '../../src/game/flightRecord'
import { openJourney } from '../fixtures/journey'
import { openVoyage } from '../fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

async function start(
  seed: number,
  item: 'shield' | 'engine',
  orbit?: { height: number; fuel: number },
) {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const signal = new AbortController().signal
  const voyage = await openVoyage('unknown', seed, signal)
  const system = voyage.system(voyage.home)
  const first = insertion(system, (await voyage.resolve(voyage.home.id))!)
  const world = system.bodies.find((b) => b.name === 'World 2')!
  const sun = (await voyage.resolve('sun'))!.star
  let run = openJourney(system, seed, 'unknown', { ship: first, time: arrivalTime })
  const step = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      run.play.step(1 / 60)
      run.play.present(1, 1 / 60)
      run.log.observe()
    }
  }
  run.t.select(first.frameId)
  run.play.dispatch({ type: 'scan' })
  step(260)
  run.play.dispatch({ type: 'collect' })
  step(2)
  run.play.dispatch({ type: 'upgrade', item })
  step(5)
  if (orbit) {
    // For boundary checks only, place the earned journal at a known orbit.
    const saved = run.log.snapshot()
    const time = saved.voyage.snapshot.time + 100
    run.close()
    const ship = circularStart(world, time, orbit.height, 0, 0, 0)
    ship.fuel = orbit.fuel
    run = openJourney(system, seed, 'unknown', { ship, time }, saved)
  }
  const { game, t, play, log } = run
  const { dispatch } = play
  dispatch({ type: 'target', id: world.id })
  const guide = () => readSurvey(t, game, play.read(), voyage, log.problem)!.hint!
  const display = () => play.read().autopilot!
  const quote = (request: AutopilotRequest) => {
    dispatch({ type: 'panel', panel: 'autopilot' })
    dispatch({ type: 'quote', request })
    for (let i = 0; display().draft?.state === 'computing' && i < 60_000; i++)
      play.present(1, 1 / 60)
    expect(display().draft?.state).toBe('ready')
    return display().draft!.quote!.deltaV
  }
  const fly = (request: AutopilotRequest) => {
    const estimate = quote(request)
    dispatch({ type: 'engage', request })
    expect(display().engaged).toBe(true)
    for (let i = 0; display().engaged && i < 200_000; i++) step()
    expect(display().engaged).toBe(false)
    return estimate
  }
  const finish = () => {
    const { journal } = game
    expect(guide()).toMatchObject({
      title: 'Review drive trade-in',
      reason: expect.stringMatching(
        new RegExp('Trade your ' + item + '.*before scanning.*500 kg.*Jump drive 2.*250 kg'),
      ),
    })
    expect(journal.objective).toContain('Trade ' + item)
    dispatch({ type: 'upgrade', item: 'jump', tradeIn: item })
    step()
    expect(quoteJump(sun, journal, t.current()).blocked).toContain('500 kg')
    expect(guide()).toMatchObject({
      title: 'Scan World 2',
      reason: expect.stringContaining('250 kg'),
    })
    dispatch({ type: 'scan' })
    step(260)
    expect(guide().title).toBe('Collect orbital dust')
    dispatch({ type: 'collect' })
    step()
    expect(guide()).toMatchObject({
      title: 'Review Jump drive 2',
      reason: expect.stringContaining('250 kg'),
    })
    expect(journal.objective).toContain('Jump drive 2')
    dispatch({ type: 'upgrade', item: 'jump' })
    step()
    expect(quoteJump(sun, journal, t.current())).toMatchObject({ blocked: null, fuelKg: 250 })
  }
  const close = () => {
    run.close()
    voyage.dispose()
  }
  return { ...run, world, sun, voyage, signal, guide, dispatch, step, quote, fly, finish, close }
}

it.each([45, 84])(
  'protects the only fare after a World 2 transfer and manual burn on seed %i',
  async (seed) => {
    const run = await start(seed, 'shield')
    try {
      const { t, step, guide, fly, world, game, controls, ship } = run
      fly({ program: 'transfer', targetId: world.id })
      expect(ship.frameId).toBe(world.id)
      expect(ship.fuel).toBeGreaterThan(500)
      expect(guide().title).toBe('Scan World 2')
      const fuel = ship.fuel
      controls.read.mockImplementation((axes: Controls) => {
        axes.throttle = 1
      })
      for (let i = 0; i < 600 && ship.fuel > fuel - 60; i++) step()
      controls.read.mockImplementation((axes: Controls) => {
        axes.throttle = 0
      })
      step(30)
      expect(ship.fuel).toBeCloseTo(475, -1)

      // Scanning first spends the exchange. Even both rewards leave only
      // one resource after the first drive, and the second needs two.
      const early = createProgression('unknown', seed, game.journal)
      const f = t.current()
      expect(early.act({ type: 'scan' }, f).accepted).toBe(true)
      early.advance(f, 4)
      expect(early.act({ type: 'upgrade', item: 'jump', tradeIn: 'shield' }, f).accepted).toBe(
        false,
      )
      expect(early.act({ type: 'collect' }, f).accepted).toBe(true)
      expect(early.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
      expect(early.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(false)
      expect(quoteJump(run.sun, early.journal, f).blocked).toContain('500 kg')

      run.finish()
      const saved = await verifyFlight(run.log.snapshot(), run.voyage.authority, run.signal)
      expect(saved.voyage.snapshot.journal.upgrades.jump).toBe(2)
    } finally {
      run.close()
    }
  },
  60_000,
)

it.each(['engine', 'shield'] as const)(
  'uses both fitted fare boundaries after buying the %s',
  async (item) => {
    const run = await start(42, item, { height: 400_000, fuel: 475 })
    try {
      const base = run.t.current()
      for (const payload of ['standard', 'relay'] as const) {
        const one = payload === 'relay' ? 400 : 500
        const two = one / 2
        for (const fuel of [two - 0.001, two, two + 0.001, one - 0.001, one, one + 0.001]) {
          const game = createProgression('unknown', 42, run.game.journal)
          const { journal } = game
          const flight = {
            ...base,
            ship: { ...base.ship, fuel },
            outfit: { finish: 'ivory', payload },
          } as const
          const advice = () => {
            game.advance(flight, 0)
            return campaignHint(
              { flight, journal, scanProgress: 0, panel: 'flight' },
              { home: run.voyage.home, scanning: false, journalProblem: '' },
            )!
          }
          if (fuel < two) {
            expect(advice().reason).toContain('saved flights')
            expect(journal.objective).toContain('Low fuel')
          } else if (fuel < one) {
            expect(advice().title).toBe('Review drive trade-in')
            expect(journal.objective).toContain('Trade ' + item)
          }
          if (fuel < one) {
            expect(
              game.act({ type: 'upgrade', item: 'jump', tradeIn: item }, flight).accepted,
            ).toBe(true)
            expect(quoteJump(run.sun, journal, flight).blocked).toContain(one + ' kg')
          }
          if (fuel >= two) expect(advice().title).toBe('Scan World 2')
          expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
          game.advance(flight, 4)
          expect(game.act({ type: 'collect' }, flight).accepted).toBe(true)
          if (fuel >= two) expect(advice().title).toBe('Review Jump drive ' + (fuel < one ? 2 : 1))
          else expect(advice().title).toBe('Check fuel reserves')
          expect(game.act({ type: 'upgrade', item: 'jump' }, flight).accepted).toBe(true)
          expect(journal.upgrades[item]).toBe(Number(fuel >= one))
          expect(quoteJump(run.sun, journal, flight)).toMatchObject({
            blocked: fuel < two ? 'Need ' + two + ' kg of fuel' : null,
            fuelKg: fuel < one ? two : one,
          })
        }
      }
    } finally {
      run.close()
    }
  },
)

it.each(['engine', 'shield'] as const)(
  'checks a lower orbit before the %s trade and the second survey',
  async (item) => {
    const run = await start(42, item, { height: 550_000, fuel: 475 })
    try {
      const { guide, game, ship } = run
      const check = guide()
      expect(check.title).toBe(game.journal.objective)
      expect(check.reason).toMatch(
        /500 kg.*Jump drive 2.*250 kg.*Change altitude.*450 km.*Trade.*before scanning.*dust.*saved flights/,
      )
      const budget = Number(check.reason.match(/(\d+) m\/s/)![1])
      const estimate = run.fly({ program: 'altitude', altitude: 450_000 })
      expect(estimate).toBeLessThan(budget)
      expect(ship.fuel).toBeGreaterThan(350)
      expect(run.t.current().altitude).toBeLessThan(500_000)
      run.finish()
    } finally {
      run.close()
    }
  },
)

it('keeps the exchange and the checkpoint alternative if descent costs too much', async () => {
  const run = await start(42, 'shield', { height: 800_000, fuel: 499 })
  try {
    const { game, guide, t, dispatch } = run
    const check = guide()
    expect(check.reason).toMatch(
      /250 kg.*Only fly if.*m\/s.*Trade your shield.*before scanning.*saved flights/,
    )
    const budget = Number(check.reason.match(/(\d+) m\/s/)![1])
    expect(run.quote({ program: 'altitude', altitude: 450_000 })).toBeGreaterThan(budget)
    dispatch({ type: 'panel', panel: 'flight' })
    expect(game.journal.discoveries).toHaveLength(1)
    expect(game.journal.upgrades).toMatchObject({ shield: 1, jump: 0 })
    const f = t.current()
    const flight = { ...f, ship: { ...f.ship, fuel: 350 } }
    game.advance(flight, 0)
    const noBudget = campaignHint(
      { flight, journal: game.journal, scanProgress: 0, panel: 'flight' },
      { home: run.voyage.home, scanning: false, journalProblem: '' },
    )!
    expect(noBudget.reason).toMatch(/250 kg.*No descent budget.*100 kg.*saved flights/)
    expect(noBudget.reason).not.toContain('Change altitude')
    expect(game.journal.objective).toContain('Check saved flights')
  } finally {
    run.close()
  }
})
