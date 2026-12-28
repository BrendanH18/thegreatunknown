import { readFileSync } from 'node:fs'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { Passage } from '../src/flight/journey'
import { restoredShip } from '../src/flight/journeyOrbit'
import { serviceFlight, verifiedService } from '../src/flight/journeyService'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { quoteJump } from '../src/game/jump'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

const system = solarSystem()
const signal = new AbortController().signal
const seed = 1
const dt = 1 / 60

afterEach(() => vi.unstubAllGlobals())

async function jumpRoute(mode: 'sol' | 'sandbox') {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const voyage = await openVoyage(mode, seed, signal)
  onTestFinished(() => voyage.dispose())
  const destination = (await voyage.resolve('hyg/16496'))!
  expect(destination.available).toBe(true)
  return { voyage, star: destination.star }
}

async function land(bodyId: string, mode: 'sol' | 'sandbox', fuel: number, latitude = 0) {
  // Borrow just the last 25 m of a practice approach for both ships. The
  // journey supplies the real upgrades, mission tracker and gear contact.
  const site = { latitude, longitude: 0 }
  const start = await nearSurfaceStart(system, seed, { bodyId, site }, undefined, signal)
  const { t, ship, play, game, log, close } = openJourney(system, seed, mode, start)
  onTestFinished(close)
  const deck = t.landing!
  const reading = () => deck.view()!.reading
  const rate = (vertical: number) => deck.command({ type: 'rate', vertical, east: 0, north: 0 })
  const missions = t.missions!
  const kind = mode === 'sol' ? 'survey' : 'shakedown'
  const order = { bodyId, systemId: 'sun', kind } as const
  play.dispatch({ type: 'target', id: bodyId })
  missions.accept(order, t.current(), game.journal, t.ports!.log, [])
  expect(missions.ledger.active).toMatchObject({ ...order, proofs: [] })
  expect(game.journal.upgrades.engine).toBe(mode === 'sol' ? 0 : 3)

  async function until(done: () => boolean, seconds: number) {
    for (let i = 0; i < seconds / dt && !done() && !t.nav.paused; i++) {
      play.step(dt)
      log.switched()
      if (!t.stats().accepted && deck.local) {
        // Loading the gear solver suspends the simulation clock.
        await new Promise((resolve) => setTimeout(resolve, 2))
        continue
      }
      play.present(1, dt)
      log.observe()
    }
    expect(done(), t.endCause || deck.view()?.message || play.read().message).toBe(true)
  }

  async function launch() {
    deck.command({ type: 'launch' })
    await until(() => reading().gap >= 6, 6)
    expect(deck.view()).toMatchObject({ phase: 'free', mode: 'rate', vertical: 3 })
    deck.command({ type: 'mode', mode: 'ascent' })
    expect(deck.view()).toMatchObject({ refused: true, mode: 'rate' })
  }

  async function climb(speed: number) {
    await launch()
    deck.command({ type: 'mode', mode: 'level' })
    deck.command({ type: 'throttle', value: 1 })
    await until(() => reading().vertical >= speed, 60)
    deck.command({ type: 'cut' })
  }

  async function survey() {
    deck.command({ type: 'close' })
    play.dispatch({ type: 'scan' })
    expect(game.stats().scanning).toBe(bodyId)
    await until(() => missions.ledger.active?.proofs.length === 1, 5)
    play.dispatch({ type: 'collect' })
    log.observe()
    expect(missions.ledger.active?.proofs).toMatchObject([{ type: 'discover' }, { type: 'dust' }])
    deck.command({ type: 'toggle' })
  }

  rate(-0.5)
  await until(() => ship.landed, 60)
  // Set the depleted tank once on stable support. Every later kg is flown.
  ship.fuel = fuel
  t.refresh(game.journal.upgrades.engine)
  return { t, ship, play, game, log, deck, reading, rate, until, launch, climb, survey }
}

it.each(['mars', 'io'])('surveys %s from the pads even when To orbit refuses', async (bodyId) => {
  const { ship, t, log, survey, launch } = await land(bodyId, 'sol', 1500)
  expect(t.current().altitude).toBeGreaterThan(0)
  await survey()
  expect(ship).toMatchObject({ fuel: 1500, landed: true })
  expect(currentRecord(log.snapshot()).missions.active?.proofs).toHaveLength(2)
  await launch()
})

it('flies a stock Moon survey out of a valley and lands with both proofs', async () => {
  const { t, ship, play, game, log, deck, reading, rate, until, launch, survey } = await land(
    'moon',
    'sol',
    1000,
    15,
  )
  expect(t.current().altitude).toBeLessThan(-200)
  deck.command({ type: 'close' })
  play.dispatch({ type: 'scan' })
  expect(game.stats().scanning).toBe('')
  deck.command({ type: 'toggle' })
  await launch()
  rate(10)
  await until(() => reading().gap >= 250, 30)
  rate(0)
  await until(() => Math.abs(reading().vertical) < 0.1, 10)
  expect(t.current().altitude).toBeGreaterThan(0)
  await survey()
  deck.command({ type: 'mode', mode: 'approach' })
  await until(() => reading().gap <= 8.15 && Math.abs(reading().vertical) < 0.08, 45)
  deck.command({ type: 'mode', mode: 'rate' })
  rate(-0.5)
  await until(() => ship.landed, 30)
  expect(ship.integrity).toBe(1)
  expect(ship.fuel).toBeGreaterThan(750)
  const voyage = await openVoyage('sol', seed, signal)
  onTestFinished(() => voyage.dispose())
  const saved = await verifyFlight(log.snapshot(), voyage.authority, signal)
  expect(currentRecord(saved)).toMatchObject({
    surface: { bodyId: 'moon' },
    missions: { active: { proofs: [{ type: 'discover' }, { type: 'dust' }] } },
  })
}, 15000)

it.each([
  [3000, false],
  [4000, true],
] as const)(
  'buys a drive on Mars and checks the return fare after launching with %d kg',
  async (fuel, canReturn) => {
    const { t, play, game, log, deck, reading, until, climb, survey } = await land(
      'mars',
      'sol',
      fuel,
    )
    await survey()
    deck.command({ type: 'close' })
    play.dispatch({ type: 'panel', panel: 'upgrades' })
    play.dispatch({ type: 'upgrade', item: 'jump' })
    play.dispatch({ type: 'panel', panel: 'flight' })
    expect(game.journal.upgrades.jump).toBe(1)
    deck.command({ type: 'toggle' })
    await climb(1000)
    await until(() => reading().gap >= 131000, 180)
    expect(t.current().density).toBe(0)
    expect(log.problem()).toBe('')
    const { star, voyage } = await jumpRoute('sol')
    await verifyFlight(log.snapshot(), voyage.authority, signal)
    const quote = quoteJump(star, game.journal, play.preview())
    expect(quote.blocked).toBeNull()
    expect(quote.availableKg >= 2 * quote.fuelKg).toBe(canReturn)
  },
  15000,
)

it.each([600, 1000, 2600])(
  'coasts to free Sandbox service from the Moon with %d kg and Sea trials active',
  async (fuel) => {
    const { t, ship, play, game, log, deck, reading, until, climb } = await land(
      'moon',
      'sandbox',
      fuel,
    )
    const { voyage, star } = await jumpRoute('sandbox')
    // Substitute the view exchange only. Verify the service record, restore
    // the replacement journey and check it against the held source.
    const exchange: Passage['exchange'] = vi.fn<Passage['exchange']>(async (request, signal) => {
      if (request.kind !== 'service') throw Error('Expected Sandbox service')
      const record = await verifiedService(request, voyage, play.read(), signal)
      const start = { ship: restoredShip(system, record), time: record.voyage.snapshot.time }
      const next = openJourney(system, seed, 'sandbox', start, record)
      onTestFinished(next.close)
      request.confirm(next.play.present(1, 0), system, record)
      expect(next.ship.fuel).toBe(18000)
      expect(next.t.missions!.ledger.active).toEqual(t.missions!.ledger.active)
    })
    const passage = { system, voyage, generation: 1, exchange } as Passage
    function refuel() {
      deck.command({ type: 'close' })
      play.dispatch({ type: 'panel', panel: 'menu' })
      return serviceFlight('refuel', passage, game, t, play, log, false, () => true, signal)
    }

    await climb(300)
    const remaining = ship.fuel
    // A valid fare alone cannot clear the journey's terrain check.
    expect(quoteJump(star, game.journal, play.preview()).blocked).toBeNull()
    expect(log.problem()).toMatch(/terrain/)
    expect(await refuel()).toMatch(/terrain/)
    expect(exchange).not.toHaveBeenCalled()
    play.dispatch({ type: 'panel', panel: 'flight' })
    deck.command({ type: 'toggle' })
    await until(() => reading().gap >= 15000, 60)
    expect(ship.fuel).toBe(remaining)
    expect(reading().vertical).toBeGreaterThan(0)
    expect(log.problem()).toBe('')
    expect(await refuel()).toBe('')
    expect(exchange).toHaveBeenCalledOnce()
  },
  15000,
)
