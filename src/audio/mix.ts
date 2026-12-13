import type { CockpitAudio, Random, Session } from '../core/contracts'
import { createFlightSound, smooth, unit } from './flight'
import { createScore } from './score'

export function createMix(ctx: BaseAudioContext, random: Random) {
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
  const music = createScore(ctx, random.fork('audio/score'), bus)
  let volume = 0

  function mute() {
    volume = 0
    fade(0, ctx.currentTime, 0.008)
  }

  return {
    mute,
    update(session: Session) {
      const now = ctx.currentTime
      sound.update(session, now)
      volume = session.flight.paused ? 0 : unit(session.settings.volume)
      fade(volume, now, volume ? 0.022 : 0.008)
      if (volume) music.update(session, now)
    },
    cue(event: Parameters<CockpitAudio['cue']>[0]) {
      if (volume) music.cue(event, ctx.currentTime)
    },
    stats: () => ({ ...sound.stats, volume, voices: music.voices() }),
    dispose() {
      sound.dispose()
      music.dispose()
      master.disconnect()
    },
  }
}
