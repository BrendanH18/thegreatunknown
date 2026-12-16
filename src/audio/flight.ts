import type { Controls, Flight, Random, Session } from '../core/contracts'

// The atmosphere co-rotates with the primary. Ship state is inertial and
// parent-relative, so subtract omega cross r before computing q in Pa.
export function pressure({ ship, primary, density }: Flight): number {
  if (!(density > 0) || ship.landed) return 0
  const { pole, spinRate } = primary.body
  const { position: r, velocity: v } = ship
  const x = v.x - spinRate * (pole.y * r.z - pole.z * r.y)
  const y = v.y - spinRate * (pole.z * r.x - pole.x * r.z)
  const z = v.z - spinRate * (pole.x * r.y - pole.y * r.x)
  return 0.5 * density * (x * x + y * y + z * z)
}

export function unit(x: number) {
  return Number.isFinite(x) ? Math.max(0, Math.min(x, 1)) : 0
}

// Track the last destination, avoiding duplicate automation at render rate.
// A finite tail makes fully muted paths reach digital zero.
export function smooth(param: AudioParam, initial = 0) {
  param.value = initial
  let target = initial
  let started = false
  return (value: number, now: number, tau: number) => {
    if (target === value) return
    target = value
    param.cancelScheduledValues(now)
    if (!started) param.setValueAtTime(initial, now)
    started = true
    param.setTargetAtTime(value, now, tau)
    if (!value) param.setValueAtTime(0, now + 9 * tau)
  }
}

export function createFlightSound(ctx: BaseAudioContext, random: Random, output: AudioNode) {
  const hull = ctx.createGain()
  const cabin = smooth(hull.gain)
  hull.connect(output)

  // An independent pair of wideband excitations drives the panel modes,
  // valve and boundary layer. No sample fetches or audio-thread callbacks.
  const noise = ctx.createBufferSource()
  const buffer = ctx.createBuffer(2, 16000 * 6, 16000)
  for (let i = 0; i < 2; i++) {
    const data = buffer.getChannelData(i)
    // C509 measured masking on descent. Trim only the common excitation,
    // leaving the player's master range, music and indicators unchanged.
    for (let j = 0; j < data.length; j++) data[j] = 0.35 * (2 * random.next() - 1)
  }
  noise.buffer = buffer
  noise.loop = true

  function band(hz: number, q: number, gain: number, out: AudioNode) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = q
    const level = ctx.createGain()
    level.gain.value = gain
    noise.connect(filter).connect(level).connect(out)
    return smooth(filter.frequency, hz)
  }

  const engine = ctx.createGain()
  engine.connect(hull)
  const thrust = smooth(engine.gain)
  // Keep the low structural mode central. A shallow pump pulse roughens
  // this band without introducing an exposed pitched oscillator.
  const body = ctx.createGain()
  body.channelCount = 1
  body.channelCountMode = 'explicit'
  body.connect(engine)
  const pump = ctx.createOscillator()
  const speed = smooth(pump.frequency, 21)
  const depth = ctx.createGain()
  depth.gain.value = 0.32
  pump.connect(depth).connect(body.gain)
  pump.start()
  const rumble = band(57, 1.4, 1.72, body)
  band(119, 7, 0.98, engine)
  band(241, 4, 0.34, engine)
  band(510, 0.76, 0.09, engine)

  const wind = ctx.createGain()
  wind.connect(output)
  const rush = smooth(wind.gain)
  const buffeting = band(165, 0.8, 0.56, wind)
  band(1450, 0.95, 0.1, wind)

  // Two narrow panel modes flex under rising load. The pressure knee is
  // a mixing choice shared with the wind, not a structural limit.
  const flex = ctx.createGain()
  flex.gain.value = 0
  flex.connect(hull)
  band(217, 26, 1.25, flex)
  band(363, 19, 0.78, flex)
  let unloaded = false
  let until = 0
  let next = 0
  function relax(now: number) {
    unloaded = false
    if (now >= until) return
    flex.gain.cancelScheduledValues(now)
    flex.gain.setTargetAtTime(0, now, 0.004)
    flex.gain.setValueAtTime(0, now + 0.04)
    until = 0
  }

  const jet = ctx.createStereoPanner()
  jet.connect(hull)
  const pan = smooth(jet.pan)
  const exhaust = ctx.createGain()
  exhaust.connect(jet)
  const hiss = smooth(exhaust.gain)
  band(1060, 0.95, 0.24, exhaust)
  const valve = ctx.createGain()
  valve.connect(jet)
  valve.gain.value = 0
  band(375, 3, 0.64, valve)
  band(2190, 1.4, 0.2, valve)
  noise.start()

  const stats = { pressurePa: 0, throttle: 0, rcs: 0, creaks: 0 }
  const sound = {
    stats,
    mute(now: number) {
      stats.pressurePa = stats.throttle = stats.rcs = 0
      cabin(0, now, 0.006)
      thrust(0, now, 0.006)
      hiss(0, now, 0.006)
      rush(0, now, 0.006)
      relax(now)
      valve.gain.cancelScheduledValues(now)
      valve.gain.setTargetAtTime(0, now, 0.004)
      valve.gain.setValueAtTime(0, now + 0.04)
    },
    update({ flight, view }: Session, now: number) {
      sound.drive(
        flight.controls,
        pressure(flight),
        view === 'cockpit',
        flight.ship.fuel > 0,
        flight.paused,
        now,
      )
    },
    // A return picture already carries the solver's air-relative load.
    // Share the physical voices without manufacturing a live Session.
    drive(
      controls: Readonly<Controls>,
      pressurePa: number,
      inside: boolean,
      powered: boolean,
      paused: boolean,
      now: number,
    ) {
      cabin(inside ? 1 : 0, now, 0.006)
      const { throttle, strafe, lift, surge, yaw, pitch, roll } = controls
      // A003 exposes commands, not individual valve duty cycles.
      const active = inside && powered
      stats.throttle = active ? unit(throttle) : 0
      const power = Math.sqrt(stats.throttle)
      rumble(57 + power * 19, now, 0.09)
      speed(21 + power * 14, now, 0.15)
      thrust(power, now, power ? 0.042 : 0.085)
      const rcs = active ? unit(Math.hypot(strafe, lift, surge, yaw, pitch, roll)) : 0
      if (rcs > 0 && !stats.rcs && !paused) {
        const gain = valve.gain
        gain.cancelScheduledValues(now)
        gain.setValueAtTime(gain.value, now)
        gain.setTargetAtTime(Math.sqrt(rcs), now, 0.002)
        gain.setTargetAtTime(0, now + 0.009, 0.024)
        gain.setValueAtTime(0, now + 0.23)
      }
      stats.rcs = rcs
      if (rcs) pan(unit(0.5 + 0.34 * (strafe - yaw - roll)) * 2 - 1, now, 0.009)
      hiss(Math.sqrt(rcs), now, 0.017)
      stats.pressurePa = pressurePa
      const air = Math.sqrt(unit(stats.pressurePa / (stats.pressurePa + 8000)))
      buffeting(165 + air * (inside ? 180 : 800), now, 0.1)
      rush(air * (inside ? 0.63 : 1), now, air ? 0.08 : 0.006)
      // Require a lighter load in this cabin first. Opening the cockpit
      // or resuming on descent must never replay the sound.
      if (!inside || paused) return relax(now)
      if (!air) relax(now)
      if (pressurePa < 4000) unloaded = true
      if (!unloaded || pressurePa < 8000) return
      unloaded = false
      if (now < next) return
      next = now + 3
      stats.creaks++
      until = now + 0.54
      const gain = flex.gain
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(0, now)
      gain.setTargetAtTime(1, now, 0.028)
      gain.setTargetAtTime(0.08, now + 0.1, 0.025)
      gain.setTargetAtTime(0.6, now + 0.16, 0.014)
      gain.setTargetAtTime(0, now + 0.21, 0.04)
      gain.setValueAtTime(0, until)
    },
    dispose() {
      noise.stop()
      pump.stop()
      noise.disconnect()
      pump.disconnect()
      hull.disconnect()
      wind.disconnect()
    },
  }
  return sound
}
