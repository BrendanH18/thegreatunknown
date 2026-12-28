import { farSide, floorRadius } from '../autopilot/orbits'
import type { Flight, MissionScene, OrbitReading } from '../core/contracts'
import { baselineDegrees, bearingSteps } from '../core/missions'
import { bearingPlan } from '../physics/bearingPlan'
import { inner, norm } from '../physics/vectors'
import { ascentGoal } from '../ship/landingAscent'
import { canCoastForReading, separation } from './missionOrbit'

/** A short survey arc can fit where To orbit has no room for a parking orbit. */
export function needsSurveyTurn(flight: Flight) {
  const { primary } = flight
  const { body } = primary
  const floor = floorRadius(body, null)
  return !body.atmosphere && ascentGoal(body, floor, farSide(flight, primary)) < floor + 5000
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

// At 100× the last four kilometres of a missed turn can take less than
// half a second. Keep the manual recovery within reach, just as we slow
// before a burn. An armed burn and a clear orbit keep their own clocks.
export function surveyWarpLimit(flight: Flight, first: OrbitReading) {
  const { ship, primary, orbit } = flight
  if (
    first.bodyId !== primary.body.id ||
    flight.nodes.length ||
    flight.station?.selected ||
    !needsSurveyTurn(flight) ||
    canCoastForReading(flight)
  )
    return Infinity
  if (inner(ship.position, ship.velocity) <= 0) {
    if ((flight.clearance ?? flight.altitude) <= approachHeight) return 1
  } else if ((orbit.apoapsis ?? Infinity) >= primary.soi) {
    // On Deimos the ship can leave the moon before ever falling back.
    return 1
  }
  return 100
}

const landing = 'At a clear hover choose Rate → Settle −0.5.'

/** A vertical pass can earn the first reading, but coasting on it can
 * carry the pilot into the ground or out of a small moon's reach. */
export function turnAdvice({ flight, landingOpen }: MissionScene, first: OrbitReading) {
  if (canCoastForReading(flight) || separation(flight, first) >= baselineDegrees) return
  const { ship, nodes, primary, altitude, controls } = flight
  if (nodes.length)
    return {
      detail: bearingSteps.review,
      hint: 'Check that your burn keeps the path clear of the ground. After the turn watch the angle, then Scan at 1×.',
    }
  // Keep the ordinary Launch → To orbit instructions on larger worlds.
  if (!needsSurveyTurn(flight)) return
  const top = flight.reliefBound ?? 0
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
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
  const gap = flight.clearance ?? altitude
  if (primary.soi - primary.body.radius - top < 5000 && up > 0)
    return {
      detail: bearingSteps.brake,
      hint:
        'If still upright after Launch, hold Back until Up changes to Down. Release, then choose Auto → Approach. ' +
        landing,
    }
  if (up > 0 && (flight.orbit.apoapsis ?? Infinity) >= primary.soi)
    return {
      detail: bearingSteps.escape,
      hint: 'Stay at 1×. The ship may leave this moon before turning back. Check the path in Orbit and plan a braking burn if fuel allows. Your first reading stays on record.',
    }
  if (
    gap > 0 &&
    gap <= approachHeight &&
    (up <= 0 || (flight.orbit.apoapsis ?? Infinity) < primary.body.radius + approachHeight)
  )
    return {
      detail: landingOpen ? bearingSteps.approach : bearingSteps.land,
      hint: 'Land with Auto → Approach. ' + landing + ' Your first reading stays on record.',
    }
  return {
    detail: bearingSteps.prepare,
    hint:
      'Time warp slows to 1× on final descent. Below 4.5 km Pad gap, use Auto → Approach. ' +
      landing +
      ' Your first reading stays on record.',
  }
}
