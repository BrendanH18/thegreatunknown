import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { createFlightAlert } from '../src/ui'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['deimos', 15, 3, 89],
  ['enceladus', -30, 10, 2042],
] as const)(
  'lands on %s with the first bearing intact after a vertical climb',
  async (bodyId, latitude, speed, gap) => {
    const system = solarSystem()
    const signal = new AbortController().signal
    const site = { latitude, longitude: 0 }
    const start = await nearSurfaceStart(system, 1, { bodyId, site }, undefined, signal)
    const { t, play, ship, game, log, close } = openJourney(system, 1, 'sol', start)
    onTestFinished(close)
    const deck = t.landing!
    const missions = t.missions!
    const reading = () => deck.view()!.reading
    const rate = (vertical: number) => deck.command({ type: 'rate', vertical, east: 0, north: 0 })
    async function until(done: () => boolean, seconds: number) {
      for (let i = 0; i < 60 * seconds && !done() && !t.nav.paused; i++) {
        play.step(1 / 60)
        log.switched()
        if (!t.stats().accepted && deck.local) {
          await new Promise<void>((resolve) => setImmediate(resolve))
          continue
        }
        play.present(1, 1 / 60)
        log.observe()
      }
      expect(done(), t.endCause || deck.view()?.message || play.read().message).toBe(true)
    }

    // Fly the last 25 m and file First light on the pads. Only set the tank here.
    function accept(kind: 'survey' | 'baseline') {
      const order = { bodyId, systemId: 'sun', kind }
      missions.accept(order, t.current(), game.journal, t.ports!.log, deck.field.samples)
      expect(missions.ledger.active).toMatchObject({ ...order, proofs: [] })
    }
    play.dispatch({ type: 'target', id: bodyId })
    accept('survey')
    rate(-0.5)
    await until(() => ship.landed, 500)
    ship.fuel = 18000
    t.refresh(game.journal.upgrades.engine)
    deck.command({ type: 'close' })
    play.dispatch({ type: 'scan' })
    await until(() => missions.ledger.active?.proofs.length === 1, 5)
    play.dispatch({ type: 'collect' })
    log.observe()
    expect(missions.file(t.current().time)).toContain('+2 merit')
    accept('baseline')

    deck.command({ type: 'toggle' })
    deck.command({ type: 'launch' })
    await until(() => reading().gap >= 6, 6)
    deck.command({ type: 'mode', mode: 'ascent' })
    expect(deck.view()).toMatchObject({ refused: true, mode: 'rate', vertical: 3 })
    if (speed !== 3) rate(speed)
    await until(() => reading().gap >= gap, 250)
    deck.command({ type: 'cut' })
    deck.command({ type: 'close' })
    play.dispatch({ type: 'scan' })
    await until(() => missions.ledger.active?.proofs.length === 1, 5)
    const proof = missions.ledger.active!.proofs[0]!
    expect(proof).toMatchObject({ type: 'reading', bodyId })
    const alert = createFlightAlert()
    // At 3 m/s the ship leaves Deimos for good. On Enceladus it falls back.
    expect(alert(play.read(), false, deck.instruments())).toMatchObject(
      bodyId === 'deimos'
        ? { critical: false, warning: undefined }
        : { critical: true, warning: expect.stringContaining('Impact risk') },
    )
    await until(() => t.current().time >= proof.time + 10, 11)

    if (bodyId === 'deimos') {
      // A risky climb gets one warning. A pilot can still choose to
      // leave, or briefly accelerate and return to the landing controls.
      play.dispatch({ type: 'warp', factor: 100 })
      expect(t.nav.warp).toBe(1)
      expect(play.read().message).toContain('Press again to warp')
      play.dispatch({ type: 'warp', factor: 100 })
      await until(() => t.current().time >= proof.time + 15, 1)
      expect(t.nav.warp).toBe(100)
      expect(play.read().message).not.toContain('Press again to warp')
      play.dispatch({ type: 'warp', factor: 1 })
    }

    deck.command({ type: 'toggle' })
    if (bodyId === 'deimos') {
      // Approach can coast but cannot point thrust down to prevent an escape.
      play.dispatch({ type: 'control', axis: 'surge', value: -1 })
      await until(() => reading().vertical <= -0.1, 60)
      play.dispatch({ type: 'control', axis: 'surge', value: 0 })
    }
    deck.command({ type: 'mode', mode: 'approach' })
    await until(() => deck.view()?.message === 'Hover · take control to land', 600)
    expect(reading().gap).toBeCloseTo(8, 0)
    deck.command({ type: 'mode', mode: 'rate' })
    rate(-0.5)
    await until(() => ship.landed, 500)
    expect(ship).toMatchObject({ frameId: bodyId, integrity: 1 })
    expect(ship.fuel).toBeLessThan(18000)
    expect(log.saveProblem()).toBe('')
    const voyage = await openVoyage('sol', 1, signal)
    onTestFinished(() => voyage.dispose())
    const saved = await verifyFlight(log.snapshot(), voyage.authority, signal)
    expect(currentRecord(saved)).toMatchObject({
      surface: { bodyId },
      missions: { active: { kind: 'baseline', proofs: [proof] } },
    })
    if (bodyId === 'deimos') {
      // A new takeoff gets its own warning even with the same bearing.
      play.dispatch({ type: 'faster' })
      expect(t.nav.warp).toBe(1)
      expect(play.read().message).toContain('Warp locked at 1×')
      deck.command({ type: 'launch' })
      await until(() => reading().gap >= gap, 60)
      deck.command({ type: 'close' })
      // Closing the panel leaves Rate flying. A rejected press must
      // explain why and must not acknowledge a future escape.
      async function blocked(reason: string) {
        for (let i = 0; i < 2; i++) {
          play.dispatch({ type: 'faster' })
          const now = t.current().time
          await until(() => t.current().time >= now + 0.2, 1)
          expect(t.nav.warp).toBe(1)
          expect(alert(play.read(), false, deck.instruments()).message).toBe(reason)
        }
      }
      await blocked('Landing controls · Warp locked at 1×')
      expect(deck.assisted).toBe(true)
      play.dispatch({ type: 'disengage' })
      expect(deck.assisted).toBe(false)
      play.dispatch({ type: 'control', axis: 'roll', value: 1 })
      await blocked('Release flight controls to warp')
      play.dispatch({ type: 'control', axis: 'roll', value: 0 })
      await until(() => reading().gap >= gap + 10, 10)
      play.dispatch({ type: 'pause' })
      play.dispatch({ type: 'faster' })
      expect(play.read().message).toBe('Warp unavailable')
      play.dispatch({ type: 'pause' })
      play.dispatch({ type: 'warp', factor: 100 })
      expect(t.nav.warp).toBe(1)
      expect(play.read().message).toContain('Press again to warp')
      play.dispatch({ type: 'warp', factor: 100 })
      expect(t.nav.warp).toBe(100)
    }
  },
  30_000,
)
