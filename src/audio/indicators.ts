// Internal C409 palette. Labels remain available even when sound is suppressed.
// Pitches in Hz, pulse and repeat interval in audio-clock seconds.
export const indicators = {
  confirm: { label: 'Confirmed', bus: 'ui', hz: [880], pulse: 0.09, repeat: 0.22 },
  invalid: { label: 'Action unavailable', bus: 'ui', hz: [494, 370], pulse: 0.11, repeat: 0.6 },
  discovery: { label: 'Discovery logged', bus: 'ui', hz: [659, 988, 1318], pulse: 0.16, repeat: 2 },
  fuel: { label: 'Low fuel', bus: 'ship', hz: [440, 440], pulse: 0.19, repeat: 8 },
  thermal: { label: 'Overheating', bus: 'ship', hz: [1175, 784, 1175], pulse: 0.12, repeat: 2 },
  terrain: { label: 'Terrain ahead', bus: 'ship', hz: [740, 740, 740], pulse: 0.1, repeat: 1.2 },
  ignition: { label: 'Ignition', bus: 'ship', hz: [330, 494, 660], pulse: 0.1, repeat: 0.7 },
  abort: { label: 'Burn aborted', bus: 'ship', hz: [988, 587, 392], pulse: 0.13, repeat: 0.7 },
} as const

export type Signal = keyof typeof indicators
export type Cooldowns = Map<Signal | 'scan' | 'jump', number>
interface Mode {
  cockpit: boolean
  ui: boolean
  muted: boolean
  paused: boolean
  reduced: boolean
}

interface Voice {
  signal: Signal
  tone: OscillatorNode
  envelope: GainNode
  gate: GainNode
  releasing: boolean
}

// Caller owns gesture, context and master level. Pass the same node for a
// shared destination, or route optional feedback to a separate UI fader.
export function createIndicators(
  ctx: BaseAudioContext,
  ship: AudioNode,
  ui = ship,
  next: Cooldowns = new Map(),
) {
  const offline = 'startRendering' in ctx
  const voices = new Set<Voice>()
  let cockpit = false
  let feedback = false
  let reduced = false
  let disposed = false
  let played = 0
  let suppressed = 0

  function disconnect(voice: Voice) {
    voice.tone.onended = null
    voice.tone.disconnect()
    voice.envelope.disconnect()
    voice.gate.disconnect()
    voices.delete(voice)
    if (disposed && !voices.size && !offline) ctx.removeEventListener('statechange', interrupted)
  }

  function interrupted() {
    if (offline || ctx.state === 'running') return false
    // A suspended or Safari-interrupted clock cannot finish a release.
    for (const voice of voices) {
      voice.tone.stop()
      disconnect(voice)
    }
    return true
  }
  if (!offline) ctx.addEventListener('statechange', interrupted)

  function release(voice: Voice, now: number) {
    if (voice.releasing) return
    voice.releasing = true
    // This gain is independent of the motif envelope. No cancelAndHoldAtTime
    // support or reads of a possibly stale automated value are required.
    const gain = voice.gate.gain
    gain.setValueAtTime(gain.value, now)
    gain.linearRampToValueAtTime(0, now + 0.012)
    voice.tone.stop(now + 0.014)
  }

  function enabled(signal: Signal) {
    return indicators[signal].bus === 'ship' ? cockpit : feedback
  }

  return {
    update(mode: Mode) {
      if (disposed) return
      const audible = !mode.muted && !mode.paused
      const inside = audible && mode.cockpit
      const buttons = audible && mode.ui && !mode.reduced
      interrupted()
      if (inside === cockpit && buttons === feedback && reduced === mode.reduced) return
      cockpit = inside
      feedback = buttons
      const soften = !reduced && mode.reduced
      reduced = mode.reduced
      for (const voice of voices) {
        if (soften || !enabled(voice.signal)) release(voice, ctx.currentTime)
      }
    },

    play(signal: Signal) {
      const now = ctx.currentTime
      if (disposed || interrupted() || !enabled(signal) || now < (next.get(signal) ?? 0)) {
        suppressed++
        return false
      }
      const { bus, hz, pulse, repeat } = indicators[signal]
      // Each interval outlasts the whole motif. A burst can sound at most
      // one of each, without a button press starving a simultaneous alarm.
      next.set(signal, now + repeat)
      played++
      const tone = ctx.createOscillator()
      const envelope = ctx.createGain()
      const gate = ctx.createGain()
      gate.gain.value = reduced ? 0.32 : 1
      tone
        .connect(envelope)
        .connect(gate)
        .connect(bus === 'ship' ? ship : ui)
      const voice = { signal, tone, envelope, gate, releasing: false }
      voices.add(voice)
      tone.onended = () => disconnect(voice)

      let start = now
      const gain = envelope.gain
      gain.value = 0
      for (const pitch of hz) {
        tone.frequency.setValueAtTime(pitch, start)
        gain.setValueAtTime(0, start)
        gain.linearRampToValueAtTime(bus === 'ship' ? 0.049 : 0.035, start + 0.012)
        gain.linearRampToValueAtTime(0, start + pulse)
        start += pulse + 0.03
        if (reduced) break
      }
      tone.start(now)
      tone.stop(start)
      return true
    },

    stats: () => ({ voices: voices.size, played, suppressed }),

    dispose() {
      if (disposed) return
      disposed = true
      if (!offline && !voices.size) ctx.removeEventListener('statechange', interrupted)
      if (!interrupted()) {
        for (const voice of voices) release(voice, ctx.currentTime)
      }
    },
  }
}
