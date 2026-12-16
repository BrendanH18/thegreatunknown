import type { Random, Session } from '../core/contracts'
import { createAmbience } from './ambience'
import { createFeedback } from './feedback'
import { createFlightSound, smooth, unit } from './flight'
import type { Cooldowns } from './indicators'

// Keep the optional score upstream of the master. Zero omits its graph
// entirely for isolated measurements. No new player setting in A003.
export function createMix(
  ctx: BaseAudioContext,
  random: Random,
  musicLevel = 1,
  cooldowns: Cooldowns = new Map(),
) {
  const bus = ctx.createWaveShaper()
  // Soft saturation before the volume fader. Even coincident peaks are
  // bounded to 0.72 full scale, with unity slope near silence.
  const curve = new Float32Array(4097)
  for (let i = 0; i < curve.length; i++) curve[i] = 0.72 * Math.tanh((i / 2048 - 1) / 0.72)
  bus.curve = curve
  const master = ctx.createGain()
  const fade = smooth(master.gain)
  bus.connect(master).connect(ctx.destination)
  const sound = createFlightSound(ctx, random.fork('audio/hull'), bus)
  const music = unit(musicLevel) ? createAmbience(ctx, random, bus) : undefined
  const cues = createFeedback(ctx, bus, cooldowns, music?.cue)
  let volume = 0

  function mute() {
    if (!volume) return
    volume = 0
    const now = ctx.currentTime
    fade(0, now, 0.008)
    music?.mute()
    cues.mute()
    sound.mute(now)
  }

  return {
    mute,
    update(session: Session) {
      const value = session.flight.paused ? 0 : unit(session.settings.volume)
      if (!value) return mute()
      volume = value
      const now = ctx.currentTime
      sound.update(session, now)
      fade(volume, now, 0.022)
      music?.update(session, musicLevel)
      cues.update(session)
    },
    cue: cues.cue,
    stats() {
      const score = music?.stats()
      return {
        ...sound.stats,
        scene: score?.scene ?? 'off',
        location: score?.location ?? '',
        phrases: score?.phrases ?? 0,
        voices: score?.voices ?? 0,
        ambience: score?.volume ?? 0,
        ...cues.stats(),
        volume,
      }
    },
    dispose() {
      master.disconnect()
      bus.disconnect()
      sound.dispose()
      music?.dispose()
      cues.dispose()
    },
  }
}
