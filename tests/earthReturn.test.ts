import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { arrive } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { createLanding } from '../src/flight/landing'
import { createTicks } from '../src/flight/ticks'
import { createProgression } from '../src/game'
import { createMissionTracker } from '../src/game/missionTracker'
import { createForecast, createOrbitStepper } from '../src/physics'
import { createPilot } from '../src/ship'
import { solarSystem } from '../src/universe'
import { own } from '../tools/flight/flying-return/owner'

const bits = new Uint8Array(gunzipSync(readFileSync('public/approach.bin')))

// Build the ticks as play.ts does, with the landing the forecast omits.
function ordinaryFlight() {
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const { ship, time: epoch } = arrive(earth, false)
  const surface = flightSurface(1)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const pilot = createPilot()
  const missions = createMissionTracker()
  const { journal } = createProgression('sol', 1, undefined, missions, 'sun')
  const t = createTicks(
    ship,
    epoch,
    dynamics,
    createOrbitStepper(system, surface),
    pilot,
    0,
    beginPrediction,
    undefined,
    surface,
    system,
    { createLanding, missions, seed: 1, journal, legacyLanding: null },
  )
  return { earth, ship, epoch, pilot, t, dynamics }
}

it.each([
  { start: 1, strafe: 0, end: 'gate' },
  { start: 660, strafe: 1, end: 'brake' },
  { start: 660, strafe: -1, end: 'brake' },
  { start: 3600, strafe: 0, end: 'brake' },
])(
  'leaves the station behind on the way down (tick $start, strafe $strafe)',
  async ({ start, strafe, end }) => {
    const live = ordinaryFlight()
    const { t } = live
    const root = own(live)
    const life = new AbortController()
    try {
      for (let i = 0; i < start; i++) {
        t.nav.controls.strafe = i < 600 ? strafe : 0
        t.tick(1 / 60, 0, 0)
      }
      const held = root.hold()
      const { guide } = root.claim(await root.prepare(held, bits, life.signal), held)
      expect(guide.send('begin', guide.sample())).toBe(true)
      for (let i = 0; i < 60000; i++) {
        guide.step(64, 8)
        const x = guide.sample()
        const choice =
          guide.waiting() ??
          (x.phase === 'offer' ? 'descend' : x.phase === 'checkpoint' ? 'lower' : null)
        if (x.phase === 'refused' || x.phase === 'gate' || choice === end) break
        if (choice) guide.send(choice, x)
      }
      const x = guide.sample()
      expect(t.ports!.stats().fenderContacts, x.notice).toBe(0)
      expect(end === 'gate' ? x.phase : guide.waiting(), x.notice).toBe(end)
    } finally {
      life.abort()
      root.dispose()
    }
  },
  60000,
)
