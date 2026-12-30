import { readFileSync } from 'node:fs'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { budget } from '../src/autopilot/surfaceThrust'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { quoteJump } from '../src/game/jump'
import { buildMissionBoard, missionHint } from '../src/game/missionBrief'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

const system = solarSystem()
const seed = 1
const signal = new AbortController().signal
const dt = 1 / 60

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['mars', 3350, 1000, '1.000 km/s'],
  ['moon', 1625, 300, '300 m/s'],
  ['io', 2225, 600, '600 m/s'],
  ['triton', 2157, 600, '600 m/s'],
] as const)(
  'keeps both fares after a delayed Cut from the lowest offered tank on %s',
  async (bodyId, oldOffer, speed, label) => {
    const site = { latitude: 0, longitude: 0 }
    const start = await nearSurfaceStart(system, seed, { bodyId, site }, undefined, signal)
    const { t, ship, play, log, game, close } = openJourney(system, seed, 'sol', start)
    onTestFinished(close)
    const deck = t.landing!
    const tracker = t.missions!
    const journal = game.journal
    const shipLog = t.ports!.log
    const scene = () => ({
      flight: t.current(),
      landingOpen: deck.active,
      ledger: tracker.ledger,
      merit: tracker.merit,
      samples: deck.field.samples,
      journal,
      shipLog,
    })
    const hint = () => missionHint(scene())
    const step = () => buildMissionBoard(scene(), [], '', false).active!.steps[0]!

    async function until(done: () => boolean, seconds: number) {
      for (let i = 0; i < seconds / dt && !done() && !t.nav.paused; i++) {
        play.step(dt)
        log.switched()
        if (!t.stats().accepted && deck.local) {
          await new Promise((resolve) => setTimeout(resolve, 2))
          continue
        }
        play.present(1, dt)
        log.observe()
      }
      expect(done(), t.endCause || deck.view()?.message || play.read().message).toBe(true)
    }

    // Earn the drive on the ground. Io and Triton have no station for Sea trials.
    play.dispatch({ type: 'target', id: bodyId })
    const here = { bodyId, systemId: 'sun' }
    tracker.accept({ ...here, kind: 'survey' }, t.current(), journal, shipLog, [])
    deck.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
    await until(() => ship.landed, 60)
    deck.command({ type: 'close' })
    play.dispatch({ type: 'scan' })
    await until(() => tracker.ledger.active?.proofs.length === 1, 5)
    play.dispatch({ type: 'collect' })
    log.observe()
    expect(tracker.file(t.current().time)).toContain('+2 merit')
    const kind = bodyId === 'io' || bodyId === 'triton' ? 'baseline' : 'shakedown'
    tracker.accept({ ...here, kind }, t.current(), journal, shipLog, [])
    expect(tracker.ledger.active).toMatchObject({ kind, proofs: [] })

    // Compare quotes without changing the live ship. Set its fuel only
    // once, at the first whole kg the board will sell as a round trip.
    const quote = (fuel: number) => {
      const flight = t.current()
      const trial = { ...ship, fuel }
      trial.deltaV = budget(trial, journal.upgrades.engine)
      return missionHint({ ...scene(), flight: { ...flight, ship: trial } })
    }
    expect(quote(oldOffer)).toContain('Low fuel')
    let minimum = oldOffer
    while (minimum < oldOffer + 200 && !quote(minimum).includes('Jump drive 1')) minimum++
    ship.fuel = minimum
    t.refresh(journal.upgrades.engine)
    expect(hint()).toBe('Flights → Upgrades → Jump drive 1')
    expect(step().hint).toMatch(/1000 kg.*both jumps/)
    play.dispatch({ type: 'panel', panel: 'upgrades' })
    play.dispatch({ type: 'upgrade', item: 'jump' })
    play.dispatch({ type: 'panel', panel: 'flight' })
    expect(journal.upgrades.jump).toBe(1)
    expect(quote(minimum - 1)).toContain('Low fuel')
    expect(hint()).toMatch(/Launch.*Level.*Jump/)
    expect(step().hint).toContain('Cut at Up ' + label)
    const gap = Number(step().hint.match(/Coast to Pad gap (\d+) km/)?.[1]) * 1000
    expect(gap).toBeGreaterThan(0)

    deck.command({ type: 'toggle' })
    deck.command({ type: 'launch' })
    await until(() => deck.view()!.reading.gap >= 6, 6)
    deck.command({ type: 'mode', mode: 'level' })
    deck.command({ type: 'throttle', value: 1 })
    expect(quote(oldOffer)).toContain('Low fuel · Keep 1000 kg')
    const climb = new Set<string>()
    await until(() => {
      if (deck.view()!.reading.vertical >= speed) return true
      climb.add(hint())
      return false
    }, 60)
    expect([...climb]).toEqual(['Level · Full throttle to Up ' + label])

    // Cover a full 0.2 s strip refresh and three seconds to react.
    const cut = new Set<string>()
    const deadline = t.current().time + 3.2
    await until(() => {
      cut.add(hint())
      return t.current().time >= deadline
    }, 4)
    expect([...cut]).toEqual(['Cut thrust · Coast clear'])
    expect(missionHint({ ...scene(), landingOpen: false })).toContain('Cut thrust')
    expect(quote(999)).toMatch(/Cut thrust.*Low fuel/)
    deck.command({ type: 'cut' })
    const coast: string[] = []
    await until(() => {
      const next = hint()
      if (next !== coast.at(-1)) coast.push(next)
      return deck.view()!.reading.gap >= gap
    }, 300)
    expect(coast).toEqual(['Coast clear · Check jump fares', 'Close panel → Galaxy'])
    expect(hint()).toBe('Close panel → Galaxy')
    deck.command({ type: 'close' })
    expect(hint()).toContain('Check both jump fares')
    // A few seconds to read the strip can carry the ship more than
    // 5 km above the atmosphere. The path still returns to the ground.
    const closed = t.current().time
    const route = new Set<string>()
    await until(() => {
      route.add(hint())
      return t.current().time >= closed + 15
    }, 16)
    expect([...route]).toEqual(['Galaxy · Check both jump fares'])
    expect(quote(999)).toMatch(/^Low fuel/)
    expect(log.problem()).toBe('')

    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
    const voyage = await openVoyage('sol', seed, signal)
    onTestFinished(() => voyage.dispose())
    const destination = (await voyage.resolve('hyg/16496'))!
    expect(destination.available).toBe(true)
    const fare = quoteJump(destination.star, journal, play.preview())
    expect(fare.blocked).toBeNull()
    expect(fare.fuelKg).toBe(500)
    expect(fare.availableKg).toBeGreaterThanOrEqual(2 * fare.fuelKg)
  },
  15000,
)
