import { farSide, floorRadius } from '../autopilot/orbits'
import type { Flight, MissionScene, OrbitReading } from '../core/contracts'
import { baselineDegrees, bearingSteps, surveyApproachDrift } from '../core/missions'
import { bearingPlan } from '../physics/bearingPlan'
import { inner, norm } from '../physics/vectors'
import { ascentGoal } from '../ship/landingAscent'
import { canCoastForReading, groundDrift, inOrbit, separation } from './missionOrbit'

/** A short survey arc can fit where To orbit has no room for a parking orbit. */
export function needsSurveyTurn(flight: Flight) {
  const { primary } = flight
  const { body } = primary
  const floor = floorRadius(body, null)
  return !body.atmosphere && ascentGoal(body, floor, farSide(flight, primary)) < floor + 5000
}

/** What to do on the way up where To orbit has no room. */
export function orbitStep(flight: Flight) {
  const { ship, nodes, controls } = flight
  if (nodes.length) return bearingSteps.review
  if (controls.throttle) return 'Cut thrust → Orbit'
  if (bearingPlan(flight)) return bearingSteps.plan
  if ((flight.orbit.apoapsis ?? Infinity) >= flight.primary.soi) return 'Orbit · Plan a bound path'
  return inner(ship.position, ship.velocity) > 0
    ? 'Orbit · Plan a sideways burn at Ap'
    : 'Landing → Level · Climb again'
}

export function surveyCourse(flight: Flight, first: OrbitReading) {
  if (
    first.bodyId === flight.primary.body.id &&
    separation(flight, first) < baselineDegrees &&
    needsSurveyTurn(flight)
  )
    return bearingPlan(flight)
}

const approachHeight = 4500

function clearDeparture({ orbit, primary, reliefBound }: Flight) {
  return (
    (orbit.apoapsis ?? Infinity) >= primary.soi &&
    orbit.periapsis > primary.body.radius + (reliefBound ?? 0)
  )
}

// At 100× the last four kilometres of a missed turn can take less than
// half a second. Keep the manual recovery within reach, just as we slow
// before a burn. Leave a clear flyby alone even just before periapsis.
export function surveyWarpLimit(flight: Flight, first: OrbitReading) {
  const { ship, primary, orbit } = flight
  if (
    first.bodyId !== primary.body.id ||
    flight.nodes.length ||
    flight.station?.selected ||
    !needsSurveyTurn(flight) ||
    canCoastForReading(flight) ||
    clearDeparture(flight)
  )
    return Infinity
  if (inner(ship.position, ship.velocity) <= 0) {
    if ((flight.clearance ?? flight.altitude) <= approachHeight) return 1
  } else if ((orbit.apoapsis ?? Infinity) >= primary.soi) {
    // A vertical climb can still leave the moon. Pause fast coasting
    // once for the braking cue, then let the pilot continue outbound.
    return 'escape'
  }
  return 100
}

const landing = 'At a clear hover choose Rate → Settle −0.5.'
const slowDown = `If Drift is above ${surveyApproachDrift} m/s, choose Rate → Zero rates. Drift can rise at first. Braking can take many minutes even at Pace 4×. Wait for ${surveyApproachDrift} m/s or less before Auto → Approach.`
const saved = ' Your first reading stays on record.'

const scanWhileBraking =
  ' The angle is wide enough. Once Rate holds height above the mean surface, close the panel, target this world and Scan at 1×. Rate stays on.'

function recovery({ landingOpen, zeroRates }: MissionScene, drift: number, wide: boolean) {
  if (drift > surveyApproachDrift)
    return {
      detail: zeroRates
        ? bearingSteps.slowing
        : landingOpen
          ? bearingSteps.zero
          : bearingSteps.slow,
      hint: 'Open Landing controls. ' + slowDown + (wide ? scanWhileBraking : '') + saved,
    }
  return {
    detail: landingOpen ? bearingSteps.approach : bearingSteps.land,
    hint: 'Land with Auto → Approach. ' + landing + saved,
  }
}

/** A vertical pass can earn the first reading, but coasting on it can
 * carry the pilot into the ground or out of a small moon's reach. */
export function turnAdvice(scene: MissionScene, first: OrbitReading) {
  const { flight, landingOpen, zeroRates, approaching } = scene
  const { ship, nodes, primary, altitude, controls } = flight
  // Rate can briefly be coasting without giving up control. Closing
  // the deck leaves it free to brake again and spoil a clear orbit.
  if (zeroRates && !nodes.length && inOrbit(flight) && needsSurveyTurn(flight))
    return {
      detail: landingOpen ? bearingSteps.coastFree : 'Landing controls → ' + bearingSteps.coastFree,
      hint: 'In Landing controls, choose Cut to stop Rate. Close the panel and coast to the next reading.',
    }
  if (canCoastForReading(flight)) return
  const wide = separation(flight, first) >= baselineDegrees
  if (wide && nodes.length) return
  if (nodes.length)
    return {
      detail: bearingSteps.review,
      hint: 'Check that your burn keeps the path clear of the ground. After the turn watch the angle, then Scan at 1×.',
    }
  // Keep the ordinary Launch → To orbit instructions on larger worlds.
  if (!needsSurveyTurn(flight)) return
  const top = flight.reliefBound ?? 0
  const gap = flight.clearance ?? altitude
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  const leavingClear = clearDeparture(flight)
  // The turn can pass 45° during a long stop. Keep the recovery in
  // sight through that crossing and through tiny positive Up readings
  // while Rate holds height. A clear orbit or settled hover can scan.
  if (ship.fuel && gap > 0 && !leavingClear && !inOrbit(flight)) {
    const drift = groundDrift(flight, up)
    // An early assist can arrest the descent above Approach's range.
    // Small vertical corrections here are not the start of a new launch.
    if (
      zeroRates &&
      !wide &&
      gap > approachHeight &&
      Math.abs(up) < 1 &&
      (flight.orbit.apoapsis ?? Infinity) < primary.soi
    )
      return {
        detail: landingOpen ? bearingSteps.coastDown : bearingSteps.coastFromFlight,
        hint: 'Choose Cut in Landing controls. Coast down to 4.5 km Pad gap. ' + slowDown + saved,
      }
    if (approaching && (!wide || gap > 40 || drift >= 0.5))
      return {
        detail: bearingSteps.approaching,
        hint: 'Let Approach reach a low hover. ' + landing + saved,
      }
    if (
      gap <= approachHeight &&
      (zeroRates || up <= 0) &&
      (!wide || drift > surveyApproachDrift || (zeroRates && drift >= 0.5))
    )
      return recovery(scene, drift, wide)
  }
  if (wide) return
  // A fresh launch after landing owns the instructions up to here.
  if (up > 0 && altitude <= top) return
  if (controls.throttle && up > 0 && altitude > top)
    return {
      detail: 'Cut thrust → Orbit',
      hint: 'Cut thrust while rising and close the landing panel. Check Maps → Orbit for a survey course.',
    }
  if (surveyCourse(flight, first))
    return {
      detail: landingOpen ? 'Close panel → Maps → Orbit' : bearingSteps.plan,
      hint: 'While rising, open Maps → Orbit → Survey course. Fill draft → Add burn. Review the path and execute the burn. After the turn, watch for terrain and Scan at 1× from 45°.',
    }
  if (!ship.fuel)
    return {
      detail: 'Out of fuel · Check saved flights',
      hint: 'Check Flights → New & saved flights for an earlier checkpoint.',
    }
  if (!leavingClear && primary.soi - primary.body.radius - top < 5000 && up > 0)
    return {
      detail: bearingSteps.brake,
      hint:
        'If still upright after Launch, hold Back until Up changes to Down. Release, then choose Auto → Approach. ' +
        landing,
    }
  if (leavingClear || (up > 0 && (flight.orbit.apoapsis ?? Infinity) >= primary.soi))
    return {
      detail: bearingSteps.escape,
      hint: 'Check the path in Orbit. To stay near this moon, return to 1× and plan a braking burn if fuel allows. Your first reading stays on record.',
    }
  if (
    gap > 0 &&
    gap <= approachHeight &&
    (up <= 0 || (flight.orbit.apoapsis ?? Infinity) < primary.body.radius + approachHeight)
  )
    return recovery(scene, groundDrift(flight, up), wide)
  return {
    detail: bearingSteps.prepare,
    hint:
      'Time warp slows to 1× on final descent. Below 4.5 km Pad gap, open Landing controls. ' +
      slowDown +
      ' ' +
      landing +
      saved,
  }
}
