import type { CockpitAudio } from '../core/contracts'

type Cue = Parameters<CockpitAudio['cue']>[0]

const signals = {
  select: [24],
  alert: [20, 14],
  scan: [19, 26],
  discovery: [16, 23, 26, 31],
  jump: [12, 7, 0],
}

export function createCues(ctx: BaseAudioContext, output: AudioNode) {
  const timbre = ctx.createPeriodicWave(
    new Float32Array(6),
    new Float32Array([0, 1, 0.28, 0.12, 0.045, 0.02]),
  )
  const voices = new Map<OscillatorNode, GainNode>()
  let nextCue = 0

  function note(step: number, time: number, decay: number) {
    const tone = ctx.createOscillator()
    tone.setPeriodicWave(timbre)
    tone.frequency.value = 146.8324 * 2 ** (step / 12)
    const env = ctx.createGain()
    const end = time + 0.008 + decay
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(0.055, time + 0.008)
    env.gain.exponentialRampToValueAtTime(0.055 * 0.002, end)
    env.gain.linearRampToValueAtTime(0, end + 0.02)
    // Equal-power centre into the stereo bus. A separate gate can silence
    // an in-progress ramp even if the player unpauses immediately.
    const gate = ctx.createGain()
    gate.gain.value = Math.SQRT1_2
    tone.connect(env).connect(gate).connect(output)
    voices.set(tone, gate)
    tone.onended = () => {
      voices.delete(tone)
      tone.disconnect()
      env.disconnect()
      gate.disconnect()
    }
    tone.start(time)
    tone.stop(end + 0.03)
  }

  return {
    cue(event: Cue, now: number) {
      if (now < nextCue) return false
      nextCue = now + 0.09
      const length = event === 'select' ? 0.16 : event === 'jump' ? 1.2 : 0.48
      for (const step of signals[event]) {
        note(step, now, length)
        now += 0.095
      }
      return true
    },
    mute(now: number) {
      for (const [tone, gate] of voices) {
        gate.gain.setTargetAtTime(0, now, 0.003)
        tone.stop(now + 0.03)
      }
      nextCue = 0
    },
    voices: () => voices.size,
    dispose() {
      for (const tone of voices.keys()) tone.stop()
      voices.clear()
    },
  }
}
