import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { AutopilotRequest, Controls } from '../../src/core/contracts'
import { arrivalTime } from '../../src/flight/arrival'
import { insertion } from '../../src/flight/journeyOrbit'
import { readSurvey } from '../../src/flight/surveyGuide'
import { quoteJump } from '../../src/game'
import { verifyFlight } from '../../src/game/flightRecord'
import { openJourney } from '../fixtures/journey'
import { openVoyage } from '../fixtures/voyage'

afterEach(() => vi.unstubAllGlobals())

// OP43. Arrive by transfer, then spend enough fuel to require the cheaper fare.
// Keep the actual arrival geometry, steering losses, upgrades and survey ledger.
it.each([
  ['shield', 475],
  ['engine', 475],
  ['shield', 340],
  ['engine', 340],
  ['shield', 265],
] as const)(
  'guides a seed 47 %s ship with %i kg through the dust pass',
  async (item, fuel) => {
    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
    const signal = new AbortController().signal
    const voyage = await openVoyage('unknown', 47, signal)
    const system = voyage.system(voyage.home)
    const ship = insertion(system, (await voyage.resolve(voyage.home.id))!)
    const world = system.bodies.find((body) => body.name === 'World 2')!
    const run = openJourney(system, 47, 'unknown', { ship, time: arrivalTime })
    const { play, game, t, log, controls } = run
    const { journal } = game
    const { dispatch } = play
    function step(n = 1) {
      for (let i = 0; i < n; i++) {
        play.step(1 / 60)
        play.present(1, 1 / 60)
        log.observe()
      }
    }
    function guide() {
      const request = readSurvey(t, game, play.read(), voyage, log.problem)!
      dispatch({ type: 'panel', panel: 'menu' })
      const shown = readSurvey(t, game, play.read(), voyage, log.problem, request)
      expect(shown?.hint).toEqual(request.hint)
      dispatch({ type: 'panel', panel: 'flight' })
      return shown!.hint!
    }
    function quote(request: AutopilotRequest) {
      dispatch({ type: 'panel', panel: 'autopilot' })
      dispatch({ type: 'quote', request })
      const draft = () => play.read().autopilot!.draft!
      for (let i = 0; draft().state === 'computing' && i < 60_000; i++) play.present(1, 1 / 60)
      return draft()
    }
    function fly(request: AutopilotRequest) {
      expect(quote(request).state).toBe('ready')
      dispatch({ type: 'engage', request })
      expect(play.read().autopilot!.engaged).toBe(true)
      for (let i = 0; play.read().autopilot!.engaged && i < 200_000; i++) step()
      expect(play.read().autopilot!.engaged).toBe(false)
      step(5)
    }
    try {
      t.select(ship.frameId)
      dispatch({ type: 'scan' })
      step(260)
      dispatch({ type: 'collect' })
      step(2)
      dispatch({ type: 'upgrade', item })
      step(5)
      expect(journal.upgrades[item]).toBe(1)
      dispatch({ type: 'target', id: world.id })
      fly({ program: 'transfer', targetId: world.id })
      expect(ship.frameId).toBe(world.id)
      controls.read.mockImplementation((axes: Controls) => {
        axes.throttle = 1
      })
      for (let i = 0; ship.fuel > fuel && i < 6000; i++) step()
      controls.read.mockImplementation((axes: Controls) => {
        axes.throttle = 0
      })
      step(30)
      expect(ship.fuel).toBeCloseTo(fuel, -1)
      expect(t.current().orbit.periapsis - world.radius).toBeGreaterThan(500_000)
      const retarget = item === 'shield' && fuel === 340
      if (retarget) dispatch({ type: 'target', id: null })
      const first = guide()
      expect(first.reason).not.toContain('Change altitude')
      if (fuel === 265) {
        expect(journal.objective).toContain('Check saved flights')
        expect(first.reason).toMatch(/250 kg.*saved flights/)
        expect(first.reason).not.toMatch(/Prograde|Coast to|Trade your/)
        return
      }

      expect(journal.objective).toContain('Survey guide')
      expect(first).toMatchObject({ title: 'Coast to apoapsis', targetId: world.id })
      expect(first.reason).toMatch(/Coast to → Apoapsis.*guide.*retrograde.*450 km/)
      if (fuel === 475) {
        const circular = quote({ program: 'altitude', altitude: 450_000 })
        expect(circular.state).toBe('refused')
        expect(circular.reason).toMatch(/Needs [34],\d{3} m\/s/)
        dispatch({ type: 'panel', panel: 'flight' })
      }
      fly({ program: 'coast', to: 'apoapsis' })
      const earlyTrade = item === 'engine' && fuel === 340
      if (earlyTrade) {
        // A pilot may already have taken the exchange. Reprice with the stock engine.
        dispatch({ type: 'upgrade', item: 'jump', tradeIn: item })
        step()
        expect(journal.upgrades).toMatchObject({ engine: 0, jump: 1 })
      }
      const advice = guide()
      expect(advice.title).toBe('Lower periapsis at apoapsis')
      expect(advice.reason).toContain('250 kg')
      expect(advice.reason).toMatch(fuel === 340 ? /less than.*100 kg/ : /Keep 100 kg/)
      expect(advice.reason).toMatch(/Add burn → Execute next burn.*stops automatically/)
      expect(advice.reason).toMatch(/Pe near 450 km.*Coast to → Periapsis/)
      if (earlyTrade) expect(advice.reason).not.toContain('Trade your')
      else
        expect(advice.reason).toContain('Trade your ' + item + ' for Jump drive 1 before scanning')

      // Enter the displayed burn, including its sign and rounding, in the paused planner.
      const [, delay, speed] = advice.reason.match(/T\+(\d+) s · Prograde (-[\d.]+) m\/s/)!
      const before = ship.fuel
      const node = {
        time: t.current().time + Number(delay),
        prograde: Number(speed),
        normal: 0,
        radial: 0,
      }
      dispatch({ type: 'panel', panel: 'orbit' })
      dispatch({ type: 'burn', nodes: [node] })
      for (let i = 0; t.planning.display.state === 'computing' && i < 5000; i++)
        play.present(1, 1 / 60)
      expect(t.planning.display.impulses).toBe(1)
      dispatch({ type: 'execute' })
      expect(t.planning.display.guidance).toBeTruthy()
      for (let i = 0; t.planning.display.guidance && i < 6000; i++) step()
      expect(play.read().message).toContain('Burn complete')
      expect(before - ship.fuel).toBeLessThan(25)
      expect(t.current().orbit.periapsis - world.radius).toBeCloseTo(450_000, -4)
      expect(t.current().orbit.apoapsis!).toBeGreaterThan(world.radius + 50_000_000)
      if (!earlyTrade) {
        expect(guide().reason).toMatch(/Trade your .*before scanning.*Coast to → Periapsis/)
        dispatch({ type: 'upgrade', item: 'jump', tradeIn: item })
        step()
      }
      expect(guide().title).toBe('Coast to periapsis')
      fly({ program: 'coast', to: 'periapsis' })
      expect(t.current().altitude).toBeLessThan(500_000)
      if (retarget) {
        expect(guide().title).toBe('Select World 2')
        dispatch({ type: 'target', id: world.id })
        step()
      }
      expect(guide().title).toBe('Scan World 2')
      dispatch({ type: 'scan' })
      step(260)
      expect(guide().title).toBe('Collect orbital dust')
      dispatch({ type: 'collect' })
      step()
      expect(guide().title).toBe('Review Jump drive 2')
      dispatch({ type: 'upgrade', item: 'jump' })
      step()
      expect(ship.fuel).toBeGreaterThan(fuel === 475 ? 350 : 250)
      const sol = (await voyage.resolve('sun'))!.star
      expect(quoteJump(sol, journal, t.current())).toMatchObject({ blocked: null, fuelKg: 250 })
      const saved = await verifyFlight(log.snapshot(), voyage.authority, signal)
      expect(saved.voyage.snapshot.journal.upgrades.jump).toBe(2)
    } finally {
      run.close()
      voyage.dispose()
    }
  },
  60_000,
)
