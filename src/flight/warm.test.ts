import { expect, it, onTestFinished } from 'vitest'
import { defaultSettings } from '../core'
import type { Session } from '../core/contracts'
import { createProgression } from '../game'
import { createOrbitStepper } from '../physics'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { arrive } from './arrival'
import { photoRig } from './photoPose'
import { createTicks } from './ticks'
import { createBackdrop, plumePreview } from './warm'

function opening(): Session {
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const { ship, time } = arrive(earth, false)
  const game = createProgression('sol', 1)
  const stepper = () => createOrbitStepper(system, { height: () => 0 })
  const ticks = createTicks(ship, time, stepper(), stepper(), createPilot(), 0)
  onTestFinished(() => {
    ticks.dispose()
    game.dispose()
  })
  return {
    flight: ticks.present(0),
    view: 'chase',
    panel: 'flight',
    settings: defaultSettings(),
    journal: game.journal,
    scanProgress: 0,
    message: '',
    debug: null,
  }
}

it('warms the real chase exhaust without an input, time or fuel change', () => {
  const coast = opening()
  const fuel = coast.flight.ship.fuel
  const throttle = coast.flight.controls.throttle
  const { time } = coast.flight
  const preview = plumePreview(coast)
  expect(preview.view).toBe('chase')
  expect(preview.flight).not.toBe(coast.flight)
  expect(preview.flight.controls).not.toBe(coast.flight.controls)
  expect(preview.flight.controls.throttle).toBe(1)
  expect(coast.flight.controls.throttle).toBe(throttle)
  expect(preview.flight.time).toBe(time)
  expect(coast.flight.time).toBe(time)
  expect(preview.flight.ship.fuel).toBe(fuel)
  expect(coast.flight.ship.fuel).toBe(fuel)
})

it('reuses only an unchanged paused orbit background in ordinary play', () => {
  const session = opening()
  const hold = createBackdrop()
  const pose = {
    frame: session.flight.primary.frame,
    position: { x: 0, y: 0, z: 0 },
    attitude: { x: 0, y: 0, z: 0, w: 1 },
    fov: 51,
  }
  const planner = {
    ...session,
    panel: 'orbit' as const,
    flight: { ...session.flight, paused: true },
  }
  expect(hold.skip(planner, true, false, pose)).toBe(false)
  expect(hold.skip(planner, true, false, pose)).toBe(true)
  expect(hold.skip(planner, true, true, pose)).toBe(false)
  expect(hold.skip(planner, true, false, pose)).toBe(true)
  for (let i = 0; i < 5; i++) expect(hold.skip(planner, false, false, pose)).toBe(false)
  expect(hold.skip(planner, true, false, pose)).toBe(false)
  expect(hold.skip({ ...planner, panel: 'flight' }, true, false, pose)).toBe(false)
  const moving = { ...planner, flight: { ...planner.flight, paused: false } }
  expect(hold.skip(moving, true, false, pose)).toBe(false)
  expect(hold.skip(moving, true, false, pose)).toBe(false)
  expect(hold.stats()).toEqual({ skipped: 2, held: false })
  const paused = { ...planner, panel: 'flight' as const }
  expect(hold.skip(paused, true, false, pose)).toBe(false)
  expect(hold.skip(paused, true, false, pose)).toBe(true)
  pose.attitude.y = Math.sin(0.2)
  pose.attitude.w = Math.cos(0.2)
  expect(hold.skip(paused, true, false, pose)).toBe(false)
  const target = paused.flight.sources.find((s) => s.body.id === 'moon')!
  const retarget = { ...paused, flight: { ...paused.flight, target } }
  expect(hold.skip(retarget, true, false, pose)).toBe(false)
  expect(hold.skip(retarget, true, false, pose)).toBe(true)
  expect(hold.skip({ ...retarget, view: 'cockpit' }, true, false, pose)).toBe(false)
  expect(hold.skip({ ...retarget, panel: 'system' }, true, false, pose)).toBe(false)
  // Recheck every interrupted and first-ready frame, including late map arrivals.
  for (let i = 0; i < 4; i++) expect(hold.skip(retarget, true, true, pose)).toBe(false)
  expect(hold.skip(retarget, true, false, pose)).toBe(true)
})

it('redraws a paused photograph once per change, including the return to flight', () => {
  const source = opening()
  const session = { ...source, flight: { ...source.flight, paused: true } }
  const hold = createBackdrop()
  const rig = photoRig(51)
  const base = {
    frame: session.flight.primary.frame,
    position: { ...session.flight.ship.position },
    attitude: { ...session.flight.ship.attitude },
    fov: 51,
  }
  const photo = () => rig.compose(base, session.flight.ship.position)
  const skipped = (pose = photo()) => hold.skip(session, true, false, pose)
  function changed() {
    expect(hold.matches(session, photo())).toBe(false)
    expect(skipped()).toBe(false)
    expect(hold.matches(session, photo())).toBe(true)
    expect(skipped()).toBe(true)
  }
  changed()
  rig.lens.exposureEV = -2
  changed()
  rig.lens.hideVehicle = true
  changed()
  base.position.x++
  changed()
  rig.lens.fov = 24
  changed()
  expect(hold.matches(session, base)).toBe(false)
  expect(skipped(base)).toBe(false)
  expect(skipped(base)).toBe(true)
})
