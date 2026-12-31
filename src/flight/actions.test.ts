import { Quaternion, Vector3 } from 'three'
import { it, expect, vi } from 'vitest'
import { defaultSettings } from '../core'
import type { Controls } from '../core/contracts'
import { createProgression } from '../game'
import { flightWarning } from '../game/guide'
import { createForecast, createOrbitStepper } from '../physics'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { createActions } from './actions'
import { arrive } from './arrival'
import { flightSurface } from './journeyOrbit'
import { createLanding } from './landing'
import { nearSurfaceStart } from './landingStart'
import { zeroControls } from './telemetry'
import { createTicks } from './ticks'
const system = solarSystem()
const earth = system.bodies.find((b) => b.id === 'earth')!
const dt = 1 / 60
function rig(
  isolated = false,
  measured = true,
  entryInstrument = false,
  start?: Awaited<ReturnType<typeof nearSurfaceStart>>,
) {
  const surface = start && flightSurface(1)
  const ground = surface ?? { height: () => 0 }
  const { dynamics: sim, beginPrediction } = createForecast(system, ground)
  const pilot = createPilot()
  const { ship, time } = start ?? arrive(earth, measured)
  const game = createProgression(isolated ? 'sandbox' : 'sol', 1)
  const t = createTicks(
    ship,
    time,
    sim,
    createOrbitStepper(system, ground),
    pilot,
    game.journal.upgrades.engine,
    beginPrediction,
    undefined,
    surface,
    undefined,
    start && { createLanding, ...start },
  )
  const keys = zeroControls()
  const input = {
    read: (c: Controls) => Object.assign(c, keys),
    rebind: vi.fn(() => Object.assign(keys, zeroControls())),
    dispose: vi.fn(),
    stats: () => ({}),
  }
  const audio = {
    update: vi.fn(),
    unlock: vi.fn(),
    cue: vi.fn(),
    stats: () => ({}),
    dispose: vi.fn(),
  }
  const store = vi.fn(() => true)
  const focus = vi.fn()
  const play = createActions(t, {
    input,
    audio,
    store,
    game,
    settings: defaultSettings(),
    isolated,
    entryInstrument,
    focus,
    diagnostics: () => ({}),
  })
  function run(n = 1) {
    for (let i = 0; i < n; i++) play.step(dt)
    return play.present(1, n * dt)
  }
  return {
    play,
    dispatch: play.dispatch,
    t,
    ship,
    keys,
    store,
    audio,
    input,
    game,
    run,
    focus,
  }
}

async function lunarHover() {
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId: 'moon', site: { latitude: 15, longitude: 112 } },
    undefined,
    new AbortController().signal,
  )
  return rig(false, false, false, start)
}

it('keeps flight-only edits when a later change can save again, including key swaps', () => {
  const { play, dispatch, store } = rig()
  const previous = defaultSettings()
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(previous) })
  try {
    store.mockReturnValueOnce(false)
    dispatch({ type: 'settings', patch: { palette: 'colorblind', bindings: { scan: 'KeyC' } } })
    expect(play.read().message).toContain('this flight only')
    previous.fov = 70
    play.syncSettings(previous)
    expect(play.read().settings).toMatchObject({ palette: 'colorblind', fov: 70 })
    dispatch({ type: 'settings', patch: { subtitles: false } })
    const expected = {
      palette: 'colorblind',
      fov: 70,
      subtitles: false,
      bindings: { scan: 'KeyC', collect: 'KeyF' },
    }
    expect(play.read().settings).toMatchObject(expected)
    expect(store).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ...expected,
        bindings: expect.objectContaining(expected.bindings),
      }),
    )
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([true, false])(
  'retains only nonconflicting failed edits when another tab saves (event %s)',
  (event) => {
    const { play, dispatch, store } = rig()
    const device = defaultSettings()
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(device) })
    try {
      store.mockReturnValueOnce(false)
      dispatch({
        type: 'settings',
        patch: {
          palette: 'colorblind',
          volume: 0.2,
          fov: 70,
          bindings: { scan: 'KeyC', pitchUp: 'KeyS' },
        },
      })
      device.volume = 0.9
      device.fov = 80
      device.bindings.scan = 'KeyV'
      device.bindings.view = 'KeyF'
      const check = () => {
        const current = play.read().settings
        expect(current).toMatchObject({
          palette: 'colorblind',
          volume: 0.9,
          fov: 80,
          bindings: {
            scan: 'KeyV',
            view: 'KeyF',
            collect: 'KeyC',
            pitchUp: 'KeyS',
            pitchDown: 'KeyW',
          },
        })
        expect(new Set(Object.values(current.bindings)).size).toBe(
          Object.keys(device.bindings).length,
        )
      }
      if (event) {
        play.syncSettings(device)
        check()
      }
      dispatch({ type: 'settings', patch: { subtitles: false } })
      check()
      expect(store).toHaveBeenLastCalledWith(play.read().settings)
    } finally {
      vi.unstubAllGlobals()
    }
  },
)

it('reports zero Rate targets separately from Approach, manual control and movement', async () => {
  const { t, play, run } = await lunarHover()
  const deck = t.landing!
  run()
  deck.command({ type: 'mode', mode: 'rate' })
  expect(deck.hovering).toBe(true)
  for (const axis of ['east', 'north', 'vertical']) {
    deck.command({ type: 'rate', east: 0, north: 0, vertical: 0, [axis]: 1 })
    expect(deck.hovering).toBe(false)
  }
  deck.command({ type: 'rate', east: 0, north: 0, vertical: 0 })
  expect(deck.hovering).toBe(true)
  deck.command({ type: 'mode', mode: 'approach' })
  deck.command({ type: 'close' })
  expect(deck.hovering).toBe(false)
  expect(deck.approaching).toBe(true)
  deck.command({ type: 'cut' })
  expect(deck.hovering).toBe(false)
  expect(deck.approaching).toBe(false)
  play.dispose()
})

it('keeps a critical warning eligible through closed-deck trim, burnout and Cut', async () => {
  const { t, ship, play, run } = await lunarHover()
  const deck = t.landing!
  run()
  expect(deck.view()!.reading.gap).toBeCloseTo(25)
  deck.command({ type: 'throttle', value: 0.03 })
  deck.command({ type: 'close' })
  ship.fuel = 2
  t.refresh(0)
  const low = run(48)
  expect(low.messageIsStatus).toBe(true)
  expect(deck.instruments()).toMatchObject({ throttle: 0.03, throttleDemand: 0.03 })
  expect(flightWarning(low.flight, 'powered')).toBe('Impact risk without thrust')
  play.dispatch({ type: 'hold', hold: 'retrograde' })
  expect(run()).toMatchObject({
    message: expect.stringContaining('Heading holds off'),
    messageIsStatus: true,
  })
  const dry = run(48)
  expect(dry.messageIsStatus).toBe(true)
  expect(deck.instruments()).toMatchObject({ fuel: 0, throttle: 0, throttleDemand: 0.03 })
  expect(flightWarning(dry.flight, 'unpowered')).toBe('Impact risk · Thrust off')
  play.dispatch({ type: 'hold', hold: 'damp' })
  expect(run()).toMatchObject({
    message: expect.stringContaining('Heading holds off'),
    messageIsStatus: true,
  })
  play.dispatch({ type: 'abortBurn' })
  expect(run()).toMatchObject({
    message: 'Landing controls released · engines off',
    messageIsStatus: true,
  })
  expect(deck.instruments()).toBeNull()
  play.dispose()
})

it('hands a steady Rate hover to the pilot at hover trim, with real drift and fuel use', async () => {
  const { dispatch, play, run, ship, t, keys } = await lunarHover()
  const deck = t.landing!
  const { time } = run(120).flight
  const { fuel } = ship
  const throttle = deck.view()!.hover
  expect(throttle).toBeCloseTo(0.162, 3)
  deck.command({ type: 'pace' })
  // Left stick 0.20 with the standard 0.15 dead zone, held for 250 ms.
  keys.pitch = (0.2 - 0.15) / 0.85
  expect(run().flight.controls).toMatchObject({ pitch: keys.pitch, throttle })
  expect(ship.hold).toBe('manual')
  expect(deck.view()?.mode).toBe('manual')
  expect(deck.pace).toBe(1)
  expect(t.warp(2)).toBe(false)
  expect(play.landingHint()).toContain('Cut')
  run(14)
  keys.pitch = 0
  const spin = ship.angularVelocity.x
  expect(spin).toBeGreaterThan(0.003)
  run(345)
  expect(t.current().time - time).toBeCloseTo(6, 6)
  expect(t.endCause).toBe('')
  expect(t.nav.controls.throttle).toBe(throttle)
  expect(fuel - ship.fuel).toBeGreaterThan(40)
  expect(ship.angularVelocity.x).toBeCloseTo(spin, 6)
  const { gap, vertical, tilt, east, north } = deck.view()!.reading
  expect(gap).toBeCloseTo(25, 1)
  expect(Math.abs(vertical)).toBeLessThan(0.02)
  expect(tilt).toBeGreaterThan(1)
  expect(Math.hypot(east, north)).toBeGreaterThan(0.09)

  dispatch({ type: 'hold', hold: 'damp' })
  expect(deck.view()?.mode).toBe('level')
  expect(play.landingHint()).toContain('Throttle unchanged')
  // Level first turns back towards the vertical and brakes the drift.
  run(600)
  expect(Math.abs(ship.angularVelocity.x)).toBeLessThan(0.001)
  expect(deck.view()!.reading.tilt).toBeLessThan(0.2)
  expect(t.nav.controls.throttle).toBe(throttle)
  expect(play.landingHint()).toBe('')
  play.dispose()
})

it('stops a half-second pitch input with the deck closed and yields to fresh steering', async () => {
  const { dispatch, play, run, ship, t, keys } = await lunarHover()
  const deck = t.landing!
  run(120)
  deck.command({ type: 'close' })
  keys.pitch = 1
  run(30)
  keys.pitch = 0
  run(15)
  const { throttle } = t.nav.controls
  expect(throttle).toBeGreaterThan(0.16)
  expect(deck.trimmed).toBe(true)
  expect(ship.angularVelocity.x).toBeCloseTo(0.125, 3)
  dispatch({ type: 'hold', hold: 'damp' })
  expect(run().message).toMatch(/Level.*Throttle unchanged/)
  expect(deck.active).toBe(false)
  expect(t.nav.controls.throttle).toBe(throttle)
  expect(run(599).message).toContain('Level on')
  const { x, y, z } = ship.angularVelocity
  const { gap, tilt, east, north } = deck.view()!.reading
  expect(Math.hypot(x, y, z)).toBeLessThan(0.002)
  expect(tilt).toBeLessThan(0.2)
  expect(Math.hypot(east, north)).toBeLessThan(0.01)
  expect(gap).toBeCloseTo(25, 0)
  expect(t.nav.controls.throttle).toBe(throttle)
  keys.yaw = 0.5
  expect(run().flight.controls).toMatchObject({ yaw: 0.5, throttle })
  expect(deck.trimmed).toBe(true)
  expect(play.landingHint()).toContain('Manual')
  // A trigger press with the stick still deflected cannot take the stick away.
  dispatch({ type: 'hold', hold: 'damp' })
  expect(run().flight.controls).toMatchObject({ yaw: 0.5, throttle })
  expect(deck.trimmed).toBe(true)
  play.dispose()
})

it('preserves manual trim while the contact solver is preparing', async () => {
  const { dispatch, play, run, t } = await lunarHover()
  const deck = t.landing!
  deck.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  for (let i = 0; i < 60 && deck.view()!.reading.gap > 4; i++) run(60)
  deck.command({ type: 'throttle', value: deck.view()!.hover })
  // Stay in this task so the asynchronous gear setup cannot finish yet.
  run(3 * 60)
  expect(deck.view()?.phase).toBe('preparing')
  dispatch({ type: 'hold', hold: 'damp' })
  expect(play.landingHint()).toContain('Heading holds off')
  expect(deck.trimmed).toBe(true)
  play.dispose()
})

it('gives the deck the reason for a refused warp until it expires', async () => {
  const { dispatch, play, run } = await lunarHover()
  run()
  dispatch({ type: 'faster' })
  expect(play.landingHint()).toBe('Landing controls · Warp locked at 1×')
  play.refuse('Finish the landing or climb to orbit first')
  expect(play.landingHint()).toContain('Finish the landing')
  play.note('Reading saved')
  expect(play.landingHint()).toBe('')
  dispatch({ type: 'faster' })
  play.present(1, 5)
  expect(play.landingHint()).toBe('')
  play.dispose()
})

it('ignores paused Damp but keeps the selected trim on a fresh press before the next tick', async () => {
  const { dispatch, play, run, t } = await lunarHover()
  const deck = t.landing!
  run()
  const throttle = 0.181
  deck.command({ type: 'throttle', value: throttle })
  play.pause(true)
  dispatch({ type: 'hold', hold: 'damp' })
  expect(run().message).toContain('while paused')
  play.pause(false)
  expect(run().flight.controls.throttle).toBe(throttle)
  expect(deck.trimmed).toBe(true)
  play.pause(true)
  play.pause(false)
  dispatch({ type: 'hold', hold: 'damp' })
  expect(run().flight.controls.throttle).toBe(throttle)
  expect(deck.view()?.mode).toBe('level')
  dispatch({ type: 'abortBurn' })
  dispatch({ type: 'hold', hold: 'damp' })
  expect(run().flight.controls.throttle).toBe(0)
  expect(deck.assisted).toBe(false)
  expect(t.ship.hold).toBe('damp')
  play.dispose()
})

it.each(['rate', 'level'] as const)(
  'keeps %s trim on steering but yields to thrust or Cut',
  async (mode) => {
    const { dispatch, play, run, t, keys } = await lunarHover()
    const deck = t.landing!
    run(30)
    if (mode === 'level') {
      deck.command({ type: 'mode', mode })
      deck.command({ type: 'throttle', value: 0.187 })
      run()
    }
    const throttle = mode === 'rate' ? deck.view()!.hover : t.nav.controls.throttle
    deck.command({ type: 'close' })
    play.pause(true)
    run()
    play.pause(false)
    keys.yaw = 1
    expect(run().flight.controls).toMatchObject({ yaw: 1, throttle })
    expect(deck.view()?.mode).toBe('manual')
    expect(play.read().message).toMatch(/Manual.*Throttle.*Cut/)
    keys.throttle = 0.42
    expect(run().flight.controls.throttle).toBe(0.42)
    keys.throttle = keys.yaw = 0
    expect(run().flight.controls.throttle).toBe(0)
    expect(play.landingHint()).toBe('')

    deck.command({ type: 'mode', mode })
    if (mode === 'level') deck.command({ type: 'throttle', value: throttle })
    expect(run().flight.controls.throttle).toBeGreaterThan(0)
    keys.roll = 1
    dispatch({ type: 'abortBurn' })
    expect(run().flight.controls).toMatchObject({ roll: 1, throttle: 0 })
    expect(deck.assisted).toBe(false)
    play.dispose()
  },
)

it('treats simultaneous steering and direct thrust as a momentary burn', async () => {
  const { keys, play, run, t } = await lunarHover()
  run(30)
  keys.pitch = 0.15
  keys.throttle = 0.31
  expect(run().flight.controls).toMatchObject({ pitch: 0.15, throttle: 0.31 })
  keys.throttle = 0
  expect(run().flight.controls).toMatchObject({ pitch: 0.15, throttle: 0 })
  expect(t.landing?.assisted).toBe(false)
  play.dispose()
})

it.each(['level', 'approach', 'ascent'] as const)(
  'leaves %s under landing guidance for every heading command',
  async (mode) => {
    const { dispatch, play, run, t } = await lunarHover()
    const deck = t.landing!
    run()
    deck.command({ type: 'mode', mode })
    deck.command({ type: 'close' })
    for (const hold of ['damp', 'manual', 'target', 'prograde', 'retrograde'] as const) {
      dispatch({ type: 'hold', hold })
      expect(run()).toMatchObject({
        message: expect.stringContaining('Heading holds off'),
        messageIsStatus: true,
      })
      expect(deck.view()?.mode).toBe(mode)
    }
    play.dispose()
  },
)

it('protects Rate and manual trim from orbital heading changes even after closing the deck', async () => {
  const { dispatch, play, run, ship, t, keys } = await lunarHover()
  const deck = t.landing!
  run()
  for (const mode of ['rate', 'manual'] as const) {
    if (mode === 'manual') {
      deck.command({ type: 'mode', mode })
      deck.command({ type: 'throttle', value: deck.view()!.hover })
      deck.command({ type: 'close' })
    }
    const { fuel, hold } = ship
    for (const command of ['damp', 'manual', 'target', 'prograde', 'retrograde'] as const) {
      if (mode === 'manual' && command === 'damp') continue
      dispatch({ type: 'hold', hold: command })
      expect(run(30).message).toContain('Heading holds off')
      expect(ship.hold).toBe(hold)
      expect(deck.view()!.mode).toBe(mode)
      expect(t.nav.controls.throttle).toBeCloseTo(0.162, 2)
    }
    expect(ship.fuel).toBeLessThan(fuel)
    expect(deck.view()!.reading.gap).toBeCloseTo(25, 1)
  }
  keys.pitch = 0.25
  expect(run().flight.controls).toMatchObject({ pitch: 0.25, throttle: expect.closeTo(0.162, 2) })
  keys.throttle = 1
  expect(run().flight.controls.throttle).toBe(1)
  expect(deck.assisted).toBe(false)
  expect(play.landingHint()).toBe('')
  keys.pitch = keys.throttle = 0
  deck.command({ type: 'toggle' })
  expect(deck.active).toBe(true)
  dispatch({ type: 'hold', hold: 'damp' })
  expect(run().flight.ship.hold).toBe('damp')
  expect(t.nav.controls.throttle).toBe(0)
  play.dispose()
})

it('does not cancel a paused burn or queue a hold for resume', () => {
  const r = rig()
  arm(r)
  const { dispatch, play, t, ship, run } = r
  dispatch({ type: 'pause' })
  dispatch({ type: 'hold', hold: 'retrograde' })
  expect(run().message).toContain('while paused')
  expect(t.planning.display.guidance?.phase).toBe('aligning')
  dispatch({ type: 'pause' })
  expect(run().message).not.toContain('while paused')
  expect(ship.hold).toBe('target')
  expect(t.planning.display.guidance).not.toBeNull()
  dispatch({ type: 'hold', hold: 'retrograde' })
  expect(t.planning.display.guidance).toBeNull()
  expect(ship.hold).toBe('retrograde')
  play.dispose()
})

it('clears a warp refusal on a successful retry without silencing other messages', () => {
  const { dispatch, play, run, t } = rig()
  dispatch({ type: 'pause' })
  dispatch({ type: 'faster' })
  expect(run().message).toBe('Warp unavailable')
  dispatch({ type: 'pause' })
  dispatch({ type: 'faster' })
  expect(t.nav.warp).toBe(2)
  expect(play.read().message).not.toBe('Warp unavailable')
  expect(run().message).not.toBe('Warp unavailable')
  dispatch({ type: 'warp', factor: 27 })
  expect(play.read().message).toBe('Warp unavailable')
  dispatch({ type: 'target', id: 'missing' })
  expect(play.read().message).toBe('No such target')
  dispatch({ type: 'warp', factor: 100 })
  expect(t.nav.warp).toBe(100)
  expect(play.read().message).toBe('No such target')
})

it.each(['prograde', 'retrograde', 'target'] as const)(
  'releases %s only when the pilot actually enters time warp',
  (hold) => {
    const { dispatch, play, run, t, ship } = rig()
    dispatch({ type: 'hold', hold })
    for (const factor of [1, 27]) {
      dispatch({ type: 'warp', factor })
      expect(ship.hold).toBe(hold)
    }
    dispatch({ type: 'pause' })
    dispatch({ type: 'faster' })
    expect(ship.hold).toBe(hold)
    dispatch({ type: 'pause' })
    dispatch({ type: 'faster' })
    expect(run().message).toContain('Attitude hold released')
    expect(ship.hold).toBe('manual')
    expect(t.nav.warp).toBe(2)
    expect(play.present(1, 5).message).toBe('')
    dispatch({ type: 'hold', hold })
    dispatch({ type: 'warp', factor: 1000 })
    expect(run().message).toContain('Kepler coast')
    expect(t.nav.warp).toBe(1000)
    expect(ship.hold).toBe('manual')
    play.dispose()
  },
)

it('previews the paused tick for the atlas and leaves a stray jump command alone', () => {
  const { play, dispatch, run, keys, ship, game } = rig()
  keys.throttle = 1
  run()
  const fuel = ship.fuel
  const time = play.read().flight.time
  for (const paused of [false, true]) {
    if (paused) dispatch({ type: 'pause' })
    dispatch({ type: 'panel', panel: 'galaxy' })
    expect(run(120).panel).toBe('galaxy')
    expect(run().flight.paused).toBe(true)
    expect(play.preview().paused).toBe(paused)
    expect(play.preview().controls.throttle).toBe(0)
    expect(play.preview().time).toBe(time)
    dispatch({ type: 'jump', star: system.star })
    expect(ship.fuel).toBe(fuel)
    expect(game.journal.cooldown).toBe(0)
    dispatch({ type: 'panel', panel: 'flight' })
    expect(play.preview().paused).toBe(paused)
  }
  play.dispose()
})

it('prepares a jump at 1× without advancing the paused atlas or charging the ship', () => {
  const { play, dispatch, run, t, ship } = rig()
  dispatch({ type: 'warp', factor: 1000 })
  run()
  expect(t.nav.rails).toBe(true)
  dispatch({ type: 'pause' })
  play.prepareJump()
  expect(play.preview()).toMatchObject({ paused: true, warp: 1000, rails: true })
  dispatch({ type: 'panel', panel: 'galaxy' })
  const { time } = play.preview()
  const { fuel } = ship
  play.prepareJump()
  expect(play.preview()).toMatchObject({ paused: false, warp: 1, rails: false, time })
  expect(run(120).flight).toMatchObject({ paused: true, time })
  expect(ship.fuel).toBe(fuel)
  dispatch({ type: 'panel', panel: 'flight' })
  expect(play.preview()).toMatchObject({ paused: false, warp: 1, rails: false, time })
  expect(run().flight.time).toBeGreaterThan(time)
  play.dispose()
})

it('keeps catalogue navigation out of isolated device measurements', () => {
  const { play, dispatch, run } = rig(true)
  dispatch({ type: 'panel', panel: 'galaxy' })
  expect(run().panel).toBe('flight')
  expect(play.read().message).toContain('unavailable')
  play.dispose()
})

it('explains a hidden Moon on the opening orbit and clears only the framing feedback', () => {
  const { play, dispatch, t, ship, run } = rig(false, false)
  dispatch({ type: 'pause' })
  dispatch({ type: 'target', id: 'moon' })
  const before = structuredClone(ship)
  const time = t.current().time
  dispatch({ type: 'frameTarget' })
  expect(run()).toMatchObject({
    view: 'chase',
    message: 'Moon is behind Earth',
    flight: { paused: true, time, ship: before, target: { body: { id: 'moon' } } },
  })
  expect(play.framing.id).toBe('moon')
  dispatch({ type: 'recenter' })
  expect(play.framing.id).toBeNull()
  expect(run().message).toBe('')
  expect(t.nav.target).toBe('moon')
  dispatch({ type: 'frameTarget' })
  dispatch({ type: 'cycleView' })
  expect(run().message).toBe('')
  dispatch({ type: 'frameTarget' })
  play.note('Hull damage', 'alert')
  dispatch({ type: 'recenter' })
  expect(run().message).toBe('Hull damage')
  dispatch({ type: 'target', id: 'sun' })
  dispatch({ type: 'frameTarget' })
  expect(run().message).toBe('Camera facing Sun')
  expect(ship).toEqual(before)

  // Half an orbit later the same target has a clear line of sight.
  dispatch({ type: 'pause' })
  dispatch({ type: 'warp', factor: 1000 })
  run(168)
  dispatch({ type: 'pause' })
  dispatch({ type: 'target', id: 'moon' })
  dispatch({ type: 'frameTarget' })
  expect(run().message).toBe('Camera facing Moon')
  play.dispose()
})

it('names the framed body and its occluder from the current journal without changing targets', () => {
  const { play, dispatch, run, t } = rig(false, false)
  dispatch({ type: 'scan' })
  run(240)
  dispatch({ type: 'rename', id: 'earth', name: 'Blue Lantern' })
  dispatch({ type: 'frameTarget' })
  expect(run().message).toBe('Camera facing Blue Lantern')
  dispatch({ type: 'rename', id: 'earth', name: 'Moon' })
  dispatch({ type: 'frameTarget' })
  expect(run().message).toBe('Camera facing Earth (alias Moon)')
  expect(play.framing.id).toBe('earth')
  dispatch({ type: 'target', id: 'moon' })
  dispatch({ type: 'frameTarget' })
  expect(run().message).toBe('Moon is behind Earth (alias Moon)')
  expect(play.framing.id).toBe('moon')
  expect(t.nav.target).toBe('moon')
  play.dispose()
})

it('checks visibility once at the presented bearing even during a long coast step', () => {
  const { play, dispatch } = rig(false, false)
  dispatch({ type: 'target', id: 'moon' })
  dispatch({ type: 'warp', factor: 100000 })
  play.step(dt)
  dispatch({ type: 'frameTarget' })
  expect(play.present(0, dt).message).toBe('Moon is behind Earth')
  expect(play.present(1, dt).message).toBe('Moon is behind Earth')
  dispatch({ type: 'frameTarget' })
  expect(play.present(1, dt).message).toBe('Camera facing Moon')
  play.dispose()
})

it('frames only on demand without altering propulsion, steering, or the clock', () => {
  const { play, dispatch, t, ship } = rig()
  dispatch({ type: 'view', view: 'cockpit' })
  dispatch({ type: 'target', id: null })
  dispatch({ type: 'frameTarget' })
  expect(play.read().message).toBe('Select a body to frame')
  expect(play.read().view).toBe('cockpit')
  expect(play.framing.id).toBeNull()
  dispatch({ type: 'target', id: 'moon' })
  dispatch({ type: 'hold', hold: 'prograde' })
  dispatch({ type: 'look', yaw: 0.2, pitch: 0.1 })
  dispatch({ type: 'control', axis: 'throttle', value: 0.6 })
  const before = structuredClone(ship)
  const time = t.current().time
  expect(play.framing.id).toBeNull()
  dispatch({ type: 'frameTarget' })
  expect(play.read().view).toBe('chase')
  expect(play.framing.id).toBe('moon')
  expect(play.look).toEqual({ yaw: 0, pitch: 0 })
  expect(ship).toEqual(before)
  expect(t.current().time).toBe(time)
  expect(t.nav.target).toBe('moon')
  const request = play.framing.revision
  dispatch({ type: 'target', id: 'earth' })
  expect(play.framing).toEqual({ id: 'moon', revision: request })
  dispatch({ type: 'frameTarget' })
  expect(play.framing.revision).toBeGreaterThan(request)
  expect(play.framing.id).toBe('earth')
  expect(play.read().message).toBe('Camera facing Earth')
  dispatch({ type: 'recenter' })
  expect(play.framing.id).toBeNull()
  expect(play.read().message).toBe('')
  expect(t.nav.target).toBe('earth')
  expect(ship).toEqual(before)
  expect(t.current().time).toBe(time)
  play.step(dt)
  expect(ship.fuel).toBeLessThan(before.fuel)
  expect(ship.hold).toBe('prograde')
  dispatch({ type: 'frameTarget' })
  dispatch({ type: 'view', view: 'chase' })
  expect(play.framing.id).toBeNull()
  dispatch({ type: 'frameTarget' })
  dispatch({ type: 'cycleView' })
  expect(play.framing.id).toBeNull()
})

it('flies an actual 33-body insertion through a survey and collects its data once', () => {
  const { play, dispatch, run, game, audio, t } = rig()
  expect(play.read().flight.sources).toHaveLength(33)
  dispatch({ type: 'scan' })
  expect(run(120).scanProgress).toBeCloseTo(0.5)
  expect(run(120).journal.discoveries[0]?.bodyId).toBe('earth')
  expect(game.journal.data).toBeGreaterThan(0)
  expect(play.read().message).toMatch(/Earth · \d+ K · \+\d+ data/)
  expect(audio.cue).toHaveBeenCalledWith('discovery')
  dispatch({ type: 'collect' })
  dispatch({ type: 'collect' })
  expect(game.journal.resources).toBe(2)
  expect(t.current().altitude).toBeCloseTo(400000, 2)
  expect(t.current().time).toBe(4)
})

it('applies normalized combined thrust and releases both input sources before modal resume', () => {
  const { dispatch, keys, play, run, focus, t, input } = rig()
  keys.throttle = 0.36
  keys.pitch = -0.25
  dispatch({ type: 'control', axis: 'throttle', value: 0.8 })
  dispatch({ type: 'control', axis: 'pitch', value: 0.25 })
  expect(run().flight.controls).toEqual({ ...zeroControls(), throttle: 1 })
  expect(t.ship.fuel).toBeLessThan(18000)
  const fuel = t.ship.fuel
  dispatch({ type: 'panel', panel: 'settings' })
  expect(run(60).flight.paused).toBe(true)
  dispatch({ type: 'control', axis: 'throttle', value: 1 })
  dispatch({ type: 'panel', panel: 'flight' })
  expect(run().flight.controls).toEqual(zeroControls())
  expect(t.ship.fuel).toBe(fuel)
  expect(input.rebind).toHaveBeenCalled()
  expect(focus).toHaveBeenCalled()
  play.dispose()
  expect(input.dispose).toHaveBeenCalledOnce()
})

it('uses true coasting and recovers numeric motion on thrust', () => {
  const { dispatch, t, play, run, ship } = rig()
  dispatch({ type: 'warp', factor: 100000 })
  expect(run().flight.rails).toBe(true)
  const hi = t.current().time
  expect(hi).toBeCloseTo(100000 / 60)
  const mid = play.present(0.5, 0)
  expect(mid.flight.altitude).toBeCloseTo(400000, 3)
  expect(mid.flight.time).toBeCloseTo(hi / 2)
  expect(t.current().time).toBe(hi)
  dispatch({ type: 'control', axis: 'throttle', value: 1 })
  expect(run().flight.rails).toBe(false)
  expect(ship.fuel).toBeLessThan(18000)
  expect(t.current().warp).toBe(1)
  expect(t.current().time - hi).toBeCloseTo(dt, 11)
})

it('integrates the last millisecond of real W6 fuel through W4', () => {
  const { dispatch, ship, t, run } = rig()
  const reference = rig()
  const velocity = ship.velocity
  const rate = 240_000 / (450 * 9.80665)
  ship.fuel = rate * 0.001
  t.refresh(0)
  const ideal = ship.deltaV
  dispatch({ type: 'control', axis: 'throttle', value: 1 })
  run()
  reference.run()
  expect(ship.fuel).toBe(0)
  expect(ship.deltaV).toBe(0)
  const v = reference.ship.velocity
  expect(Math.hypot(velocity.x - v.x, velocity.y - v.y, velocity.z - v.z)).toBeCloseTo(ideal, 8)
})

it('keeps all diagnostics and sterile changes in memory, including reset and manual controls', () => {
  const { dispatch, play, run, store } = rig(true)
  const fingerprint = 'a'.repeat(64)
  for (const action of [
    { type: 'load' },
    { type: 'resumeVoyage', mode: 'sol' },
    { type: 'backupVoyage', mode: 'sol' },
    { type: 'prepareRecovery', mode: 'sol' },
    { type: 'recoverVoyage', mode: 'sol', fingerprint },
    { type: 'listPreserved', mode: 'sol', after: null },
    { type: 'exportPreserved', mode: 'sol', fingerprint },
    { type: 'new', mode: 'sol', seed: 7 },
    { type: 'jump', star: system.star },
  ] as const) {
    play.note('', 'alert')
    dispatch(action)
    expect(play.read().message, action.type).toContain('disabled')
  }
  expect(play.read().journal.mode).toBe('sandbox')
  expect(play.read().journal.seed).toBe(1)
  dispatch({ type: 'settings', patch: { volume: 0.25, bindings: { pitchUp: 'KeyS' } } })
  expect(play.read().settings.bindings.pitchDown).toBe('KeyW')
  dispatch({ type: 'settings', patch: { bindings: {}, scale: NaN } })
  expect(play.read().settings.scale).toBe(1)
  expect(play.read().settings.volume).toBe(0.25)
  dispatch({ type: 'debug' })
  expect(run().debug?.ticks?.ticks).toBe(1)
  expect(store).not.toHaveBeenCalled()
})

it('uses the steering tray readings only in the cockpit, including a paused flight', () => {
  const { dispatch, play } = rig()
  const inset = (open = true) => play.present(1, 0, open).trayInstruments
  expect(inset()).toBe(false)
  dispatch({ type: 'cycleView' })
  expect(inset()).toBe(true)
  dispatch({ type: 'pause' })
  expect(inset()).toBe(true)
  expect(inset(false)).toBe(false)
  dispatch({ type: 'panel', panel: 'settings' })
  expect(inset()).toBe(false)
  dispatch({ type: 'panel', panel: 'flight' })
  expect(inset()).toBe(true)
  dispatch({ type: 'pause' })
  expect(inset()).toBe(true)
  dispatch({ type: 'cycleView' })
  expect(inset()).toBe(false)
})

it('routes camera changes without changing attitude and remembers a manual pause across settings', () => {
  const { dispatch, play, ship, run, store } = rig()
  const q = { ...ship.attitude }
  dispatch({ type: 'look', yaw: 3, pitch: -15 })
  expect(play.look.pitch).toBeCloseTo((-89 * Math.PI) / 180)
  dispatch({ type: 'cycleView' })
  expect(play.look).toEqual({ yaw: 0, pitch: 0 })
  expect(ship.attitude).toEqual(q)
  dispatch({ type: 'pause' })
  dispatch({ type: 'panel', panel: 'settings' })
  dispatch({ type: 'settings', patch: { preset: 'low' } })
  dispatch({ type: 'panel', panel: 'flight' })
  expect(store).toHaveBeenCalledOnce()
  expect(run(10).flight.time).toBe(0)
  dispatch({ type: 'pause' })
  dispatch({ type: 'scan' })
  expect(run(40).scanProgress).toBeGreaterThan(0)
  dispatch({ type: 'target', id: 'moon' })
  dispatch({ type: 'hold', hold: 'target' })
  expect(run().scanProgress).toBe(0)
  expect(ship.hold).toBe('target')
  dispatch({ type: 'target', id: null })
  expect(ship.hold).toBe('manual')
})

function burn(time = 45, prograde = 8) {
  return { time, prograde, normal: 0, radial: 0 }
}

type Rig = ReturnType<typeof rig>
function settle({ play, t }: Rig) {
  for (let i = 0; i < 5000 && t.planning.display.state === 'computing'; i++) play.present(1, dt)
  return play.present(1, dt)
}
function arm(r: Rig, nodes = [burn()]) {
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'burn', nodes })
  expect(settle(r).planner?.state).toBe('ready')
  r.dispatch({ type: 'execute' })
  expect(r.play.read().panel).toBe('flight')
  expect(r.t.nav.paused).toBe(false)
  expect(r.ship.hold).toBe('target')
  expect(r.t.planning.display.guidance?.phase).toBe('aligning')
}

it.each([
  [130, 0.375, 17, false],
  [130, 0.375, 22, false],
  [130, -0.375, 22, true],
  [130, 0.375, 30, true],
  [0, 0, 16, true],
] as const)(
  'checks a %i° turn at %f rad/s with %i s to ignition before arming',
  (angle, spin, left, flies) => {
    const r = rig()
    const { ship, t, play, dispatch, run } = r
    const node = burn(left + 0.5, 10)
    dispatch({ type: 'panel', panel: 'orbit' })
    dispatch({ type: 'burn', nodes: [node] })
    settle(r)
    const path = t.nav.trajectory!
    const before = path.points.find((p) => p.time === node.time)!
    const attitude = new Quaternion()
      .setFromUnitVectors(new Vector3(0, 0, -1), new Vector3().copy(before.velocity).normalize())
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (angle * Math.PI) / 180))
    Object.assign(ship, { attitude })
    ship.angularVelocity.x = spin
    const original = {
      ...ship,
      attitude: attitude.clone(),
      angularVelocity: { ...ship.angularVelocity },
    }
    dispatch({ type: 'execute' })
    if (!flies) {
      expect(play.read().message).toContain('Not enough time to turn')
      expect(play.read().panel).toBe('orbit')
      expect(t.nav.paused).toBe(true)
      expect(t.nav.trajectory).toBe(path)
      expect(t.nav.nodes).toEqual([node])
      expect(t.planning.display.guidance).toBeNull()
      expect(ship).toEqual(original)
      // The flight computer still hands this same burn to live guidance.
      expect(t.planning.fly(0, node, before, 0, 1)).toBe('')
      expect(t.planning.display.guidance?.phase).toBe('aligning')
    } else {
      expect(t.planning.display.guidance?.ignition).toBeCloseTo(left, 2)
      run((left + 2) * 60)
      expect(t.planning.outcome).toBe('complete')
    }
    play.dispose()
  },
)

// The coast to a later burn leaves the ship tumbling, then 40 s to stop and
// turn. Where the tumble ends decides 4.5 rad/s. No later burn helps 7.5.
it.each([
  [4.5, 200, true],
  [5.5, 200, false],
  [7.5, 200, false],
  [7.5, 3600, false],
])('checks a %f rad/s tumble through the coast to a burn at %i s', (spin, at, flies) => {
  const r = rig()
  const { ship, t, play, dispatch, run } = r
  dispatch({ type: 'panel', panel: 'orbit' })
  dispatch({ type: 'burn', nodes: [burn(at, 10)] })
  settle(r)
  ship.angularVelocity.x = spin
  dispatch({ type: 'execute' })
  if (flies) {
    expect(t.planning.display.coasting).toBe(true)
    run(65 * 60)
    expect(t.planning.outcome).toBe('complete')
  } else {
    expect(play.read().message).toContain('Stop rotation')
    expect(t.planning.display.turnTooLate).toBe(false)
    dispatch({ type: 'panel', panel: 'flight' })
    dispatch({ type: 'hold', hold: 'damp' })
    run(30 * 60)
    dispatch({ type: 'panel', panel: 'orbit' })
    settle(r)
    dispatch({ type: 'execute' })
    expect(t.planning.display.guidance).not.toBeNull()
  }
  play.dispose()
})

it('replaces projected impulses on edit and retarget and never executes stale, late or impossible plans', () => {
  const r = rig()
  const { ship, t, dispatch, play } = r
  dispatch({ type: 'panel', panel: 'orbit' })
  const first = burn()
  dispatch({ type: 'burn', nodes: [first] })
  first.prograde = 1e6
  expect(t.nav.nodes).toEqual([burn()])
  dispatch({ type: 'execute' })
  expect(play.read().message).toContain('current projection')
  for (const nodes of [
    [burn(0)],
    [burn(3), burn(2)],
    [burn(4, Infinity)],
    [burn(2, 0)],
    [burn(NaN)],
    [burn(10, 8000)],
    Array.from({ length: 1025 }, (_, i) => burn(i + 1, 1)),
  ]) {
    dispatch({ type: 'burn', nodes })
    expect(t.nav.nodes).toEqual([burn()])
  }
  dispatch({ type: 'target', id: 'moon' })
  expect(t.planning.stats.cancellations).toBe(2)
  expect(t.current().trajectory).toBeNull()
  const retargeted = settle(r)
  expect(retargeted.planner?.state).toBe('ready')
  expect(retargeted.flight.trajectory?.closest?.distance).toBeGreaterThan(0)
  dispatch({ type: 'burn', nodes: [burn(0.1, 50)] })
  expect(t.current().trajectory).toBeNull()
  settle(r)
  dispatch({ type: 'execute' })
  expect(play.read().message).toContain('Ignition time passed')
  dispatch({ type: 'burn', nodes: [] })
  dispatch({ type: 'panel', panel: 'flight' })
  expect(t.planning.stats.cancellations).toBe(3)
  dispatch({ type: 'execute' })
  expect(t.planning.display.guidance).toBeNull()
  expect(ship.fuel).toBe(18000)
  expect(t.current().nodes).toEqual([])
})

it('sends Execute in free flight to the planner without arming anything', () => {
  const r = rig()
  const { dispatch, t, play } = r
  dispatch({ type: 'execute' })
  expect(play.read().message).toBe('Plan a burn in Orbit first')
  dispatch({ type: 'panel', panel: 'orbit' })
  dispatch({ type: 'burn', nodes: [burn()] })
  expect(settle(r).planner?.state).toBe('ready')
  dispatch({ type: 'panel', panel: 'flight' })
  dispatch({ type: 'execute' })
  expect(play.read().message).toBe('Open Orbit to review and execute your burn')
  expect(t.planning.display.guidance).toBeNull()
  dispatch({ type: 'panel', panel: 'orbit' })
  settle(r)
  dispatch({ type: 'execute' })
  const armed = t.planning.display.guidance
  expect(armed).not.toBeNull()
  dispatch({ type: 'execute' })
  expect(play.read().message).toBe('Burn already armed')
  expect(t.planning.display.guidance).toEqual(armed)
  play.dispose()
})

it('brakes the real 100,000× coast before ignition and never fires an unarmed node', () => {
  const r = rig()
  const { dispatch, t, run, ship } = r
  dispatch({ type: 'panel', panel: 'orbit' })
  dispatch({ type: 'burn', nodes: [burn(1900, 250)] })
  settle(r)
  const cutoff = t.planning.coastLeft(0)
  expect(cutoff).toBeGreaterThan(1800)
  expect(cutoff).toBeLessThan(1860)
  dispatch({ type: 'panel', panel: 'flight' })
  dispatch({ type: 'warp', factor: 100000 })
  run(2)
  expect(t.current().time).toBeCloseTo(cutoff, 8)
  expect(t.current().warp).toBe(1)
  dispatch({ type: 'warp', factor: 1000 })
  expect(t.current().warp).toBe(1)
  run(Math.floor((1900 - cutoff) * 60) - 1)
  run(3)
  expect(ship.fuel).toBe(18000)
  expect(t.current().nodes).toHaveLength(0)
  expect(r.play.read().message).toContain('Burn time passed')
})

function distant(r: Rig, prograde = 10) {
  const start = r.t.current().time
  const nodes = [burn(start + 2700, prograde), burn(start + 3000)]
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'burn', nodes })
  expect(settle(r).planner).toMatchObject({ state: 'ready', coastRate: 1000, guidance: null })
  expect(r.t.nav.warp).toBe(1)
  r.dispatch({ type: 'execute' })
  expect(r.t.planning.display).toMatchObject({ coasting: true, guidance: { phase: 'waiting' } })
  expect(r.t.nav.warp).toBe(1000)
  return nodes
}

it('coasts a distant Execute to alignment, then flies only the first burn at 1×', () => {
  const r = rig(false, false)
  const { t, run, ship, play, dispatch } = r
  const nodes = distant(r, 250)
  const ignition = t.planning.display.guidance!.ignition
  run(12)
  expect(t.current().rails).toBe(true)
  dispatch({ type: 'slower' })
  run(12)
  expect(t.nav.warp).toBe(100)
  dispatch({ type: 'warp', factor: 100000 })
  run(2)
  expect(t.current().time).toBeCloseTo(ignition - 40, 7)
  expect(t.current()).toMatchObject({
    warp: 1,
    rails: false,
    ship: { fuel: 18000, hold: 'target' },
  })
  expect(t.planning.display).toMatchObject({ coasting: false, guidance: { phase: 'aligning' } })
  dispatch({ type: 'faster' })
  expect(play.read().message).toContain('Aligning')
  run(35 * 60)
  dispatch({ type: 'faster' })
  expect(play.read().message).toContain('Waiting for ignition')
  expect(t.nav.controls.throttle).toBe(0)
  expect(ship.fuel).toBeGreaterThan(17990)
  for (let i = 0; i < 400 && t.nav.controls.throttle === 0; i++) play.step(dt)
  expect(t.nav.controls.throttle).toBeGreaterThan(0)
  expect(t.current().time).toBeCloseTo(t.planning.display.guidance!.ignition + dt, 7)
  dispatch({ type: 'faster' })
  expect(play.read().message).toContain('Firing')
  for (let i = 0; i < 1800 && t.planning.display.guidance; i++) play.step(dt)
  expect(play.read().message).toContain('Burn complete')
  expect(t.nav.warp).toBe(1)
  expect(t.nav.nodes).toEqual(nodes.slice(1))
  play.dispose()
})

it.each(['steer', 'abort', 'target'])('hands the coast back at 1× on %s', (command) => {
  const r = rig()
  const { dispatch, keys, play, run, ship, t } = r
  const nodes = distant(r)
  run(30)
  dispatch({ type: 'pause' })
  const time = t.current().time
  run(60)
  expect(t.current().time).toBe(time)
  if (command === 'abort') dispatch({ type: 'abortBurn' })
  dispatch({ type: 'pause' })
  if (command === 'steer') keys.pitch = 1
  if (command === 'target') dispatch({ type: 'target', id: 'moon' })
  play.step(dt)
  expect(t.current().time).toBeCloseTo(time + dt, 8)
  expect(t.nav).toMatchObject({ warp: 1, rails: false, nodes, controls: { throttle: 0 } })
  expect(t.planning.display).toMatchObject({ coasting: false, guidance: null })
  expect(ship.hold).toBe('manual')
  if (command === 'steer') expect(t.nav.controls.pitch).toBe(1)
  else expect(ship.fuel).toBe(18000)
  play.dispose()
})

it('disarms the coast on reaching the real air boundary and never reapplies warp', () => {
  const r = rig()
  const { ship, t, run, play } = r
  // A ballistic ellipse dipping into air can still have a complete chart.
  const high = earth.radius + 400000
  const low = earth.radius + 60000
  const ratio = Math.sqrt((2 * low) / (high + low))
  ship.velocity.x *= ratio
  ship.velocity.y *= ratio
  ship.velocity.z *= ratio
  const nodes = distant(r)
  for (let i = 0; i < 180 && t.nav.warp > 1; i++) play.step(dt)
  expect(t.stats().reason).toBe('atmosphere')
  expect(t.current()).toMatchObject({ warp: 1, nodes, ship: { fuel: 18000 } })
  expect(t.planning.display.guidance).toBeNull()
  expect(run(5).message).toContain('atmosphere')
  expect(t.nav.warp).toBe(1)
  expect(t.nav.controls.throttle).toBe(0)
  play.dispose()
})

it('delivers a finite burn with an ignition split and never executes a second node on its own', () => {
  const r = rig()
  const { dispatch, t, ship, run, play } = r
  arm(r, [burn(45.003, 10), burn(90, 20)])
  dispatch({ type: 'execute' })
  dispatch({ type: 'warp', factor: 1000 })
  expect(t.current().warp).toBe(1)
  run(120)
  dispatch({ type: 'pause' })
  const fuel = ship.fuel
  const time = t.current().time
  run(50)
  expect(t.current().time).toBe(time)
  expect(ship.fuel).toBe(fuel)
  dispatch({ type: 'pause' })
  let split = false,
    thrust = 0
  for (let i = 0; i < 3000 && t.planning.display.guidance; i++) {
    play.step(dt)
    if (t.stats().accepted < dt) split = true
    if (t.nav.controls.throttle > 0) thrust++
  }
  expect(split).toBe(true)
  expect(thrust).toBeGreaterThan(50)
  expect(play.read().message).toContain('Burn complete')
  expect(t.current().time).toBeCloseTo(45.51, 1)
  expect(ship.hold).toBe('manual')
  expect(t.current().nodes).toEqual([burn(90, 20)])
  expect(ship.fuel).toBeLessThan(17946)
  const remaining = ship.fuel
  run(3000)
  expect(ship.fuel).toBe(remaining)
  expect(t.nav.nodes).toHaveLength(0)
})

it('aborts a partially delivered burn, preserves manual input and requires a fresh plan', () => {
  const r = rig()
  const { dispatch, t, ship, play, keys } = r
  arm(r, [burn(45, 30)])
  for (let i = 0; i < 2900 && t.nav.controls.throttle === 0; i++) play.step(dt)
  expect(t.nav.controls.throttle).toBe(1)
  const fuel = ship.fuel
  keys.throttle = 0.25
  play.step(dt)
  expect(ship.fuel).toBeLessThan(fuel)
  expect(t.nav.controls.throttle).toBe(0.25)
  expect(play.read().message).toContain('aborted by pilot')
  expect(t.nav.nodes).toHaveLength(0)
  keys.throttle = 0
  arm(r, [burn(95)])
  dispatch({ type: 'abortBurn' })
  dispatch({ type: 'abortBurn' })
  expect(t.nav.nodes).toEqual([burn(95)])
  expect(t.planning.display.guidance).toBeNull()
  expect(ship.hold).toBe('manual')
  dispatch({ type: 'hold', hold: 'prograde' })
  dispatch({ type: 'warp', factor: 100000 })
  expect(play.read().message).toContain('Attitude hold released')
  expect(t.current().warp).toBe(100000)
})

it('cancels targeting at a frame switch, refuses a collapsed approach and reports scanner range loss', () => {
  const r = rig()
  const { dispatch, t, ship, play } = r
  arm(r)
  t.planning.advance(1, true, false)
  expect(t.planning.display.guidance).toBeNull()
  expect(t.planning.message()).toContain('frame change')
  dispatch({ type: 'scan' })
  play.present(1, 1)
  ship.position.x += 3e7
  expect(play.present(1, 1).message).toContain('out of range')
  dispatch({ type: 'panel', panel: 'orbit' })
  dispatch({ type: 'burn', nodes: [burn(1e9, 2)] })
  const state = settle(r)
  expect(state.planner?.state).toBe('truncated')
  dispatch({ type: 'execute' })
  expect(play.read().panel).toBe('orbit')
  expect(t.planning.display.guidance).toBeNull()
})

it('captures the Moon from the actual campaign insertion with three explicit commands', () => {
  const r = rig(false, false)
  const { play, dispatch, ship, t } = r
  const start = t.current().time
  let ticks = 0
  let rails = 0
  let changed = 0
  function one() {
    const frame = ship.frameId
    play.step(dt)
    play.present(1, dt)
    if (frame !== ship.frameId) changed++
    if (t.nav.rails) rails++
    if (++ticks > 40000 || t.contact) throw new Error('Transfer failed')
  }
  function coast(done: () => boolean) {
    while (!done()) {
      if (t.nav.warp !== 100000) dispatch({ type: 'warp', factor: 100000 })
      one()
    }
  }
  function chart() {
    dispatch({ type: 'panel', panel: 'orbit' })
    const s = settle(r)
    expect(s.planner?.state).toBe('ready')
    return s.flight.trajectory!.closest!
  }
  function execute(node: ReturnType<typeof burn>) {
    const horizon = t.nav.trajectory!.points.at(-1)!.time
    expect(node.time).toBeLessThanOrEqual(horizon)
    dispatch({ type: 'burn', nodes: [node] })
    expect(settle(r).planner?.state).toBe('ready')
    dispatch({ type: 'panel', panel: 'flight' })
    coast(() => t.planning.coastLeft(t.current().time) < 1e-6)
    expect(t.nav.warp).toBe(1)
    chart()
    dispatch({ type: 'execute' })
    expect(t.planning.display.guidance).toBeTruthy()
    while (t.planning.display.guidance) one()
    expect(play.read().message).toContain('Burn complete')
    expect(t.nav.nodes).toHaveLength(0)
  }
  dispatch({ type: 'target', id: 'moon' })
  dispatch({ type: 'warp', factor: 1000 })
  for (let i = 0; i < 6; i++) one()
  chart()
  execute(burn(start + 5610, 3128))
  expect(chart().distance).toBeGreaterThan(100e6)
  execute({ ...burn(start + 59600, -223), normal: 721, radial: 85 })
  coast(() => ship.frameId === 'moon')
  const nearest = chart()
  expect(nearest.distance).toBeLessThan(8e6)
  execute(burn(Math.round(nearest.time / 60) * 60, -600))
  const orbit = t.current().orbit
  expect(orbit.energy).toBeLessThan(0)
  const after = t.current().time + orbit.period!
  coast(() => t.current().time >= after)
  expect(ship.frameId).toBe('moon')
  expect(changed).toBe(1)
  expect(rails).toBeGreaterThan(100)
  expect(t.current().orbit.periapsis).toBeGreaterThan(6e6)
  expect(t.current().orbit.apoapsis).toBeLessThan(10e6)
  expect(ship.fuel).toBeCloseTo(2675.48, 1)
  play.dispose()
}, 60_000)

it('keeps model context and pilot feedback without duplicating the entry instrument', () => {
  const { t, ship, run, dispatch, play } = rig(false, true, true)
  Object.assign(ship.position, { x: earth.radius + 50_000, y: 0, z: 0 })
  Object.assign(ship.velocity, { x: -100, y: 7700, z: 0 })
  t.synchronize()
  dispatch({ type: 'warp', factor: 1000 })
  expect(run().message).toContain('Atmosphere')
  expect(play.present(1, 15).message).toBe('Drag · no lift')
  play.note('Pilot action')
  expect(play.present(1, 1).message).toBe('Pilot action')
  expect(play.present(1, 4).message).toBe('Drag · no lift')
  dispatch({ type: 'pause' })
  expect(play.present(1, 4).message).toBe('Drag · no lift')
  play.dispose()
})

it('shows drag, warp refusal and the surface stop even after the notification expires', () => {
  const { t, ship, run, dispatch, play } = rig()
  Object.assign(ship.position, { x: earth.radius + 50_000, y: 0, z: 0 })
  Object.assign(ship.velocity, { x: -100, y: 7700, z: 0 })
  t.synchronize()
  dispatch({ type: 'warp', factor: 1000 })
  expect(run().message).toContain('Atmosphere')
  expect(t.nav.warp).toBe(1)
  const readout = play.present(1, 15)
  expect(readout.message).toContain('Drag · no lift')
  expect(readout.message).toContain('Shield 24.0 kg')
  expect(readout.message).toContain('Hull 100%')
  Object.assign(ship.position, { x: earth.radius + 0.03, y: 0, z: 0 })
  Object.assign(ship.velocity, { x: -20, y: 10, z: 0 })
  t.synchronize()
  expect(run().message).toContain('Surface contact')
  dispatch({ type: 'pause' })
  const end = play.present(1, 20)
  expect(end.message).toContain('free flight ended')
  expect(end.flight.paused).toBe(true)
  play.dispose()
})

it('says who a press on thrust would take the ship from, and whether that changed', async () => {
  const { t, play, run, keys } = await lunarHover()
  const deck = t.landing!
  const seen = () => ({ ...play.helm() })
  run()
  deck.command({ type: 'mode', mode: 'rate' })
  const rate = seen()
  expect(rate.who).toBe('rate')
  deck.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 })
  expect(seen()).toEqual(rate)
  // Steering out of Rate keeps the hover throttle. The pilot chose no computer.
  run()
  keys.pitch = 1
  run()
  expect(deck.trimmed).toBe(true)
  expect(seen()).toEqual({ who: 'trim', watch: rate.watch })
  keys.pitch = 0
  run()
  deck.command({ type: 'mode', mode: 'level' })
  expect(seen()).toEqual({ who: 'level', watch: rate.watch + 1 })
  deck.command({ type: 'cut' })
  expect(seen()).toEqual({ who: '', watch: rate.watch + 2 })
  deck.command({ type: 'throttle', value: 0.15 })
  expect(seen().who).toBe('trim')
  // Thrust from one hand is a takeover too. Another hand may join it.
  keys.throttle = 1
  run()
  expect(seen()).toEqual({ who: '', watch: rate.watch + 2 })
  // So is a computer that lets go by itself. Only a new order counts.
  deck.command({ type: 'mode', mode: 'ascent' })
  const climb = seen()
  expect(climb).toEqual({ who: 'ascent', watch: rate.watch + 3 })
  keys.throttle = 0
  t.ship.fuel = 0
  for (let i = 0; i < 600 && seen().who === 'ascent'; i++) run()
  expect(seen()).toEqual({ who: '', watch: climb.watch })
  play.pause(true)
  expect(seen().who).toBe('')
  expect(seen().watch).toBeGreaterThan(climb.watch)
  play.dispose()
})

it('protects a guided burn only near the ground', () => {
  const { t, play, dispatch, run } = rig()
  run()
  dispatch({ type: 'panel', panel: 'orbit' })
  dispatch({
    type: 'burn',
    nodes: [{ time: t.current().time + 60, prograde: 20, normal: 0, radial: 0 }],
  })
  for (let i = 0; i < 2000 && t.planning.display.state === 'computing'; i++) play.present(1, 0)
  dispatch({ type: 'execute' })
  expect(t.planning.display.guidance).not.toBeNull()
  run()
  expect(play.helm().who).toBe('')
  play.dispose()
})
