import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { AutopilotRequest, Controls } from '../../src/core/contracts'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { insertion } from '../../src/flight/journeyOrbit'
import { readSurvey } from '../../src/flight/surveyGuide'
import { telemetry, zeroControls } from '../../src/flight/telemetry'
import { createEventLog, createProgression, quoteJump } from '../../src/game'
import { campaignHint } from '../../src/game/campaignHint'
import { verifyFlight } from '../../src/game/flightRecord'
import { createEphemeris } from '../../src/physics'
import { openJourney } from '../fixtures/journey'
import { openVoyage } from '../fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

async function start(
  seed: number,
  item: 'shield' | 'engine',
  orbit?: { height: number; fuel: number; eccentricity?: number },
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
    // Put the earned journal at the low point of a known orbit.
    const saved = run.log.snapshot()
    const time = saved.voyage.snapshot.time + 100
    run.close()
    const ship = circularStart(world, time, orbit.height, 0, 0, 0)
    const scale = Math.sqrt(1 + (orbit.eccentricity ?? 0))
    ship.velocity.x *= scale
    ship.velocity.y *= scale
    ship.velocity.z *= scale
    ship.fuel = orbit.fuel
    run = openJourney(system, seed, 'unknown', { ship, time }, saved)
  }
  const { game, t, play, log } = run
  const { dispatch } = play
  dispatch({ type: 'target', id: world.id })
  const guide = () => readSurvey(t, game, play.read(), voyage, log.problem)!.hint!
  const display = () => play.read().autopilot!
  const draft = (request: AutopilotRequest) => {
    dispatch({ type: 'panel', panel: 'autopilot' })
    dispatch({ type: 'quote', request })
    for (let i = 0; display().draft?.state === 'computing' && i < 60_000; i++)
      play.present(1, 1 / 60)
    return display().draft!
  }
  const quote = (request: AutopilotRequest) => {
    const result = draft(request)
    expect(result.state).toBe('ready')
    return result.quote!.deltaV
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
  return {
    ...run,
    world,
    sun,
    voyage,
    signal,
    guide,
    dispatch,
    step,
    draft,
    quote,
    fly,
    finish,
    close,
  }
}

// Stand in for the scene switch, carrying the paid fare and ledger to Sol.
async function jumpHome(run: Awaited<ReturnType<typeof start>>) {
  const { t, game, sun } = run
  const record = run.log.snapshot()
  const destination = (await run.voyage.resolve('sun'))!
  const system = run.voyage.system(sun)
  const time = t.current().time
  const home = insertion(system, destination, time)
  const result = game.act({ type: 'jump', star: sun }, t.current())
  if (!result.accepted || !result.jump) throw Error(result.message)
  expect(result.jump.fuelKg).toBe(250)
  home.fuel = run.ship.fuel - result.jump.fuelKg
  const nav = { ...t.nav, controls: zeroControls(), target: null }
  const arrival = telemetry(createEphemeris(system), nav, home).read(home, time)
  const log = createEventLog(record.voyage)
  try {
    log.observe('sun', arrival, game.journal)
    game.advance(arrival, 0)
    log.observe('sun', arrival, game.journal)
    const voyage = log.snapshot({
      ...record.voyage.snapshot,
      system: sun,
      ship: home,
      journal: game.journal,
      targetId: null,
    })
    const saved = await verifyFlight({ ...record, voyage }, run.voyage.authority, run.signal)
    return saved.voyage.snapshot
  } finally {
    log.dispose()
  }
}

it('lowers only periapsis when circularizing the seed 47 orbit would cost the fare', async () => {
  const run = await start(47, 'shield', { height: 560_000, fuel: 475, eccentricity: 0.09 })
  try {
    const { guide, game, t, draft, dispatch, fly, play, step, world } = run
    const first = guide()
    const circular = draft({ program: 'altitude', altitude: 450_000 })
    expect(circular.state).toBe('refused')
    expect(circular.reason).toContain('Needs 595 m/s of Δv · 336 m/s left')
    dispatch({ type: 'panel', panel: 'flight' })
    expect(first.title).toBe('Coast to apoapsis')
    expect(game.journal.objective).toContain('Survey guide')
    expect(first.reason).toContain('Wait to trade or scan')
    fly({ program: 'coast', to: 'apoapsis' })
    const advice = guide()
    expect(advice.title).toBe('Lower periapsis at apoapsis')
    expect(advice.reason).toContain('Keep 100 kg extra')
    expect(advice.reason).toMatch(/Pe near 450 km.*Coast to → Periapsis.*Trade your shield/)
    const [, seconds, speed] = advice.reason.match(/T\+(\d+) s · Prograde (-[\d.]+) m\/s/)!
    expect(seconds).toBe('60')
    expect(speed).toBe('-29.8')
    const node = {
      time: t.current().time + Number(seconds),
      prograde: Number(speed),
      normal: 0,
      radial: 0,
    }
    dispatch({ type: 'panel', panel: 'orbit' })
    dispatch({ type: 'burn', nodes: [node] })
    for (let i = 0; t.planning.display.state === 'computing' && i < 5000; i++)
      play.present(1, 1 / 60)
    dispatch({ type: 'execute' })
    expect(t.planning.display.guidance).toBeTruthy()
    for (let i = 0; t.planning.display.guidance && i < 6000; i++) step()
    expect(play.read().message).toContain('Burn complete')
    expect(t.planning.display.guidance).toBeFalsy()
    expect(t.current().orbit.periapsis - world.radius).toBeCloseTo(450_000, -4)
    expect(t.current().orbit.apoapsis! - world.radius).toBeGreaterThan(2_600_000)
    fly({ program: 'coast', to: 'periapsis' })
    expect(t.current().altitude).toBeLessThan(500_000)
    run.finish()
    const saved = await jumpHome(run)
    expect(saved.ship.frameId).toBe('earth')
    expect(saved.ship.fuel).toBeGreaterThan(100)
    expect(saved.journal.upgrades.jump).toBe(2)
  } finally {
    run.close()
  }
})

it('declines a one-burn pass when the 60 s delay exceeds 1% of the orbit', async () => {
  const run = await start(47, 'shield', { height: 560_000, fuel: 475, eccentricity: 0.04 })
  try {
    expect(run.t.current().orbit.period).toBeLessThan(6000)
    const check = run.guide()
    expect(check.reason).toMatch(/No safe dust pass.*saved flights/)
    expect(check.reason).not.toMatch(/Prograde|Coast to|Trade your/)
    expect(run.game.journal.objective).toContain('Check saved flights')
  } finally {
    run.close()
  }
})

it('switches the same small ellipse to one burn when Change altitude would spend the fare', async () => {
  const run = await start(42, 'shield', { height: 550_000, fuel: 325, eccentricity: 0.003 })
  try {
    expect(run.guide().title).toBe('Coast to apoapsis')
    expect(run.game.journal.objective).toContain('Survey guide')
    // The computer will fly this descent, but then even Jump drive 2 is out of reach.
    run.fly({ program: 'altitude', altitude: 450_000 })
    expect(run.t.current().altitude).toBeLessThan(500_000)
    expect(run.ship.fuel).toBeLessThan(250)
  } finally {
    run.close()
  }
})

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

it.each([
  ['engine', 0],
  ['shield', 0],
  ['shield', 0.003],
] as const)(
  'checks a lower orbit before the %s trade and the second survey at eccentricity %f',
  async (item, eccentricity) => {
    const run = await start(42, item, { height: 550_000, fuel: 475, eccentricity })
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
