import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createJobs, createRandom, defaultSettings } from '../core'
import type { Dispatch, Session } from '../core/contracts'
import type { createHud } from '../ui'
import { solarSystem } from '../universe'
import { createPlay } from './play'

let human: Dispatch
const update = vi.fn<(session: Session) => void>()
vi.mock('../ui', () => ({
  createHud(_root: HTMLElement, dispatch: Dispatch): ReturnType<typeof createHud> {
    human = dispatch
    return {
      update,
      trayInstruments: () => false,
      dismissPanel() {},
      releaseThrust() {},
      landingVisible() {},
      stationVisible() {},
      stats: () => ({}),
      dispose() {},
    }
  },
}))
afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
  update.mockClear()
  const body = { append() {} }
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      body,
      activeElement: body,
      hasFocus: () => true,
      querySelector: () => null,
      createElement: () =>
        Object.assign(new EventTarget(), {
          focus() {},
          setPointerCapture: vi.fn(),
          hasPointerCapture: () => false,
          remove() {},
        }),
    }),
  )
  class Observer {
    observe() {}
    takeRecords = () => []
    disconnect() {}
  }
  vi.stubGlobal('MutationObserver', Observer)
  // Model an activation that would let the real audio unlock open a device.
  class AudioDevice extends EventTarget {
    async resume() {}
    async close() {}
  }
  vi.stubGlobal('navigator', { userActivation: { isActive: true } })
  vi.stubGlobal('AudioContext', vi.fn(AudioDevice))
})

it('publishes an accepted burn to the paused chart in the same gesture and never arms it', () => {
  const { play, jobs } = lab()
  const timer = vi.spyOn(performance, 'now').mockReturnValue(0)
  try {
    play.activate()
    human({ type: 'panel', panel: 'orbit' })
    const { time, ship } = play.read().flight
    const fuel = ship.fuel
    const burn = { time: time + 20000, prograde: 20, normal: 0, radial: 0 }
    human({ type: 'burn', nodes: [{ ...burn, time }] })
    expect(update).not.toHaveBeenCalled()
    human({ type: 'burn', nodes: [burn] })
    expect(update).toHaveBeenCalledOnce()
    const chart = update.mock.calls[0]![0]
    expect(chart).toMatchObject({
      flight: { paused: true, time, nodes: [burn], ship: { fuel } },
      planner: { state: 'ready', impulses: 1, guidance: null },
    })
    expect(chart.flight.trajectory?.points.length).toBeGreaterThan(0)
  } finally {
    timer.mockRestore()
    play.dispose()
    jobs.dispose()
  }
})

function lab() {
  const canvas = document.createElement('canvas')
  const jobs = createJobs(() => {
    throw Error('Unexpected worker')
  })
  const play = createPlay({
    canvas,
    root: document.body,
    isolated: true,
    automated: false,
    seed: 1,
    random: createRandom(1),
    system: solarSystem(),
    settings: defaultSettings(),
    qualityNotice: () => '',
    diagnostics: () => ({}),
    jobs,
  })
  return { canvas, play, jobs }
}

it('restores the current camera after framing or dragging without moving the ship', () => {
  const { play, jobs, canvas } = lab()
  try {
    play.activate()
    human({ type: 'target', id: 'moon' })
    human({ type: 'settings', patch: { fov: 65 } })
    human({ type: 'pause' })
    const { ship, time } = play.update(0, 0).flight
    const before = structuredClone(ship)
    const pose = () => {
      const { position, attitude, fov } = play.pose(1.6)
      return structuredClone({ position, attitude, fov })
    }
    for (const view of ['chase', 'cockpit'] as const) {
      human({ type: 'view', view })
      const original = pose()
      if (view === 'chase') {
        human({ type: 'frameTarget' })
        expect(pose()).not.toEqual(original)
      }
      human({ type: 'look', yaw: 0.7, pitch: -0.4 })
      expect(pose()).not.toEqual(original)
      human({ type: 'recenter' })
      expect(pose()).toEqual(original)
      human({ type: 'look', yaw: -0.6, pitch: 0.3 })
      window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Digit0' }))
      window.dispatchEvent(Object.assign(new Event('keyup'), { code: 'Digit0' }))
      expect(pose()).toEqual(original)
      human({ type: 'look', yaw: 1, pitch: 1 })
      canvas.dispatchEvent(new Event('dblclick'))
      expect(pose()).toEqual(original)
      expect(play.update(0, 0)).toMatchObject({
        view,
        flight: { paused: true, time, ship: before, target: { body: { id: 'moon' } } },
      })
    }
  } finally {
    play.dispose()
    jobs.dispose()
  }
})

it('gives the lab an autopilot with its own key', () => {
  const { play, jobs } = lab()
  try {
    play.activate()
    window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyY' }))
    expect(play.read()).toMatchObject({
      panel: 'autopilot',
      autopilot: { engaged: false, draft: null },
    })
    play.dispatch({ type: 'engage', request: { program: 'altitude', altitude: 800_000 } })
    expect(play.read()).toMatchObject({ panel: 'flight', autopilot: { engaged: true } })
    play.step(1 / 60)
    play.dispatch({ type: 'disengage' })
    expect(play.read().autopilot?.engaged).toBe(false)
  } finally {
    play.dispose()
    jobs.dispose()
  }
})

it('cuts a burn the pilot has already armed', () => {
  // A frozen clock lets one planning slice finish on a busy host.
  const timer = vi.spyOn(performance, 'now').mockReturnValue(0)
  const { play, jobs } = lab()
  try {
    play.activate()
    const { time } = play.read().flight
    human({ type: 'panel', panel: 'orbit' })
    human({ type: 'burn', nodes: [{ time: time + 90, prograde: 20, normal: 0, radial: 0 }] })
    human({ type: 'execute' })
    expect(play.update(0, 0).planner!.guidance).not.toBeNull()
    window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyX' }))
    expect(play.update(0, 0).planner!.guidance).toBeNull()
  } finally {
    timer.mockRestore()
    play.dispose()
    jobs.dispose()
  }
})

it.each(['keydown', 'pointerdown'])('manual lab flight stays silent on first %s', (type) => {
  const { canvas, play, jobs } = lab()
  try {
    play.activate()
    if (type === 'keydown') {
      expect(play.read().view).toBe('chase')
      window.dispatchEvent(Object.assign(new Event(type), { code: 'KeyV' }))
      expect(play.read().view).toBe('cockpit')
    } else {
      // Node EventTargets have no DOM tree. Deliver capture and target in order.
      const tap = Object.assign(new Event(type), { isPrimary: true, button: 0, pointerId: 1 })
      window.dispatchEvent(tap)
      canvas.dispatchEvent(tap)
      expect(canvas.setPointerCapture).toHaveBeenCalledWith(1)
    }
    expect(AudioContext).not.toHaveBeenCalled()
  } finally {
    play.dispose()
    jobs.dispose()
  }
})
