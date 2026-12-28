import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { PortCommand, Voyage } from '../../src/core/contracts'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { insertion } from '../../src/flight/journeyOrbit'
import { readSurvey } from '../../src/flight/surveyGuide'
import { telemetry, zeroControls } from '../../src/flight/telemetry'
import { createEventLog, createProgression } from '../../src/game'
import { campaignHint } from '../../src/game/campaignHint'
import { verifyFlight } from '../../src/game/flightRecord'
import { stationHint } from '../../src/game/guide'
import { createEphemeris } from '../../src/physics'
import { planMeeting } from '../../src/physics/meeting'
import { createDockPilot } from '../../src/ship/dockPilot'
import { transferAlternative } from '../../src/ui/jumpReserve'
import { earth, system } from '../autopilot/flight'
import { day, parked } from '../autopilot/transferFlight'
import { openJourney } from '../fixtures/journey'
import { openVoyage } from '../fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

const signals = { home: system.star, scanning: false, journalProblem: '' }
const short = { needsFuel: true, shortfallDeltaV: 3000 } as const

function departure(item: 'shield' | 'engine' | 'scanner', days = 0) {
  const time = arrivalTime + days * day
  const pilot = openJourney(system, 1, 'sol', {
    time,
    ship: circularStart(earth, time, 400_000, 0, 0, 0),
  })
  const { play } = pilot
  const step = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      play.step(1 / 60)
      play.present(1, 1 / 60)
      pilot.log.observe()
    }
  }
  const quote = (targetId: string) => {
    play.dispatch({ type: 'panel', panel: 'autopilot' })
    play.dispatch({ type: 'quote', request: { program: 'transfer', targetId } })
    const display = () => play.read().autopilot!
    for (let i = 0; display().draft?.state === 'computing' && i < 60_000; i++)
      play.present(1, 1 / 60)
    return structuredClone(display().draft!)
  }
  pilot.t.select('earth')
  play.dispatch({ type: 'scan' })
  step(260)
  play.dispatch({ type: 'collect' })
  step(2)
  play.dispatch({ type: 'upgrade', item })
  step(5)
  expect(pilot.game.journal.upgrades[item]).toBe(1)
  return { ...pilot, step, quote, dispatch: play.dispatch }
}

type Run = ReturnType<typeof openJourney>

// Replace only the scene switch. Pay the accepted fare, carry the journal
// across the insertion and run the cooldown through the flight clock.
async function jump(voyage: Voyage, from: Run, id: string) {
  const { game } = from
  const flight = from.t.current()
  const record = from.log.snapshot()
  const destination = (await voyage.resolve(id))!
  const region = voyage.system(destination.star)
  const time = flight.time
  const ship = insertion(region, destination, time)
  const result = game.act({ type: 'jump', star: destination.star }, flight)
  if (!result.accepted || !result.jump) throw Error(result.message)
  expect(result.jump.fuelKg).toBe(250)
  ship.fuel = flight.ship.fuel - result.jump.fuelKg
  const nav = { ...from.t.nav, controls: zeroControls(), target: null }
  const arrival = telemetry(createEphemeris(region), nav, ship).read(ship, time)
  const log = createEventLog(record.voyage)
  log.observe(id, arrival, game.journal)
  game.advance(arrival, 0)
  log.observe(id, arrival, game.journal)
  const snapshot = {
    ...record.voyage.snapshot,
    system: region.star,
    ship,
    journal: game.journal,
    targetId: null,
  }
  const run = openJourney(
    region,
    1,
    'sol',
    { ship, time },
    { ...record, voyage: log.snapshot(snapshot) },
  )
  log.dispose()
  run.t.select(null)
  const guide = () => readSurvey(run.t, run.game, run.play.read(), voyage, run.log.problem)!.hint!
  return { ...run, guide }
}

function meridian(run: Run) {
  const { t, ship, play } = run
  const command = (c: PortCommand) => t.portCommand(c, 0, 0)
  expect(stationHint(play.read())).toContain('Space stations')
  expect(t.openPort({ createDockPilot, planMeeting })).toBe('')
  command({ type: 'quote' })
  const port = t.ports!
  const quote = port.display.quote!
  if (quote.tow) {
    expect(quote.tow.supply).toBeCloseTo(40 - ship.fuel)
    command({ type: 'confirmTow' })
    expect(ship.fuel).toBe(40)
  } else {
    const fuel = ship.fuel
    command({ type: 'confirm' })
    expect(ship.fuel).toBeCloseTo(fuel - quote.fuel)
  }
  command({ type: 'mode', mode: 'approach' })
  command({ type: 'pace' })
  command({ type: 'pace' })
  for (let i = 0; !port.display.reading!.ready && i < 9000; i++) play.step(1 / 60)
  command({ type: 'capture' })
  expect(port.attached).toBe(true)
  command({ type: 'service' })
  expect(ship.fuel).toBe(18_000)
}

it.each([
  { item: 'shield', days: 120 },
  { item: 'engine', days: 400 },
] as const)(
  'trades the $item before scanning on the +$days day Venus transfer',
  async ({ item, days }) => {
    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
    const voyage = await openVoyage('sol', 1, new AbortController().signal)
    const c = departure(item, days)
    const { dispatch, step, game, play } = c
    const { journal } = game
    const guide = () => readSurvey(c.t, game, play.read(), voyage, c.log.problem)!.hint!
    try {
      dispatch({ type: 'target', id: 'venus' })
      expect(c.quote('venus').quote!.fuelAfter).toBe(500)
      dispatch({ type: 'engage', request: { program: 'transfer', targetId: 'venus' } })
      expect(play.read().autopilot!.engaged).toBe(true)
      for (let i = 0; play.read().autopilot!.engaged && i < 600_000; i++) step()
      expect(play.read().autopilot!.engaged).toBe(false)
      step(5)
      expect(c.ship.frameId).toBe('venus')
      expect(c.ship.fuel).toBeCloseTo(535, -1)
      const refused = c.quote('earth')
      expect(refused).toMatchObject({ state: 'refused', needsFuel: true })
      const refusal = () => transferAlternative(play.read(), 'earth', refused)
      const order = new RegExp(
        'Trade your ' + item + '.*before scanning.*Scan Venus.*dust.*Jump drive 2.*250 kg.*Sol',
      )
      expect(refusal()).toMatch(order)
      // Some departure dates instead get a navigation refusal without
      // a priced shortfall. The same exchange would still be lost.
      expect(transferAlternative(play.read(), 'earth', {})).toMatch(order)
      dispatch({ type: 'panel', panel: 'flight' })
      step(2)

      // Scanning first still closes the exchange. The first drive fits,
      // but even both rewards cannot pay for level two.
      const lost = createProgression('sol', 1, journal)
      const f = c.t.current()
      const exchange = { type: 'upgrade', item: 'jump', tradeIn: item } as const
      expect(lost.act({ type: 'scan' }, f).accepted).toBe(true)
      lost.advance(f, 4)
      expect(lost.act(exchange, f).accepted).toBe(false)
      expect(lost.act({ type: 'collect' }, f).accepted).toBe(true)
      expect(lost.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
      expect(lost.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(false)
      expect(transferAlternative({ flight: f, journal: lost.journal }, 'earth', refused)).toContain(
        'saved flights',
      )

      expect(guide()).toMatchObject({
        title: 'Review drive trade-in',
        reason: expect.stringMatching(order),
      })
      expect(journal.objective).toContain('Trade ' + item + ' before scanning')
      dispatch(exchange)
      step()
      expect(guide()).toMatchObject({
        title: 'Scan Venus',
        reason: expect.stringContaining('250 kg'),
      })
      expect(journal.objective).toContain('Scan')
      expect(refusal()).toMatch(/Scan Venus.*dust.*Jump drive 2.*250 kg/)
      dispatch({ type: 'scan' })
      step(260)
      expect(guide().title).toBe('Collect orbital dust')
      expect(journal.objective).toContain('Collect dust')
      expect(refusal()).toMatch(/Collect dust.*Jump drive 2/)
      dispatch({ type: 'collect' })
      step()
      expect(guide().title).toBe('Review Jump drive 2')
      expect(journal.objective).toContain('Jump drive 2')
      expect(refusal()).toMatch(/Upgrades.*Jump drive 2.*250 kg/)
      dispatch({ type: 'upgrade', item: 'jump' })
      step()
      expect(guide()).toMatchObject({
        title: 'Return to Earth by jump drive',
        reason: expect.stringMatching(/250 kg.*Meridian.*tow if offered/),
      })
      expect(journal.objective).toContain('another star')
      expect(refusal()).toMatch(/another star.*Sol.*250 kg each way/)
      const fuel = c.ship.fuel
      const away = await jump(voyage, c, 'hyg/53879')
      try {
        expect(away.guide().title).toBe('Let the drive cool')
        for (let i = 0; i < 1801; i++) {
          away.play.step(1 / 60)
          away.play.present(1, 1 / 60)
        }
        expect(away.guide().title).toBe('Review a return to Sol')
        expect(away.game.journal.objective).toContain('Galaxy → Sol')
        const home = await jump(voyage, away, 'sun')
        try {
          expect(home.ship.frameId).toBe('earth')
          expect(home.ship.fuel).toBeCloseTo(fuel - 500, 2)
          await verifyFlight(home.log.snapshot(), voyage.authority, new AbortController().signal)
          expect(home.guide().reason).toMatch(/Meridian.*Quote transfer.*tow if offered/)
          meridian(home)
        } finally {
          home.close()
        }
      } finally {
        away.close()
      }
    } finally {
      c.close()
      voyage.dispose()
    }
  },
  60_000,
)

it.each([
  { id: 'venus', item: 'shield', payload: 'standard', merit: 0, fare: 250 },
  { id: 'mercury', item: 'engine', payload: 'relay', merit: 0, fare: 200 },
  { id: 'callisto', item: 'shield', payload: 'relay', merit: 30, fare: 160 },
  { id: 'ganymede', item: 'engine', payload: 'standard', merit: 5, fare: 225 },
  { id: 'titan', item: 'shield', payload: 'standard', merit: 0, fare: 250 },
] as const)(
  'checks both $fare kg fares before giving up the $item at $id',
  ({ id, item, payload, merit, fare }) => {
    const start = departure(item)
    const local = openJourney(system, 1, 'sol', parked(id, arrivalTime + 60, { height: 400_000 }))
    try {
      local.t.select(id)
      const base = local.t.current()
      for (const fuel of [
        2 * fare - 0.001,
        2 * fare,
        2 * fare + 0.001,
        4 * fare - 0.001,
        4 * fare,
        4 * fare + 0.001,
      ]) {
        const game = createProgression('sol', 1, start.game.journal)
        const { journal } = game
        const flight = {
          ...base,
          ship: { ...base.ship, fuel },
          outfit: { finish: 'ivory', payload },
          merit,
        } as const
        const advice = () => {
          game.advance(flight, 0)
          return campaignHint({ flight, journal, scanProgress: 0, panel: 'flight' }, signals)!
        }
        const hint = advice()
        const refusal = transferAlternative({ flight, journal }, 'earth', short)
        if (fuel < 2 * fare) {
          expect(hint.reason).toContain('saved flights')
          expect(refusal).toContain('saved flights')
          expect(journal.objective).toContain('Check saved flights')
          continue
        }
        const trade = fuel < 4 * fare
        if (trade) {
          expect(hint.title).toBe('Review drive trade-in')
          expect(hint.reason).toContain(fare + ' kg each')
          expect(journal.objective).toContain('Trade ' + item)
          expect(refusal).toContain('before scanning')
          const parent = base.primary.body.parentId!
          if (parent !== 'sun')
            expect(transferAlternative({ flight, journal }, parent, short)).toContain(
              'before scanning',
            )
          expect(game.act({ type: 'upgrade', item: 'jump', tradeIn: item }, flight).accepted).toBe(
            true,
          )
        } else {
          expect(journal.objective).toContain('Scan')
          expect(refusal).not.toContain('Trade')
        }
        expect(advice().title).toBe('Scan ' + base.primary.body.name)
        expect(game.act({ type: 'scan' }, flight).accepted).toBe(true)
        game.advance(flight, 4)
        expect(game.act({ type: 'collect' }, flight).accepted).toBe(true)
        expect(advice().title).toBe('Review Jump drive ' + (trade ? 2 : 1))
        expect(game.act({ type: 'upgrade', item: 'jump' }, flight).accepted).toBe(true)
        expect(journal.upgrades[item]).toBe(Number(!trade))
        expect(advice().title).toBe('Return to Earth by jump drive')
      }
    } finally {
      start.close()
      local.close()
    }
  },
)

it('keeps a funded survey, a distant approach and a real fuel stop distinct', () => {
  const start = departure('engine')
  const scanner = departure('scanner')
  const venus = openJourney(system, 1, 'sol', parked('venus', arrivalTime + 60, { fuel: 535 }))
  const distant = openJourney(
    system,
    1,
    'sol',
    parked('venus', arrivalTime + 60, { fuel: 535, height: 800_000 }),
  )
  const mars = openJourney(system, 1, 'sol', parked('mars', arrivalTime + 60, { fuel: 535 }))
  try {
    venus.t.select('venus')
    const f = venus.t.current()
    const advice = (flight: typeof f, game = start.game) => {
      game.advance(flight, 0)
      const session = { flight, journal: game.journal, scanProgress: 0, panel: 'flight' as const }
      return {
        hint: campaignHint(session, signals)!,
        refusal: transferAlternative(session, 'earth', short),
      }
    }
    const funded = advice(f, scanner.game)
    expect(funded.hint.title).toBe('Scan Venus')
    expect(funded.refusal).toMatch(/Scan Venus.*Jump drive 2/)
    const inbound = advice({ ...f, orbit: { ...f.orbit, apoapsis: 0.55 * f.primary.soi } })
    expect(inbound.hint.title).toBe('Review the approach')
    expect(inbound.refusal).toContain('Check the course')
    const high = advice(distant.t.current())
    expect(high.hint.reason).toContain('saved flights')
    expect(high.refusal).not.toMatch(/back to Sol|Trade/)
    const station = advice(mars.t.current())
    expect(station.hint.reason).toContain('Aster Vale')
    expect(station.refusal).toContain('Aster Vale')
  } finally {
    start.close()
    scanner.close()
    venus.close()
    distant.close()
    mars.close()
  }
})
