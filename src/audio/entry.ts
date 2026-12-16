import type { AirReading, Random, Session, ShieldReading } from '../core/contracts'
import type { EntrySource } from '../ui/entry'
import { smooth, unit } from './flight'

// Priority increases with severity. Absolute pitches and timing are cockpit
// indications, not a model of heat transfer or of the sound outside.
const notes = {
  hot: [523],
  low: [659, 659],
  depleted: [880, 440],
  damaging: [1175, 784, 1175],
}
type Alert = keyof typeof notes
const severity = { '': 0, hot: 1, low: 2, depleted: 3, damaging: 4 }
function danger(s: ShieldReading): Alert | '' {
  if (s.hullWarning === 'damaging') return 'damaging'
  if (s.shieldWarning === 'depleted' || s.shieldWarning === 'low') return s.shieldWarning
  return s.hullWarning === 'hot' || s.shieldWarning === 'ablating' ? 'hot' : ''
}

function valid(a: Readonly<AirReading>, s: ShieldReading, sector: string) {
  const gas = a.density + a.dynamicPa + a.speed + a.pressurePa + a.dissipationW
  return (
    Number.isFinite(
      gas + s.temperatureK + s.shieldKg + s.shieldKgS + s.damage + s.convectiveWm2 + s.radiativeWm2,
    ) &&
    Math.min(
      a.density,
      a.dynamicPa,
      a.speed,
      a.pressurePa,
      a.dissipationW,
      s.temperatureK,
      s.shieldKg,
      s.shieldKgS,
      s.damage,
      s.convectiveWm2,
    ) >= 0 &&
    s.shieldKg <= 24 &&
    s.heat >= 0 &&
    s.heat <= 1 &&
    s.integrity >= 0 &&
    s.integrity <= 1 &&
    (s.shieldWarning === '' ||
      s.shieldWarning === 'ablating' ||
      s.shieldWarning === 'low' ||
      s.shieldWarning === 'depleted') &&
    (s.hullWarning === '' ||
      s.hullWarning === 'hot' ||
      s.hullWarning === 'damaging' ||
      s.hullWarning === 'destroyed') &&
    typeof s.proxy === 'boolean' &&
    (a.bodyId === null
      ? gas === 0 && !s.proxy && !s.convectiveWm2 && !s.shieldKgS && s.shieldWarning !== 'ablating'
      : a.bodyId === sector && !!sector.trim() && a.density > 0)
  )
}

// One instance per flight generation. Observe only after a committed step.
// Both source objects are recycled, including on a cancelled shield trial.
export function entryMonitor(source: EntrySource) {
  let tick = -1,
    sector = '',
    high = 0,
    clearSince = -1,
    next = 0
  let baseline = true
  const state = { pressure: 0, valid: false, alert: '' as Alert | '', suppressed: 0 }
  function reset() {
    baseline = true
    state.valid = false
    state.pressure = 0
    state.alert = ''
  }
  function observe(id: number, body: string, audible: boolean, now: number) {
    state.alert = ''
    if (!Number.isSafeInteger(id) || id < 0 || id < tick) return reset()
    const fresh = id > tick
    tick = id
    if (!audible) return reset()
    if (!fresh) {
      if (body !== sector) reset()
      return
    }
    if (body !== sector) {
      reset()
      sector = body
    }
    try {
      const air = source.sample(),
        shield = source.read()
      if (!valid(air, shield, body) || !shield.integrity || shield.hullWarning === 'destroyed')
        return reset()
      state.valid = true
      state.pressure = air.dynamicPa
      const warning = danger(shield)
      const level = severity[warning]
      // Hysteresis uses the audio clock. Repeated draws, sector changes,
      // unlocking on a hot ship and rapid low/hot crossings cannot retrigger.
      if (baseline) {
        high = level
        clearSince = -1
        baseline = false
      }
      if (!level) {
        if (clearSince < 0) clearSince = now
        if (now - clearSince >= 2) high = 0
      } else {
        clearSince = -1
        if (level > high) {
          high = level
          if (now >= next) {
            state.alert = warning
            next = now + 0.36
          } else state.suppressed++
        }
      }
    } catch {
      reset()
    }
  }
  return { observe, state, reset }
}

// Borrow the owner's device. The caller supplies the accepted ordinal, not
// a camera timestamp. Offline trials can schedule on an explicit audio clock.
export function createEntryLayer(ctx: BaseAudioContext, source: EntrySource, random: Random) {
  const { observe, state, reset } = entryMonitor(source)
  const offline = 'startRendering' in ctx
  const output = ctx.createGain()
  const volume = smooth(output.gain)
  const bound = ctx.createWaveShaper()
  bound.curve = new Float32Array([-0.2, 0, 0.2])
  bound.connect(output).connect(ctx.destination)
  const noise = ctx.createBufferSource()
  const buffer = ctx.createBuffer(1, 32000, 16000)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = random.next() * 2 - 1
  noise.buffer = buffer
  noise.loop = true
  function band(hz: number) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = hz
    const gain = ctx.createGain()
    noise.connect(filter).connect(gain).connect(bound)
    return smooth(gain.gain)
  }
  const panel = band(185),
    stream = band(1600)
  const tone = ctx.createOscillator(),
    pulse = ctx.createGain()
  pulse.gain.value = 0
  tone.connect(pulse).connect(bound)
  tone.start()
  noise.start()
  let disposed = false,
    inside = false,
    until = 0,
    count = 0,
    last: Alert | '' = '',
    body = ''
  function cancel(now: number) {
    if (until <= now) return
    pulse.gain.cancelScheduledValues(now)
    pulse.gain.setTargetAtTime(0, now, 0.004)
    pulse.gain.setValueAtTime(0, now + 0.04)
    tone.frequency.cancelScheduledValues(now)
    until = 0
  }
  function mute(now = ctx.currentTime) {
    reset()
    cancel(now)
    volume(0, now, 0.006)
    panel(0, now, 0.006)
    stream(0, now, 0.006)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    reset()
    until = 0
    ctx.removeEventListener('statechange', interrupt)
    output.disconnect()
    noise.stop()
    tone.stop()
    noise.disconnect()
    tone.disconnect()
    pulse.disconnect()
    bound.disconnect()
  }
  function interrupt() {
    if (ctx.state === 'closed') return dispose()
    if (ctx.state !== 'running') mute()
  }
  if (!offline) ctx.addEventListener('statechange', interrupt)
  return {
    update(tick: number, session: Session, consent = false, now = ctx.currentTime) {
      if (disposed) return
      if (ctx.state === 'closed') return dispose()
      const { flight, settings, view } = session
      if (body !== flight.ship.frameId) {
        mute(now)
        body = flight.ship.frameId
      }
      const level =
        consent && !flight.paused && (offline || ctx.state === 'running')
          ? unit(settings.volume)
          : 0
      observe(tick, flight.ship.frameId, level > 0, now)
      if (!state.valid) return mute(now)
      inside = view === 'cockpit'
      const amount = Math.sqrt(state.pressure / (state.pressure + 8000))
      // Dynamic load drives the exterior rush. The cabin gets structural
      // conduction in a lower band. Neither has an inertial-speed floor.
      panel(inside ? amount * 0.43 : 0, now, 0.024)
      stream(inside ? 0 : amount * 0.24, now, 0.024)
      volume(level, now, 0.008)
      if (!inside) return cancel(now)
      if (!state.alert) return
      last = state.alert
      count++
      until = now
      for (const hz of notes[last]) {
        tone.frequency.setValueAtTime(hz, until)
        pulse.gain.setValueAtTime(0, until)
        pulse.gain.linearRampToValueAtTime(settings.reducedMotion ? 0.09 : 0.23, until + 0.012)
        pulse.gain.linearRampToValueAtTime(0, until + 0.088)
        until += 0.11
        if (settings.reducedMotion) break
      }
    },
    stats: () => ({
      disposed,
      pressurePa: state.pressure,
      valid: state.valid,
      inside,
      last,
      count,
      suppressed: state.suppressed,
      sounding: until > ctx.currentTime,
    }),
    dispose,
  }
}
