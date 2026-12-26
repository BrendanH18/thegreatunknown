import { expect, it } from 'vitest'
import { portPose } from '../src/core/ports'
import { arrive } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { createLanding } from '../src/flight/landing'
import { createTicks } from '../src/flight/ticks'
import { createProgression } from '../src/game'
import { createMissionTracker } from '../src/game/missionTracker'
import { createForecast, createOrbitStepper } from '../src/physics'
import { planMeeting } from '../src/physics/meeting'
import { makePort, seatShip } from '../src/physics/ports'
import { createPilot } from '../src/ship'
import { createDockPilot } from '../src/ship/dockPilot'
import { solarSystem } from '../src/universe'

const system = solarSystem()
const earth = system.bodies.find((b) => b.id === 'earth')!
const surface = flightSurface(1)
const dt = 1 / 60
const tools = { createDockPilot, planMeeting }

function flight() {
  const { ship, time } = arrive(earth, false)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const missions = createMissionTracker()
  const { journal } = createProgression('sol', 1, undefined, missions, 'sun')
  const t = createTicks(
    ship,
    time,
    dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    0,
    beginPrediction,
    undefined,
    surface,
    system,
    { createLanding, missions, seed: 1, journal, legacyLanding: null },
  )
  /** Head for the docking face from this gap, at a relative speed. */
  function close(gap: number, rate: number) {
    const pose = portPose()
    makePort(system, 'earth')!.sample(time, pose)
    seatShip(ship, pose)
    for (const k of ['x', 'y', 'z'] as const) {
      ship.position[k] += gap * pose.out[k]
      ship.velocity[k] -= rate * pose.out[k]
    }
    t.synchronize()
  }
  return { t, ship, time, ports: t.ports!, close }
}

it('keeps the fender on whenever the clock really runs at 1×, whatever rate is selected', () => {
  const { t, ports, close } = flight()
  close(2, 6000)
  expect(t.warp(10)).toBe(true)
  t.nav.controls.throttle = 0.01
  t.tick(dt, 0)
  expect(t.stats().accepted).toBe(dt)
  expect(ports.stats().fenderContacts).toBe(1)
})

it('refuses station controls while a coasting autopilot still owns the warp rate', () => {
  const { t, time, ports } = flight()
  t.autopilot!.engage({ program: 'altitude', altitude: 800_000 }, time)
  for (let i = 0; i < 6000 && !(t.nav.warp > 1); i++) t.tick(dt, 0)
  expect(t.autopilot).toMatchObject({ engaged: true, busy: false })
  t.nav.nodes = []
  expect(t.openPort(tools)).toBe('Finish guidance and clear the burn plan first')
  expect(ports.active).toBe(false)
})

it('holds a transfer quote perfectly still at every frame fraction', () => {
  const { t, ports, ship } = flight()
  const pose = portPose()
  makePort(system, 'earth')!.sample(t.current().time + 3, pose)
  Object.assign(ship.position, pose.position)
  Object.assign(ship.velocity, pose.velocity)
  t.synchronize()
  expect(t.openPort(tools)).toBe('')
  t.tick(dt, 0)
  t.portCommand({ type: 'quote' }, 0)
  expect(ports.frozen, ports.display.message).toBe(true)
  const { time } = t.current()
  for (const alpha of [0, 0.5, 0.9]) {
    const shown = t.present(alpha)
    expect(shown.time).toBe(time)
    expect(shown.ship.position).toEqual(ship.position)
  }
})

it('flies a docking tap that ends before the next step, once', () => {
  const { t, ports, ship } = flight()
  expect(t.openPort(tools)).toBe('')
  t.tick(dt, 0)
  const coast = ship.fuel
  t.tick(dt, 0)
  expect(ship.fuel).toBe(coast)
  t.portCommand({ type: 'move', forward: 1, right: 0, up: 0 }, 0)
  t.portCommand({ type: 'move', forward: 0, right: 0, up: 0 }, 0)
  t.tick(dt, 0)
  const spent = ship.fuel
  expect(spent).toBeLessThan(coast)
  t.tick(dt, 0)
  expect(ship.fuel).toBe(spent)
  // Leaving the controls must not queue a jet for later.
  t.portCommand({ type: 'move', forward: 1, right: 0, up: 0 }, 0)
  ports.release()
  t.tick(dt, 0)
  expect(ship.fuel).toBe(spent)
})

it('reports each rebound so the panel can let go of its jets', () => {
  const { t, ports, close } = flight()
  close(2, 6000)
  expect(t.openPort(tools)).toBe('')
  expect(ports.display.rebounds).toBeFalsy()
  t.tick(dt, 0)
  expect(ports.display.rebounds).toBe(1)
})
