import type { CockpitAudio, Random, Session } from '../core/contracts'

type Cue = Parameters<CockpitAudio['cue']>[0]

// Semitones above D3. Suspensions open out into sixths and ninths.
// Keep common tones as the bass moves under them.
const drift = [
  [0, 7, 16, 21],
  [-5, 7, 14, 23],
  [-3, 4, 12, 21],
  [-7, 5, 12, 16],
] as const
const powered = [
  [0, 7, 14, 21],
  [-3, 4, 12, 19],
  [-5, 2, 12, 21],
  [-5, 7, 14, 19],
] as const

const signals = {
  select: [24],
  alert: [20, 14],
  scan: [19, 26],
  discovery: [16, 23, 26, 31],
  jump: [12, 7, 0],
}

export function createScore(ctx: BaseAudioContext, random: Random, output: AudioNode) {
  const timbre = ctx.createPeriodicWave(
    new Float32Array(6),
    new Float32Array([0, 1, 0.28, 0.12, 0.045, 0.02]),
  )
  const voices = new Set<OscillatorNode>()

  function note(
    step: number,
    time: number,
    attack: number,
    decay: number,
    peak: number,
    pan: number,
    cents = 0,
  ) {
    const tone = ctx.createOscillator()
    tone.setPeriodicWave(timbre)
    tone.frequency.value = 146.8324 * 2 ** ((step + cents / 100) / 12)
    const env = ctx.createGain()
    const end = time + attack + decay
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(peak, time + attack)
    env.gain.exponentialRampToValueAtTime(peak * 0.002, end)
    env.gain.linearRampToValueAtTime(0, end + 0.02)
    const position = ctx.createStereoPanner()
    position.pan.value = pan
    tone.connect(env).connect(position).connect(output)
    voices.add(tone)
    tone.onended = () => {
      voices.delete(tone)
      tone.disconnect()
      env.disconnect()
      position.disconnect()
    }
    tone.start(time)
    tone.stop(end + 0.03)
  }

  let next = 0
  let nextCue = 0
  let phrase = 0
  return {
    update({ flight, scanProgress }: Session, now: number) {
      if (now < next) return
      // Schedule against the audio clock. Never replay missed phrases or
      // compress the music when the simulation warps.
      const moving = flight.controls.throttle > 0 && flight.ship.fuel > 0
      const exploring = scanProgress > 0 || flight.rails
      const [bass, fifth, colour, high] = (moving ? powered : drift)[phrase % 4]!
      phrase++
      const swell = moving ? 1.2 : 2.5
      const side = random.next() < 0.5 ? -1 : 1
      note(bass, now, swell, 14, 0.043, 0)
      note(fifth, now + 0.34, swell, 11, 0.029, 0.32 * side, -3)
      note(colour, now + 0.68, swell, 11, 0.023, -0.42 * side, 4)
      note(high, now + 1 + random.next(), 0.12, 5, 0.019, side * 0.55)
      if (exploring || random.next() < 0.45) {
        note(colour + 12, now + 3.5, 0.24, 6, 0.013, -side * 0.48)
      }
      next = now + (moving ? 6 : 8) + random.next() * 3
    },
    cue(event: Cue, now: number) {
      if (now < nextCue) return
      nextCue = now + 0.09
      const length = event === 'select' ? 0.16 : event === 'jump' ? 1.2 : 0.48
      for (const step of signals[event]) {
        note(step, now, 0.008, length, 0.055, 0)
        now += 0.095
      }
    },
    voices: () => voices.size,
    dispose() {
      for (const tone of voices) tone.stop()
      voices.clear()
    },
  }
}
