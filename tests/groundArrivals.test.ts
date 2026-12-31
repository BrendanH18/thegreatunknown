import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { Ship } from '../src/core/contracts'
import { circularStart } from '../src/flight/arrival'
import { insertion } from '../src/flight/journeyOrbit'
import { norm } from '../src/physics/vectors'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

// Planets close to their star. Its pull moves a low periapsis by tens of
// kilometres within a few orbits.
const dt = 1 / 60
const time = 21074220
afterEach(() => vi.unstubAllGlobals())

async function visit(key: string) {
  const signal = new AbortController().signal
  const voyage = await openVoyage('unknown', 0, signal)
  onTestFinished(() => voyage.dispose())
  const destination = (await voyage.resolve(key, signal))!
  const system = voyage.system(destination.star)
  return { system, arrival: () => insertion(system, destination, time) }
}
type System = Awaited<ReturnType<typeof visit>>['system']

function fly(system: System, ship: Ship, at = time) {
  const { t, play, close } = openJourney(system, 0, 'unknown', { ship, time: at })
  onTestFinished(close)
  /** Coast on, warping again after every stop. Returns every ground warning. */
  function coast(seconds: number, top: number) {
    const from = t.current().time
    const warnings: { at: number; message: string }[] = []
    let low = Infinity
    const note = () => {
      const { message } = play.read()
      if (/[Gg]round ahead/.test(message)) warnings.push({ at: t.current().time - from, message })
    }
    while (!t.endCause && t.current().time < from + seconds) {
      if (t.nav.warp === 1) {
        if (t.stats().reason === 'ground ahead') note()
        for (const rate of [2, 5, 10, 100, 1000, 10_000, 100_000]) {
          if (rate > top) break
          play.dispatch({ type: 'warp', factor: rate })
          if (t.nav.warp > 1) continue
          note()
          play.dispatch({ type: 'warp', factor: rate })
        }
      }
      play.step(dt)
      const { clearance, altitude } = t.current()
      low = Math.min(low, clearance ?? altitude)
    }
    return { warnings, low, end: t.endCause ? t.current().time - from : Infinity }
  }
  return { t, play, coast }
}

it.each([
  ['gen/1/11,-2,2/0', 30],
  ['gen/1/11,-1,0/0', 50],
  ['gen/1/11,-1,1/0', 50],
  ['gen/1/12,-1,1/0', 30],
] as const)(
  'does not tell a pilot to thrust in the clear orbit that Autopilot flew at %s',
  async (key, km) => {
    const { system, arrival } = await visit(key)
    const ship = arrival()
    const { play, coast } = fly(system, ship)
    const request = { program: 'altitude', altitude: km * 1000 } as const
    const autopilot = () => play.read().autopilot!
    play.dispatch({ type: 'panel', panel: 'autopilot' })
    play.dispatch({ type: 'quote', request })
    for (let i = 0; i < 60_000 && autopilot().draft?.state === 'computing'; i++) play.present(1, dt)
    play.dispatch({ type: 'engage', request })
    expect(autopilot().engaged).toBe(true)
    for (let i = 0; i < 100_000 && autopilot().engaged; i++) play.step(dt)
    expect(autopilot().engaged).toBe(false)
    const { mu } = system.bodies.find((b) => b.id === ship.frameId)!
    const period = 2 * Math.PI * Math.sqrt(norm(ship.position) ** 3 / mu)
    const { warnings, low, end } = coast(3 * period, 100)
    expect(end).toBe(Infinity)
    expect(low).toBeGreaterThan(5000)
    expect(warnings).toEqual([])
  },
  30_000,
)

it.each([
  // On rails this ship meets the ground after about 852 s. The star lifts it
  // clear by 600 m and brings it down one pass later.
  [
    'does not warn of ground that only a Kepler orbit meets',
    'gen/1/11,-1,1/0',
    'p0',
    [
      157741315.9655407, 2495.458744466305, 32.0417007105425, -23.395060691982508,
      -97.66698609106243,
    ],
  ],
  // An approach stop comes in the same tick as this slowdown.
  [
    'still warns of the ground after another stop came first',
    'gen/1/13,-1,1/0',
    'p2',
    [
      176719254.10395488, 1916.6646391153338, 24.917865376919508, 15.143078109249473,
      175.54556412622333,
    ],
  ],
] as const)(
  '%s',
  async (_, key, planet, [at, height, latitude, longitude, heading]) => {
    const { system } = await visit(key)
    const body = system.bodies.find((b) => b.id === `${key}/disk/${planet}`)!
    const ship = circularStart(body, at, height, latitude, longitude, heading)
    const { warnings, end } = fly(system, ship, at).coast(6000, 10_000)
    expect(end).toBeLessThan(6000)
    expect(warnings).toHaveLength(1)
    expect(end - warnings[0]!.at).toBeGreaterThan(60)
    expect(end - warnings[0]!.at).toBeLessThan(1000)
  },
  30_000,
)
