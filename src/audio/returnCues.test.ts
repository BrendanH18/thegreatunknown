import { expect, it, vi } from 'vitest'
import { decisionVoice, returnEdges } from './returnCues'

const offer = {
  tick: 1,
  time: 44,
  accepted: 1 / 60,
  phase: 'entry',
  paused: false,
  actions: ['brake', 'pause', 'abort'],
  window: { action: 'brake' as const, expiresAtOrBelow: 108000 },
  altitude: 120000,
  notice: '',
}
const fall = {
  ...offer,
  tick: 2,
  time: 45,
  phase: 'fall',
  actions: ['approach'],
  window: { action: 'approach' as const, expiresAtOrBelow: 6500 },
  altitude: 36000,
}
it('consumes a silent first edge and never repeats on enable, pause or stale callbacks', () => {
  const { read } = returnEdges()
  expect(read(offer, true)).toBe('brake')
  expect(read(offer, true)).toBeNull()
  expect(read({ ...offer, phase: 'paused', paused: true, actions: ['resume'] }, false)).toBe('')
  expect(read(offer, false)).toBe('')
  expect(read({ ...offer, time: 45, tick: 2 }, true)).toBe('')
  expect(read(offer, false)).toBeNull()
  expect(read({ ...fall, time: 46, tick: 3 }, true)).toBe('approach')
  expect(read({ ...fall, time: 47, tick: 4 }, true)).toBe('')
})
it('requires a fresh accepted tick and a matching live window above its cutoff', () => {
  for (const bad of [
    { tick: 0 },
    { tick: 2 },
    { time: NaN },
    { accepted: 0 },
    { accepted: Infinity },
  ]) {
    expect(returnEdges().read({ ...offer, ...bad }, true)).toBeNull()
  }
  for (const bad of [
    { actions: [] },
    { window: null },
    { phase: 'aim' },
    { altitude: 108000 },
    { paused: true },
  ]) {
    expect(returnEdges().read({ ...offer, ...bad }, true)).toBe('')
  }
})
it('never uses a changed command window to invent an expiry', () => {
  const { read } = returnEdges()
  const window = { ...offer.window }
  expect(read({ ...offer, window }, true)).toBe('brake')
  window.expiresAtOrBelow = 120000
  expect(
    read({ ...fall, altitude: 110000, phase: 'refused', notice: 'Missed brake window' }, true),
  ).toBe('')
})
it('bounds one voice, cancels tails on a frozen clock and stops it on teardown', () => {
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  })
  const node = () => ({ gain: param(), connect: vi.fn((x) => x), disconnect: vi.fn() })
  const pulse = node(),
    level = node()
  const tone = { ...node(), frequency: param(), start: vi.fn(), stop: vi.fn() }
  const ctx = {
    currentTime: 1,
    createGain: vi.fn().mockReturnValueOnce(pulse).mockReturnValueOnce(level),
    createOscillator: () => tone,
  }
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  try {
    const voice = decisionVoice(ctx as unknown as AudioContext)
    voice.volume(4)
    expect(level.gain.value).toBe(1)
    voice.play('brake', false)
    expect(voice.sounding).toBe(true)
    vi.advanceTimersByTime(400)
    expect(voice.sounding).toBe(false)
    expect(pulse.gain.setValueAtTime).toHaveBeenLastCalledWith(0, 1)
    voice.play('approach', true)
    voice.cancel()
    voice.play('missed', false)
    expect(tone.frequency.setValueAtTime.mock.calls.map(([hz]) => hz)).toEqual([
      310, 470, 940, 710, 420, 315, 210,
    ])
    expect(pulse.gain.linearRampToValueAtTime.mock.calls.map(([v]) => v)).toEqual([
      0.1, 0, 0.1, 0, 0.04, 0, 0.04, 0, 0.1, 0, 0.1, 0, 0.1, 0,
    ])
    voice.volume(NaN)
    expect(level.gain.value).toBe(0)
    voice.dispose()
    expect(vi.getTimerCount()).toBe(0)
    expect(tone.start).toHaveBeenCalledOnce()
    expect(tone.stop).toHaveBeenCalledOnce()
    expect(level.disconnect).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
it('only an accepted expiry of the observed decision can sound a miss', () => {
  const end = {
    ...fall,
    actions: ['restart'],
    window: null,
    phase: 'refused',
    notice: 'Missed brake window · Airborne trial stopped',
  }
  for (const [patch, expected] of [
    [{}, 'missed'],
    [{ notice: 'Fuel reserve' }, ''],
    [{ phase: 'aborted' }, ''],
    [{ notice: 'Missed approach window' }, ''],
    [{ altitude: 108001 }, ''],
  ] as const) {
    const attempt = returnEdges()
    attempt.read(offer, true)
    expect(attempt.read({ ...end, ...patch }, true)).toBe(expected)
    expect(attempt.ended).toBe(true)
    expect(attempt.read(offer, true)).toBeNull()
  }
})
it('withdraws on command and never turns a command into a second offer', () => {
  const { read } = returnEdges()
  read(offer, true)
  expect(read({ ...offer, window: null, phase: 'aim' }, false)).toBe('')
  expect(read({ ...offer, phase: 'refused', notice: 'Missed brake window' }, false)).toBe('')
  expect(read(fall, true)).toBeNull()
  expect(returnEdges().read(offer, true)).toBe('brake')
})
