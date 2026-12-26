import { expect, it, vi } from 'vitest'
import type { Session } from '../core/contracts'
import { createFeedback } from './feedback'
import type { Cooldowns } from './indicators'

function fixture() {
  const param = {
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
  }
  const node = {
    connect: (target: AudioNode) => target,
    start() {},
    stop() {},
    setPeriodicWave() {},
    frequency: param,
    gain: param,
  }
  const ctx = {
    currentTime: 0,
    startRendering() {},
    createGain: () => node,
    createOscillator: () => node,
    createPeriodicWave() {},
  }
  const cooldowns: Cooldowns = new Map()
  const duck = vi.fn()
  const build = () =>
    createFeedback(ctx as unknown as BaseAudioContext, {} as AudioNode, cooldowns, duck)
  const cues = build()
  const ship = {
    fuel: 18000,
    heat: 0,
    landed: false,
    position: { x: 6500, y: 0, z: 0 },
    velocity: { x: -5, y: 0, z: 0 },
  }
  const flight = {
    ship,
    controls: { throttle: 0 },
    altitude: 1500,
    primary: { body: { kind: 'rocky', radius: 5000 } },
    orbit: { periapsis: 4000 },
  }
  const state = {
    flight,
    view: 'cockpit',
    planner: { guidance: null as object | null },
    settings: { reducedMotion: false },
  }
  const frame = (target = cues) => target.update(state as unknown as Session)
  frame()
  return { cues, flight, ship, state, frame, ctx, build, duck }
}

it('sounds each rising edge once across cooldown, threshold jitter, view and mute', () => {
  const { cues, flight, ship, state, frame, ctx } = fixture()
  ship.fuel = 500
  ship.heat = 0.75
  flight.altitude = 900
  flight.controls.throttle = 0.5
  frame()
  expect(cues.stats()).toMatchObject({ cues: 4, suppressed: 0 })
  for (let i = 0; i < 100; i++) {
    ctx.currentTime++
    state.view = i % 2 ? 'cockpit' : 'chase'
    ship.heat = i % 2 ? 0.76 : 0.74
    flight.altitude = i % 2 ? 900 : 1050
    frame()
  }
  cues.mute()
  frame()
  expect(cues.stats()).toMatchObject({ cues: 4, suppressed: 0 })
  ship.heat = 0.6
  frame()
  ship.heat = 1
  frame()
  expect(cues.stats()).toMatchObject({ cues: 5, last: 'thermal' })
})

it('rejects dry ignition, gas, ascent, safe periapsis and landed terrain alerts', () => {
  const { cues, flight, ship, frame } = fixture()
  cues.mute()
  ship.fuel = 0
  frame()
  flight.controls.throttle = 1
  flight.altitude = 900
  flight.primary.body.kind = 'gas'
  frame()
  flight.primary.body.kind = 'rocky'
  ship.velocity.x = 3
  frame()
  ship.velocity.x = -3
  flight.orbit.periapsis = 5100
  frame()
  flight.orbit.periapsis = 4900
  ship.landed = true
  frame()
  expect(cues.stats().cues).toBe(0)
})

it('pairs a single alert with lost guidance and never guesses from a throttle cut', () => {
  const { state, flight, cues, frame, ctx } = fixture()
  state.planner.guidance = {}
  frame()
  cues.cue('alert')
  frame()
  expect(cues.stats().last).toBe('invalid')
  cues.cue('alert')
  cues.cue('alert')
  state.planner.guidance = null
  frame()
  expect(cues.stats()).toMatchObject({ cues: 2, last: 'abort' })
  ctx.currentTime++
  state.planner.guidance = {}
  flight.controls.throttle = 1
  frame()
  flight.controls.throttle = 0
  frame()
  expect(cues.stats()).toMatchObject({ cues: 3, last: 'ignition' })
  state.planner.guidance = null
  cues.cue('select')
  frame()
  expect(cues.stats()).toMatchObject({ cues: 4, last: 'confirm' })
})

it('treats an engaged autopilot like guidance, from its first coast to its last burn', () => {
  const { state, cues, frame, ctx } = fixture()
  const session = Object.assign(state, { autopilot: { engaged: true } })
  frame()
  cues.cue('alert')
  frame()
  expect(cues.stats().last).toBe('invalid')
  ctx.currentTime++
  session.planner.guidance = {}
  frame()
  session.planner.guidance = null
  cues.cue('alert')
  frame()
  expect(cues.stats().last).toBe('invalid')
  ctx.currentTime++
  cues.cue('alert')
  session.autopilot.engaged = false
  frame()
  expect(cues.stats()).toMatchObject({ cues: 3, last: 'abort' })
})

it('preserves cooldowns across rebuild and discards pending alerts on hide', () => {
  const { state, cues, build, frame, ctx, duck } = fixture()
  state.planner.guidance = {}
  frame()
  cues.cue('discovery')
  cues.cue('alert')
  cues.mute()
  state.planner.guidance = null
  frame()
  cues.dispose()
  const rebuilt = build()
  frame(rebuilt)
  rebuilt.cue('discovery')
  expect(duck).toHaveBeenCalledExactlyOnceWith('discovery')
  ctx.currentTime = 2
  rebuilt.cue('discovery')
  expect(rebuilt.stats()).toMatchObject({ cues: 1, suppressed: 1 })
})
