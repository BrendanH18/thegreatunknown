import { expect, it, vi } from 'vitest'
import { createRandom } from '../core'
import type { Discovery, Session } from '../core/contracts'
import { createAmbience } from './ambience'

function fixture(seed = 209) {
  const pitches: number[][] = []
  const oscillators: ReturnType<typeof oscillator>[] = []
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  })
  const node = () => ({
    connect: (to: AudioNode) => to,
    disconnect: vi.fn(),
  })
  function oscillator() {
    return {
      ...node(),
      start: vi.fn(),
      stop: vi.fn(),
      setPeriodicWave: vi.fn(),
      frequency: {
        ...param(),
        setValueAtTime(hz: number, time: number) {
          pitches.push([hz, time - ctx.currentTime])
        },
      },
    }
  }
  const ctx = {
    currentTime: 0,
    createGain: () => ({ ...node(), gain: param() }),
    createPeriodicWave: vi.fn(),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createOscillator() {
      const tone = oscillator()
      oscillators.push(tone)
      return tone
    },
  }
  const v = (x: number) => ({ x, y: 0, z: 0 })
  const frame = { parent: null, position: v(1e25), velocity: v(0) }
  const primary = { body: { id: 'earth', radius: 100 }, frame, soi: 1000 }
  const moon = { frame: { parent: frame, position: v(300), velocity: v(4) }, soi: 40 }
  const ship = { position: v(150), velocity: v(5), landed: false }
  const flight = {
    primary,
    ship,
    sources: [primary, moon],
    altitude: 50,
    orbit: { energy: -1 },
    warp: 1,
    time: 0,
    paused: false,
  }
  const discoveries: Discovery[] = []
  const session = { flight, journal: { discoveries }, scanProgress: 0, settings: { volume: 1 } }
  const music = createAmbience(
    ctx as unknown as BaseAudioContext,
    createRandom(seed),
    node() as unknown as AudioNode,
  )
  function at(time: number, volume = 1) {
    ctx.currentTime = time
    music.update(session as unknown as Session, volume)
    return music.stats()
  }
  return { at, music, oscillators, pitches, session, flight, ship, primary, discoveries }
}

it('returns to the same location motif independent of the previous orbit or visit duration', () => {
  function motif(id: string, via?: string, seed = 209) {
    const { at, primary, pitches } = fixture(seed)
    if (via) {
      primary.body.id = via
      at(0)
      at(11)
      pitches.length = 0
    }
    primary.body.id = id
    for (let i = 0; i < 8; i++) at(20 + 10 * i)
    return pitches
  }
  const earth = motif('earth')
  expect(earth).toHaveLength(32)
  expect(earth.slice(0, 4)).not.toEqual(earth.slice(4, 8))
  expect(motif('earth', 'moon')).toEqual(earth)
  expect(motif('moon')).not.toEqual(earth)
  expect(motif('earth', undefined, 23)).not.toEqual(earth)
})

it('hears an inbound moon relative to its own velocity, escape, SOI exit and touchdown', () => {
  const { at, flight, ship, session } = fixture()
  expect(at(0).scene).toBe('orbit')
  ship.position.x = 251
  ship.velocity.x = 3
  expect(at(1).scene).toBe('orbit')
  ship.velocity.x = 5
  expect(at(2).scene).toBe('approach')
  ship.position.x = 700
  flight.orbit.energy = 1
  expect(at(3).scene).toBe('escape')
  ship.position.x = 901
  expect(at(4).scene).toBe('approach')
  ship.position.x = 102
  flight.altitude = 2
  expect(at(5).scene).toBe('low')
  session.scanProgress = 0.1
  expect(at(6).scene).toBe('scan')
  ship.landed = true
  expect(at(7).scene).toBe('landed')
})

it('responds once to an appended first discovery and separates the jump from UI cues', () => {
  const { at, discoveries, music } = fixture()
  const saved = { bodyId: 'earth', name: 'Earth', first: true, time: 0 }
  discoveries.push(saved)
  expect(at(0).scene).toBe('orbit')
  music.cue('discovery')
  discoveries.push({ ...saved, first: false })
  expect(at(1).scene).toBe('orbit')
  discoveries.push({ ...saved, bodyId: 'moon' })
  expect(at(1.1).scene).toBe('discovery')
  discoveries[2] = { ...discoveries[2]!, name: 'Renamed' }
  expect(at(4).phrases).toBe(2)
  expect(at(6).scene).toBe('orbit')
  music.cue('jump')
  expect(at(6.1).scene).toBe('jump')
  expect(at(11).scene).toBe('orbit')
})

it('ignores simulation warp, skips missed bars and keeps eight oscillators even on rapid changes', () => {
  const { at, flight, primary, oscillators, pitches } = fixture()
  at(0)
  flight.time += 500000
  flight.warp = 100000
  expect(at(5).phrases).toBe(1)
  expect(at(3600).phrases).toBe(2)
  expect(pitches).toHaveLength(8)
  for (let i = 0; i < 50; i++) {
    primary.body.id = String(i)
    expect(at(3601 + i / 60).voices).toBeLessThanOrEqual(8)
  }
  expect(at(3602)).toMatchObject({ location: '49', phrases: 4 })
  expect(oscillators).toHaveLength(8)
})

it('cancels pending notes, releases the tails, resumes cleanly and tears down once', () => {
  const { at, music, flight, oscillators, session } = fixture()
  expect(at(0, Infinity).voices).toBe(0)
  expect(at(1, 2).volume).toBe(1)
  music.cue('jump')
  music.mute()
  expect(oscillators[3]!.frequency.cancelScheduledValues).toHaveBeenCalledWith(1)
  expect(at(1.1, 0).voices).toBe(0)
  expect(at(1.2).scene).toBe('orbit')
  flight.paused = true
  expect(at(2).volume).toBe(0)
  expect(at(2.1).voices).toBe(0)
  flight.paused = false
  session.settings.volume = 0
  expect(at(3).voices).toBe(0)
  session.settings.volume = 1
  expect(at(4).voices).toBe(4)
  music.dispose()
  music.dispose()
  expect(at(5).voices).toBe(0)
  for (const tone of oscillators) {
    expect(tone.stop).toHaveBeenCalledOnce()
    expect(tone.disconnect).toHaveBeenCalledOnce()
  }
})
