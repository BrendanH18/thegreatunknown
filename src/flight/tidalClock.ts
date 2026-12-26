import type { ShieldState, Ship } from '../core/contracts'
import { numericalFlight } from '../physics/numericalFlight'
import { createPilot } from '../ship'
import { createTicks, warpRates } from './ticks'

interface Options {
  ship: Ship
  time: number
  engineLevel: number
  thermal?: ShieldState
  numerical?: boolean
}

const validLevel = (level: number) => Number.isInteger(level) && level >= 0 && level <= 3

/** Private replacement for play.ts construction in the Sol experiment.
 * Send warpMessage() after a request instead of the stock Kepler notice.
 * Use ticks.stats().warpDrops for automatic stops. The chart still owns
 * every edit, forecast and ignition, never the perturbed flight stepper. */
export function createTidalClock({ ship, time, engineLevel, thermal, numerical = false }: Options) {
  if (
    typeof numerical !== 'boolean' ||
    !validLevel(engineLevel) ||
    !Number.isFinite(time) ||
    (numerical && Math.abs(time) > 1e10)
  )
    throw RangeError('Invalid flight clock')
  const flight = numericalFlight(numerical)
  const pilot = createPilot()
  function start() {
    try {
      return createTicks(
        ship,
        time,
        flight.dynamics,
        flight.preview,
        pilot,
        engineLevel,
        flight.beginPrediction,
        thermal,
      )
    } catch (error) {
      pilot.dispose()
      flight.preview.dispose()
      flight.dynamics.dispose()
      throw error
    }
  }
  const ticks = start()
  const { nav, planning, warp, tick, refresh, dispose } = ticks
  let requested = 1,
    selected = 1,
    accepted = 0,
    wall = 0,
    rails = false,
    failed = false,
    closed = false
  let transition = 'initial'
  let drop = ''
  let message = ''
  const forecast = 'Kepler estimate · instant burns · no drag or tides'
  function request(rate: number) {
    if (closed || failed) throw Error('Inactive flight clock')
    requested = rate
    const now = ticks.current().time
    const margin = planning.coastLeft(now)
    const valid = warpRates.some((x) => x === rate)
    const chosen = valid && rate > 1 && margin > 0 ? flight.rate(ship, now, rate, margin) : rate
    if (!valid || (numerical && nav.paused) || !warp(chosen)) {
      message =
        'Warp refused · ' +
        (!valid
          ? 'unknown rate'
          : ticks.destroyed || ticks.contact
            ? 'flight stopped'
            : nav.paused
              ? 'paused'
              : ticks.inGas()
                ? 'atmosphere'
                : margin <= 0
                  ? 'approaching burn'
                  : ship.hold === 'manual' || ship.hold === 'damp'
                    ? 'hull too hot'
                    : 'attitude control')
      return false
    }
    message =
      chosen !== rate
        ? rate + '× requested · limited to ' + chosen + '× for numerical flight'
        : chosen + '× · ' + (numerical ? 'perturbed flight' : 'standard flight')
    return true
  }
  function step(seconds: number, level: number, shield = 0) {
    if (closed || failed) throw Error('Inactive flight clock')
    if (nav.paused) return
    const rate = nav.warp
    const from = ship.frameId
    if (numerical) {
      if (!(seconds > 0 && seconds <= 1 / 60) || level !== engineLevel || !validLevel(shield))
        throw RangeError('Invalid clock interval or upgrade')
      const now = ticks.current().time
      const margin = planning.coastLeft(now)
      // A live rate is a selection, never an instruction to reapply the
      // last request. A burn stop or manual takeover must stay at 1×.
      if (rate > 1 && margin > 0 && flight.rate(ship, now, rate, margin) !== rate)
        throw RangeError('Unapproved numerical rate')
      if (Math.abs(now + seconds * rate) > 1e10 || now + seconds <= now)
        throw RangeError('Outside numerical epoch')
    }
    // One transaction. The root handles powered flight, the remaining
    // burn margin, air, hull bisection, frame changes and partial replay.
    try {
      tick(seconds, level, shield)
    } catch (error) {
      // createTicks cancels the staged plan and shield. A post-solve
      // rejection can also have moved the stepper's private boundary
      // history. Never resume that history as though it were accepted.
      failed = numerical
      throw error
    }
    const result = ticks.stats()
    selected = rate
    accepted = result.accepted
    wall = seconds
    rails = flight.trialRails()
    if (result.reason !== 'normal' || nav.warp !== rate) transition = result.reason
    if (nav.warp !== rate) {
      const reason =
        ship.frameId !== from && !ticks.destroyed && !ticks.contact
          ? 'primary changed to ' + ticks.current().primary.body.name
          : transition
      drop = 'Back to ' + nav.warp + '× · ' + reason
    }
  }
  function upgrade(level: number) {
    if (closed || failed || !validLevel(level)) throw RangeError('Invalid engine upgrade')
    refresh(level)
    engineLevel = level
  }
  function status() {
    return {
      numerical,
      failed,
      requested,
      selected,
      rate: nav.warp,
      paused: nav.paused,
      accepted,
      effective: wall ? accepted / wall : 0,
      rails,
      transition,
      forecast,
      engineLevel,
    }
  }
  function close() {
    if (closed) return
    closed = true
    dispose()
  }
  Object.assign(ticks, { warp: request, tick: step, refresh: upgrade, dispose: close })
  return {
    ticks,
    presentation: flight.dynamics.presentation,
    status,
    warpMessage: () => message,
    dropMessage: () => drop,
    stats: flight.dynamics.stats,
    pilotStats: pilot.stats,
    previewStats: flight.preview.stats,
  }
}
