import type { AirReading, ShieldReading } from '../core/contracts'
import type { EntrySource } from '../ui/entry'

// Priority increases with severity.
const severity = { '': 0, hot: 1, low: 2, depleted: 3, damaging: 4 }
type Alert = Exclude<keyof typeof severity, ''>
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
