import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { FlightRecord, MissionScene } from '../src/core/contracts'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { restoredShip } from '../src/flight/journeyOrbit'
import { currentRecord } from '../src/game/flightRecord'
import { buildMissionBoard, missionHint } from '../src/game/missionBrief'
import { altitudeRange } from '../src/ui/autopilotPrograms'
import { surveyReadout } from '../src/ui/surveyReadout'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const saturn = system.bodies.find((b) => b.id === 'saturn')!

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each(['sol', 'sandbox'] as const)(
  'can complete First light in %s after reloading a scan in a safe 740 km Saturn orbit',
  (mode) => {
    function start(record?: FlightRecord) {
      const time = record?.voyage.snapshot.time ?? arrivalTime
      const ship = record
        ? restoredShip(system, record)
        : circularStart(saturn, time, 740_000, 0, 0, 90)
      const { play, game, t, log, close } = openJourney(system, 1, mode, { ship, time }, record)
      onTestFinished(close)
      t.select(saturn.id)
      const tracker = t.missions!
      const scene = (): MissionScene => ({
        flight: t.current(),
        journal: game.journal,
        shipLog: t.ports!.log,
        samples: [],
        ledger: tracker.ledger,
        merit: tracker.merit,
      })
      const board = () => buildMissionBoard(scene(), [], '', false)
      return { play, game, tracker, log, scene, board }
    }
    const a = start()
    const { flight, journal, shipLog } = a.scene()
    expect(altitudeRange(flight)?.min).toBe(740)
    const offer = a.board().offers.find((row) => row.kind === 'survey')!
    expect(offer.steps[1]?.hint).toMatch(/720 km.*820 km/)
    a.tracker.accept(offer, flight, journal, shipLog, [])
    a.play.dispatch({ type: 'scan' })
    for (let i = 0; i < 300; i++) {
      a.play.step(1 / 60)
      a.play.present(1, 1 / 60)
      a.log.observe()
    }
    expect(a.scene().flight.density).toBe(0)
    expect(a.scene().flight.ship.integrity).toBe(1)
    expect(a.tracker.ledger.active?.proofs).toMatchObject([{ type: 'discover' }])
    const b = start(currentRecord(a.log.snapshot()))
    expect(b.board().active?.steps[1]?.label).toContain('820 km')
    expect(missionHint(b.scene())).toBe('Collect orbital dust · Within 820 km')
    const write = vi.fn()
    const button = {
      querySelector: () => ({ style: {} }),
      classList: { toggle: vi.fn() },
    } as unknown as HTMLButtonElement
    surveyReadout(button, write)(b.play.present(1, 0), 'Collect')
    expect(write).toHaveBeenCalledWith('.surveyLimit', 'In range · 0–820 km')
    b.play.dispatch({ type: 'collect' })
    b.log.observe()
    expect(b.game.journal.sampled).toEqual([saturn.id])
    expect(b.game.journal.resources).toBe(2)
    expect(b.tracker.file(b.scene().flight.time)).toContain('+2 merit')
    expect(currentRecord(b.log.snapshot()).missions.reports[0]).toMatchObject({
      kind: 'survey',
      bodyId: saturn.id,
      proofs: [{ type: 'discover' }, { type: 'dust' }],
    })
  },
)
