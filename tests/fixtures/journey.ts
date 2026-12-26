import { vi } from 'vitest'
import { defaultSettings } from '../../src/core'
import type { FlightRecord, Mode, Ship, StarSystem } from '../../src/core/contracts'
import { createActions } from '../../src/flight/actions'
import type { Passage } from '../../src/flight/journey'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { trackFlight } from '../../src/flight/journeyRecord'
import { createLanding } from '../../src/flight/landing'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createMissionTracker } from '../../src/game/missionTracker'
import { createForecast, createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'

// Use the same pilots, orbit stepper, gear, thermal state and event log as
// play. Only screen, audio, input device and catalogue I/O are absent here.
export function openJourney(
  system: StarSystem,
  seed: number,
  mode: Mode,
  start: { ship: Ship; time: number },
  record?: FlightRecord,
  visitOmitted = false,
) {
  vi.stubGlobal('document', { hidden: false })
  const { ship, time } = start
  const missions = createMissionTracker(
    record && 'missions' in record ? record.missions : undefined,
  )
  const game = createProgression(mode, seed, record?.voyage.snapshot.journal, missions)
  const surface = flightSurface(seed)
  const sim = createForecast(system, surface)
  const t = createTicks(
    ship,
    time,
    sim.dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    game.journal.upgrades.engine,
    sim.beginPrediction,
    record && {
      temperatureK: record.temperatureK,
      shieldKg: record.shieldKg,
      integrity: ship.integrity,
    },
    surface,
    system,
    {
      createLanding,
      ...start,
      seed,
      missions,
      journal: visitOmitted ? { ...game.journal, visited: [] } : game.journal,
      ...(record && 'expedition' in record && { expedition: record.expedition }),
      ...(record && 'shipLog' in record && { shipLog: record.shipLog }),
    },
  )
  const controls = { read: vi.fn(), rebind: vi.fn(), stats: () => ({}), dispose: vi.fn() }
  const play = createActions(t, {
    settings: defaultSettings(),
    game,
    isolated: false,
    campaign: { live: true },
    input: controls,
    audio: { update: vi.fn(), cue: vi.fn(), unlock: vi.fn(), stats: () => ({}), dispose: vi.fn() },
    focus: vi.fn(),
    store: () => true,
    diagnostics: () => ({}),
  })
  const passage = {
    system,
    time,
    ship,
    record,
    voyage: { authority: { mode, seed, generatorVersion: 1 } },
  } as Passage
  const log = trackFlight(passage, game, t, play)
  log.adopt()
  const close = () => {
    log.dispose()
    play.dispose()
  }
  return { t, ship, time, game, controls, play, log, close }
}
