import { relativeState } from '../core'
import type { Dynamics, Orbit, OrbitStepper, State } from '../core/contracts'
import { solarSystem } from '../universe/sol'
import { describe } from './conics'
import { createEphemeris } from './ephemeris'
import { empty, length } from './integration'
import { createForecast } from './prediction'

const tick = 1 / 60
const fallback = 10000
const maxDistance = 0.01
const maxSpeed = 0.0001
const rates = [1, 2, 5, 10, 100, 1000, fallback, 100000]

function sinhc(x: number) {
  return x === 0 ? 1 : Math.sinh(x) / x
}

/** C1504. Private Sol trial, with the current mean spheres. Inspect before
 * setting warp, then pass dynamics and beginPrediction to the usual ticks.
 * Use an ordinary independent stepper for replay, never reassess a fraction. */
export function createTidalWarp(mode: 'numerical' | 'screened' = 'numerical') {
  if (mode !== 'numerical' && mode !== 'screened') throw new RangeError('Unknown tidal policy')
  const system = solarSystem()
  const { dynamics: live, beginPrediction } = createForecast(system, { height: () => 0 })
  const tree = createEphemeris(system)
  const paths = tree.sources.map((source) => {
    let speed = 0
    let b = source.body
    // An upper bound on the speed of this centre in the star frame at
    // ANY epoch. Shared ancestry counted twice only enlarges the envelope.
    while (b.orbit) {
      const parent = tree.sources.find((s) => s.body.id === b.parentId)!.body
      speed += Math.sqrt(((b.mu + parent.mu) * (1 + b.orbit.eccentricity)) / b.orbit.periapsis)
      b = parent
    }
    const top = source.body.radius + (source.body.atmosphere?.top ?? 0)
    return { source, speed, top }
  })
  const byId = new Map(paths.map((p) => [p.source.body.id, p]))
  const orbit: Orbit = { periapsis: 0, apoapsis: null, period: null, energy: 0, eccentricity: 0 }
  const offset = empty()
  let disposed = false,
    vetoes = 0,
    refused = 0
  let metres = Infinity,
    metresPerSecond = Infinity

  function screen(state: State, id: string, time: number, h: number) {
    metres = metresPerSecond = Infinity
    const primary = byId.get(id)
    if (
      !primary ||
      disposed ||
      !Number.isFinite(time) ||
      !(h > 0 && time + h > time) ||
      !Number.isFinite(length(state.position) + length(state.velocity))
    )
      throw new RangeError('Invalid tidal trial')
    if (Math.abs(time) > 1e10 || !(length(state.position) > 0))
      throw new RangeError('Outside tidal experiment')
    const { body, frame, soi } = primary.source
    try {
      describe(state, body.mu, orbit)
    } catch (error) {
      // Radial states have no regular orbital elements.
      if (error instanceof RangeError) return 'geometry'
      throw error
    }
    if (orbit.apoapsis === null || orbit.eccentricity > 0.9) return 'geometry'
    // Pad the analytic apsides and centre separations. Compare trajectories
    // from the same initial state until error first reaches the tube width.
    const q = orbit.periapsis * 0.999999
    const Q = orbit.apoapsis * 1.000001
    const width = q / 8
    const outer = Q + width
    const L = (2 * body.mu) / (q - width) ** 3
    let forcing = 0
    tree.sample(time)
    for (let i = 0; i < paths.length; i++) {
      const other = paths[i]!
      if (other === primary) continue
      const s = other.source
      relativeState(s.frame, frame, offset)
      const separation =
        length(offset.position) * 0.999999 - (other.speed + primary.speed) * h * 1.000001 - outer
      // Clear every moving surface, gas shell and competing ownership or
      // warning sphere for the whole tube. A parent SOI cannot take priority.
      const guard = s.soi <= soi ? 1.25 * Math.max(s.soi, other.top) : other.top
      if (!(separation > guard + 1)) return 'encounter'
      // The direct minus indirect acceleration is a field difference along
      // a segment of length <= outer. The Jacobian norm is 2 GM / d³.
      forcing += (2 * s.body.mu * outer) / separation ** 3
    }
    // |delta a| <= L |delta x| + forcing, zero initial differences.
    // Integrate the scalar comparison equation. The bounds increase with h.
    const z = Math.sqrt(L) * h
    const position = 0.5 * forcing * (h * sinhc(z / 2)) ** 2
    const velocity = forcing * h * sinhc(z)
    if (!(position < width && Number.isFinite(velocity))) return 'unresolved'
    metres = position
    metresPerSecond = velocity
    if (q - position <= primary.top + 1 || Q + position >= soi - 1) return 'boundary'
    return position <= maxDistance && velocity <= maxSpeed ? 'eligible' : 'tide'
  }

  // Borrowed until the next decision. Bounds refer to the requested coast
  // from this state, even on veto. Reassess the reduced interval at advance.
  const decision = {
    requested: 0,
    seconds: 0,
    metres,
    metresPerSecond,
    reason: 'eligible' as ReturnType<typeof screen>,
    rate: 1,
    offerRails: false,
  }
  function decide(state: State, id: string, time: number, rate: number, coastLeft = Infinity) {
    if (!rates.includes(rate) || typeof coastLeft !== 'number' || !(coastLeft > 0))
      throw new RangeError('Invalid tidal coast')
    const seconds = Math.min(rate * tick, coastLeft)
    const reason = screen(state, id, time, seconds)
    decision.requested = seconds
    decision.metres = metres
    decision.metresPerSecond = metresPerSecond
    decision.reason = reason
    decision.rate = mode === 'screened' && reason === 'eligible' ? rate : Math.min(rate, fallback)
    decision.seconds = Math.min(decision.rate * tick, coastLeft)
    // Mirror the flight root's coast gate. C1304 still owns the final flag.
    decision.offerRails =
      mode === 'screened' &&
      decision.rate >= 1000 &&
      (decision.seconds === seconds
        ? reason === 'eligible'
        : screen(state, id, time, decision.seconds) === 'eligible')
    return decision as Readonly<typeof decision>
  }

  const advance: OrbitStepper['advance'] = (
    state,
    id,
    force,
    time,
    seconds,
    allow,
    result,
    air,
  ) => {
    if (
      disposed ||
      typeof allow !== 'boolean' ||
      !Number.isFinite(seconds) ||
      !Number.isFinite(time) ||
      Math.abs(time) > 1e10 ||
      !(time + seconds > time) ||
      !(seconds > 0 && seconds <= 100000 * tick) ||
      (force.active && seconds > tick)
    )
      throw new RangeError('Invalid tidal interval')
    // The planner can shorten a tick for ignition. Recheck the actual
    // request without touching the flight ephemeris or its warning history.
    const rails =
      mode === 'screened' &&
      allow &&
      !force.active &&
      screen(state, id, time, seconds) === 'eligible'
    if (!rails && seconds > fallback * tick) {
      refused++
      throw new RangeError('Select at most 10000x before a numerical coast')
    }
    if (allow && !rails) vetoes++
    // Exactly one chronological call. C1304 alone owns retries, events,
    // accepted seconds, transforms, gas sampling and the replay flag.
    live.advance(state, id, force, time, seconds, rails, result, air)
  }
  const dynamics: Dynamics = {
    ...live,
    advance,
    stats: () => ({ ...live.stats(), tidalMode: mode, vetoes, refused }),
    dispose() {
      if (!disposed) live.dispose()
      disposed = true
    },
  }
  return { decide, dynamics, beginPrediction }
}
