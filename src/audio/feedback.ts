import type { CockpitAudio, Flight, Session } from '../core/contracts'
import { createIndicators, type Cooldowns, type Signal } from './indicators'
import { createCues } from './score'

type Cue = Parameters<CockpitAudio['cue']>[0]

// A near, descending, surface-crossing conic. The instruments show altitude
// and periapsis relative to this sphere. No local relief prediction here.
function approaching({ primary, orbit, altitude, ship }: Flight) {
  const { kind, radius } = primary.body
  if (ship.landed || altitude > 1000 || !(orbit.periapsis <= radius)) return false
  if (
    kind !== 'rocky' &&
    kind !== 'ice' &&
    kind !== 'ocean' &&
    kind !== 'desert' &&
    kind !== 'volcanic' &&
    kind !== 'lava'
  )
    return false
  const { position: p, velocity: v } = ship
  return p.x * v.x + p.y * v.y + p.z * v.z < -(radius + altitude)
}

export function createFeedback(
  ctx: BaseAudioContext,
  output: AudioNode,
  cooldowns: Cooldowns,
  duck?: (cue: Cue) => void,
) {
  const bank = createIndicators(ctx, output, output, cooldowns)
  const travel = createCues(ctx, output)
  const mode = { cockpit: false, ui: true, reduced: false, muted: true, paused: false }
  let firing = false
  let hot = false
  let low = false
  let near = false
  let guided = false
  let pending = false
  let confirmedUntil = 0
  let played = 0
  let skipped = 0
  let last = ''

  function signal(key: Signal, event: Cue = 'alert') {
    if (!bank.play(key)) return
    last = key
    duck?.(event)
    if (event === 'select') confirmedUntil = ctx.currentTime + 0.09
  }

  return {
    mute() {
      mode.muted = true
      pending = false
      bank.update(mode)
      travel.mute(ctx.currentTime)
    },
    update({ flight, settings, view, planner, autopilot }: Session) {
      const baseline = mode.muted
      mode.muted = false
      mode.cockpit = view === 'cockpit'
      if (settings.reducedMotion && !mode.reduced) travel.mute(ctx.currentTime)
      mode.reduced = settings.reducedMotion
      bank.update(mode)
      const { ship, controls, altitude } = flight
      const thrust = ship.fuel > 0 && controls.throttle > 0
      const active = !!planner?.guidance || !!autopilot?.engaged
      // Dispatch precedes presentation. Only a generic alert paired with
      // guidance ending can mean an abort. Never parse translated log text.
      if (pending) signal(!active && mode.cockpit ? 'abort' : 'invalid')
      pending = false
      guided = active
      const reserve = ship.fuel <= (low ? 550 : 500)
      const heat = ship.heat >= (hot ? 0.7 : 0.75)
      const terrain = near ? !ship.landed && altitude < 1200 : approaching(flight)
      // Establish history on unlock and recovery. Keep tracking outside so
      // changing view or holding a condition past cooldown cannot replay it.
      if (!baseline && mode.cockpit) {
        if (thrust && !firing) signal('ignition')
        if (reserve && !low) signal('fuel')
        if (heat && !hot) signal('thermal')
        if (terrain && !near) signal('terrain')
      }
      firing = thrust
      low = reserve
      hot = heat
      near = terrain
    },
    cue(event: Cue) {
      if (mode.muted) return
      if (event === 'alert' && guided) {
        if (pending) skipped++
        pending = true
      } else if (event === 'alert') signal('invalid')
      else if (event === 'select') signal('confirm', event)
      else if (event === 'discovery') signal('discovery', event)
      else {
        const now = ctx.currentTime
        if (now < (cooldowns.get(event) ?? 0)) {
          skipped++
          return
        }
        cooldowns.set(event, now + (event === 'scan' ? 0.6 : 1.5))
        if (!mode.reduced && now >= confirmedUntil && travel.cue(event, now)) {
          played++
          last = event
          duck?.(event)
        } else {
          skipped++
          if (event === 'jump') duck?.('jump') // Preserve the musical transition.
        }
      }
    },
    stats() {
      const { voices, played: admitted, suppressed } = bank.stats()
      return {
        cueVoices: voices + travel.voices(),
        cues: admitted + played,
        suppressed: suppressed + skipped,
        last,
      }
    },
    dispose() {
      bank.dispose()
      travel.dispose()
    },
  }
}
