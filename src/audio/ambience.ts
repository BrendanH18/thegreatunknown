import { relativeState } from '../core'
import type { CockpitAudio, Flight, Random, Session, State } from '../core/contracts'
import { smooth, unit } from './flight'

// Two overlapping quartets. Semitones from D3 before transposition,
// with a common fifth above D across the first three harmonies.
const orbit = [
  [-5, 7, 14, 23],
  [-3, 7, 16, 21],
  [0, 7, 12, 19],
  [-7, 5, 14, 21],
] as const
const colours = {
  orbit: 0,
  escape: -2,
  low: -5,
  approach: 2,
  scan: 5,
  landed: -7,
  discovery: 7,
  jump: -3,
}
type Scene = keyof typeof colours

// Shape new notes, leaving the previous harmony free to decay underneath.
// Reserve the full quartet for close encounters and discoveries.
const dynamics: Record<Scene, number> = {
  orbit: 0.8,
  escape: 0.38,
  low: 0.65,
  approach: 1,
  scan: 0.86,
  landed: 0.5,
  discovery: 1,
  jump: 0.75,
}

function passage({ primary, ship, sources, altitude, orbit }: Flight, offset: State): Scene {
  // Approaching a smaller sphere (including untargeted encounters), or
  // nearing the outbound edge of this one. Distances are centre to centre.
  const { position: p, velocity: v } = ship
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i]!
    if (source.soi >= primary.soi) continue
    relativeState(source.frame, primary.frame, offset)
    const x = offset.position.x - p.x
    const y = offset.position.y - p.y
    const z = offset.position.z - p.z
    if (x * x + y * y + z * z > (1.25 * source.soi) ** 2) continue
    const u = offset.velocity
    if (x * (u.x - v.x) + y * (u.y - v.y) + z * (u.z - v.z) < 0) return 'approach'
  }
  if (
    p.x ** 2 + p.y ** 2 + p.z ** 2 >= (0.9 * primary.soi) ** 2 &&
    p.x * v.x + p.y * v.y + p.z * v.z > 0
  )
    return 'approach'
  if (altitude < primary.body.radius * 0.03) return 'low'
  return orbit.energy >= 0 ? 'escape' : 'orbit'
}

function voice(ctx: BaseAudioContext, output: AudioNode, wave: PeriodicWave, pan: number) {
  const tone = ctx.createOscillator()
  tone.setPeriodicWave(wave)
  const envelope = ctx.createGain()
  const gain = envelope.gain
  gain.value = 0
  const position = ctx.createStereoPanner()
  position.pan.value = pan
  tone.connect(envelope).connect(position).connect(output)
  tone.start()
  let end = 0

  function release(now: number, seconds: number) {
    if (now >= end) return
    tone.frequency.cancelScheduledValues(now)
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(0, now, seconds / 10)
    end = now + seconds
    gain.setValueAtTime(0, end)
  }

  return {
    release,
    play(now: number, step: number, delay: number, peak: number, rise: number, decay: number) {
      // Retune only at zero gain, including rapid pause/resume or cue changes.
      release(now, 0.08)
      const start = now + 0.1 + delay
      tone.frequency.setValueAtTime(146.8324 * 2 ** (step / 12), start)
      gain.setValueAtTime(0, start)
      gain.setTargetAtTime(peak, start, rise / 3)
      gain.setTargetAtTime(0, start + rise, decay / 10)
      end = start + rise + decay
      gain.setValueAtTime(0, end)
    },
    active: (now: number) => now < end,
    dispose() {
      tone.stop()
      tone.disconnect()
      envelope.disconnect()
      position.disconnect()
      end = 0
    },
  }
}

export function createAmbience(ctx: BaseAudioContext, random: Random, output: AudioNode) {
  const bus = ctx.createGain()
  const level = smooth(bus.gain)
  const duck = ctx.createGain()
  duck.connect(bus).connect(output)
  // Sum of partials <= 1. Each quartet's gains sum to 0.059 at most.
  const wave = ctx.createPeriodicWave(
    new Float32Array(6),
    new Float32Array([0, 0.78, 0.14, 0.05, 0, 0.025]),
    { disableNormalization: true },
  )
  const voices = [0, -0.28, 0.32, -0.18, 0, 0.28, -0.32, 0.18].map((pan) =>
    voice(ctx, duck, wave, pan),
  )
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  let location = ''
  let key = 0
  let motif = 0
  let bar = 0
  let phrases = 0
  let scene: Scene = 'orbit'
  let travel: Scene = 'orbit'
  let sampleAt = 0
  let next = 0
  let hold = 0
  let known = -1
  let jump = false
  let volume = 0
  let disposed = false

  function mute() {
    if (!volume) return
    const now = ctx.currentTime
    for (const part of voices) part.release(now, 0.08)
    level(0, now, 0.008)
    duck.gain.cancelScheduledValues(now)
    duck.gain.setTargetAtTime(1, now, 0.012)
    volume = hold = next = sampleAt = 0
    jump = false
    known = -1
  }

  function phrase(now: number, change: boolean) {
    const first = (phrases++ % 2) * 4
    if (change) {
      const previous = 4 - first
      for (let i = previous; i < previous + 4; i++) voices[i]!.release(now, 3)
    }
    const [bass, middle, high, answer] = orbit[bar % orbit.length]!
    const root = key + colours[scene]
    const lift = (motif >> (bar % 8)) & 1
    const bright = scene === 'scan' || scene === 'discovery'
    const quick = bright || scene === 'approach'
    const settle = scene === 'landed'
    const quiet = settle || scene === 'escape'
    const rise = quick ? 1.5 : quiet ? 3 : 2
    const gain = dynamics[scene]
    voices[first]!.play(now, root + bass, 0, 0.023 * gain, rise, 10)
    voices[first + 1]!.play(now, root + middle, 0.36, 0.015 * gain, rise, 9)
    voices[first + 2]!.play(now, root + high, quick ? 0.7 : 1.1, 0.012 * gain, rise * 0.6, 8)
    const last = voices[first + 3]!
    if (quiet) last.release(now, 1)
    else
      last.play(
        now,
        root + (lift ? answer : middle + 12),
        bright ? 1.15 : 2.4 + lift,
        0.009 * gain,
        bright ? 0.28 : 0.74,
        6,
      )
    bar++
    next = now + (quick ? 6 : quiet ? 11 : 8) + lift * 0.5
    hold = now + (scene === 'jump' || scene === 'discovery' ? 4 : 1)
  }

  return {
    mute,
    update({ flight, settings, journal, scanProgress }: Session, musicLevel = 1) {
      if (disposed) return
      const now = ctx.currentTime
      const value = flight.paused || !unit(settings.volume) ? 0 : unit(musicLevel)
      if (!value) return mute()
      level(value, now, 0.04)
      volume = value
      const count = journal.discoveries.length
      const found = known >= 0 && count > known && journal.discoveries[count - 1]!.first
      known = count
      // Let the onset speak even across several rapid frame changes. No
      // catch-up after a stall. Only a new discovery or jump takes priority.
      if (!jump && !found && now < hold) return
      const id = flight.primary.body.id
      const moved = id !== location
      if (moved) {
        location = id
        const stream = random.fork('audio/ambience/' + id)
        key = [-5, -3, 0, 2, 5][stream.uint32() % 5]!
        motif = stream.uint32()
        bar = 0
      }
      if (moved || now >= sampleAt) {
        travel = passage(flight, offset)
        sampleAt = now + 0.25
      }
      let target = travel
      if (jump) target = 'jump'
      else if (found) target = 'discovery'
      else if (flight.ship.landed) target = 'landed'
      else if (scanProgress > 0) target = 'scan'
      jump = false
      const change = moved || found || target !== scene
      if (!change && now < next) return
      scene = target
      phrase(now, change)
    },
    cue(event: Parameters<CockpitAudio['cue']>[0]) {
      if (!volume || disposed) return
      if (event === 'jump') jump = true
      const now = ctx.currentTime
      duck.gain.cancelScheduledValues(now)
      duck.gain.setTargetAtTime(0.28, now, 0.012)
      duck.gain.setTargetAtTime(1, now + (event === 'select' ? 0.2 : 0.85), 0.32)
    },
    stats() {
      const now = ctx.currentTime
      return {
        scene,
        location,
        phrases,
        volume,
        voices: voices.filter((v) => v.active(now)).length,
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      mute()
      for (const part of voices) part.dispose()
      duck.disconnect()
      bus.disconnect()
    },
  }
}
