import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createJobs, createRandom, defaultSettings } from '../core'
import { solarSystem } from '../universe'
import { createPlay } from './play'

vi.mock('../ui', () => ({ createHud: () => ({ dispose() {} }) }))
afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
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

it('gives ordinary flight an autopilot with the same star system', () => {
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
