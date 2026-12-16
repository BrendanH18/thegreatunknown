import { unit } from './flight'

type Decision = 'brake' | 'approach'
type Cue = Decision | 'missed'
interface Reading {
  tick: number
  time: number
  accepted: number
  phase: string
  paused: boolean
  actions: readonly string[]
  window: { action: Decision; expiresAtOrBelow: number } | null
  altitude: number
  notice: string
}

// One per C2406 attempt, outside the replaceable audio device. The callback
// consumes offers even when the device is absent or still unlocking.
// Command snapshots can withdraw an offer but never originate a sound.
export function returnEdges() {
  let tick = 0,
    time = -Infinity
  let open: Decision | null = null,
    cutoff = 0
  let brake = false,
    approach = false,
    ended = false
  function read(s: Reading, accepted: boolean): Cue | '' | null {
    if (ended || !Number.isFinite(s.time)) return null
    if (accepted) {
      if (
        s.tick !== tick + 1 ||
        !Number.isFinite(s.accepted) ||
        !(s.accepted > 0) ||
        !(s.time > time)
      )
        return null
      tick = s.tick
    } else if (s.tick !== tick || (time !== -Infinity && s.time !== time)) return null
    time = s.time
    if (s.phase === 'aborted' || s.phase === 'airborne' || s.phase === 'refused') {
      ended = true
      return accepted &&
        open &&
        s.phase === 'refused' &&
        Number.isFinite(s.altitude) &&
        s.altitude <= cutoff &&
        s.notice.startsWith('Missed ' + open + ' window')
        ? 'missed'
        : ''
    }
    if (s.paused) return ''
    const w = s.window
    if (
      !w ||
      !s.actions.includes(w.action) ||
      !Number.isFinite(s.altitude) ||
      !Number.isFinite(w.expiresAtOrBelow) ||
      !(s.altitude > w.expiresAtOrBelow) ||
      s.phase !== (w.action === 'brake' ? 'entry' : 'fall')
    ) {
      open = null
      return ''
    }
    const fresh = w.action === 'brake' ? !brake && !approach : !approach
    if (w.action === 'brake') brake = true
    else approach = true
    open = w.action
    cutoff = w.expiresAtOrBelow
    return accepted && fresh ? w.action : ''
  }
  return {
    read,
    get ended() {
      return ended
    },
  }
}

const patterns = {
  brake: [310, 470],
  approach: [940, 710],
  missed: [420, 315, 210],
}

// One fixed voice, no queue. A new thermal warning takes priority even
// during a note. Drop an unrendered tail if the device clock stalls.
export function decisionVoice(ctx: AudioContext) {
  const tone = ctx.createOscillator()
  const pulse = ctx.createGain()
  const level = ctx.createGain()
  pulse.gain.value = level.gain.value = 0
  tone.connect(pulse).connect(level).connect(ctx.destination)
  tone.start()
  let watchdog = 0,
    until = 0
  function cancel() {
    window.clearTimeout(watchdog)
    const now = ctx.currentTime
    pulse.gain.cancelScheduledValues(now)
    pulse.gain.setValueAtTime(0, now)
    tone.frequency.cancelScheduledValues(now)
    until = 0
  }
  function play(cue: Cue, reduced: boolean) {
    cancel()
    until = ctx.currentTime
    for (const hz of patterns[cue]) {
      tone.frequency.setValueAtTime(hz, until)
      pulse.gain.setValueAtTime(0, until)
      pulse.gain.linearRampToValueAtTime(reduced ? 0.04 : 0.1, until + 0.008)
      pulse.gain.linearRampToValueAtTime(0, until + 0.072)
      until += 0.095
    }
    watchdog = window.setTimeout(cancel, 400)
  }
  return {
    play,
    cancel,
    volume(value: number) {
      level.gain.value = unit(value)
    },
    get sounding() {
      return ctx.currentTime < until
    },
    dispose() {
      cancel()
      level.disconnect()
      pulse.disconnect()
      tone.stop()
      tone.disconnect()
    },
  }
}
