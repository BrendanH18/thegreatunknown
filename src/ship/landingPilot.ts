import { parkingRadius } from '../autopilot/orbits'
import { accelerationOf, budget, createThruster } from '../autopilot/surfaceThrust'
import type { GravitySource, LandingPilot } from '../core/contracts'
import { approachDriftLimit, driftRequired } from '../core/landing'
import { airSample, evaluateAir } from '../physics/air'
import { inner, norm } from '../physics/vectors'
import { rotate } from './attitude'
import { createLandingAscent } from './landingAscent'

export const descentRequired = 'Use Descend and hover first'
const hoverGap = 8
const nose = { x: 0, y: 0, z: -1 }

function clamp(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, value))
}

/** Budget both stopping distance and time to take over before the hover.
 * Solve distance = speed² / (2 * brake) + reaction * speed. The slope
 * of this profile gives the acceleration needed to follow it. */
function approach(error: number, vertical: number, brake: number) {
  const reaction = 2.25
  const distance = Math.abs(error)
  const duration = Math.sqrt(reaction * reaction + (2 * distance) / brake)
  const speed = (2 * distance) / (duration + reaction)
  const gain = 1 / duration
  return 1.5 * (Math.sign(error) * speed - vertical) - gain * vertical
}

/** One solution for the next accepted tick. Only the caller selects target
 * hold and advances the actual pilot, including during local contact. */
export function createLandingPilot(sources?: readonly GravitySource[]): LandingPilot {
  const thruster = createThruster()
  const { controls, target } = thruster.trial
  const result: ReturnType<LandingPilot['plan']> = {
    controls,
    aim: null,
    message: '',
    outcome: 'flying',
    canTrim: false,
  }
  const ascent = createLandingAscent(sources, thruster, result)
  const axis = { ...nose }
  const air = airSample()
  const stats = { mode: 'manual', throttle: 0, up: 0, drift: 0, outcome: 'flying' }

  function reset() {
    ascent.reset()
    controls.throttle = 0
    result.controls = controls
    result.aim = null
    result.outcome = 'flying'
    result.canTrim = false
    result.message = ''
    stats.mode = 'manual'
    stats.throttle = stats.up = stats.drift = 0
    stats.outcome = 'flying'
  }

  function abort(message: string) {
    ascent.reset()
    result.message = message
    result.aim = null
    result.outcome = 'abort'
    return result
  }

  const plan: LandingPilot['plan'] = (body, ship, ground, demand, raw, level) => {
    const { mode } = demand
    if (mode !== 'ascent') ascent.reset()
    stats.mode = mode
    result.outcome = 'flying'
    result.canTrim = false
    if (mode === 'manual') {
      stats.up = stats.drift = 0
      result.controls = raw
      result.aim = null
      result.message = 'Manual · you have control'
      return result
    }
    const throttle = raw.throttle
    result.controls = controls
    result.aim = target
    controls.throttle = 0
    if (body.id !== ship.frameId || ground.bodyId !== body.id || !ground.eligible)
      return abort('Surface guidance unavailable')
    if (!(ship.fuel > 0)) return abort('Out of propellant')
    if (!(ship.integrity > 0)) return abort('Hull destroyed')

    const { up, eastAxis, northAxis, east, north, gravity, vertical, gap } = ground
    const full = accelerationOf(ship)
    const r = norm(ship.position)
    const tangent2 = Math.max(0, inner(ship.velocity, ship.velocity) - vertical * vertical)
    const load = gravity - tangent2 / r
    rotate(ship.attitude, nose, axis)
    stats.up = inner(axis, up)
    stats.drift = Math.sqrt(east * east + north * north)
    if (!(gravity > 0 && Number.isFinite(load + stats.up + stats.drift + gap + full)))
      return abort('Check surface instruments')
    if (body.atmosphere) evaluateAir(body, ship, ship.dryMass + ship.fuel, air)
    const drag = body.atmosphere ? air.dragRate : 0
    if (mode === 'ascent') {
      ascent.plan(body, ship, ground, level, r, full, stats.up, drag)
      return result
    }
    if (mode !== 'level' && full <= load) return abort('Too heavy to hover')
    if (mode === 'approach' && (stats.drift > approachDriftLimit || gap > 5_000)) {
      if (!body.atmosphere) {
        // Descend refuses moons without a parking orbit. Within local
        // range the pilot can still brake with Rate on those moons.
        const source = sources?.find((s) => s.body.id === body.id)
        if (gap <= 5_000 && source && parkingRadius(source, null) === null)
          return abort(driftRequired)
        return abort(descentRequired)
      }
      return abort(
        gap > 5_000
          ? 'Approach needs a pad gap of 5 km or less'
          : `Approach needs drift of ${approachDriftLimit} m/s or less`,
      )
    }

    let lift = full * throttle
    let eastRate = 0
    let northRate = 0
    if (mode === 'level') {
      controls.throttle = throttle
      result.message = stats.up <= 0 ? 'Level · thrust points down' : 'Level · you control thrust'
    } else if (mode === 'rate') {
      if (!Number.isFinite(demand.east + demand.north + demand.vertical))
        return abort('Check target rates')
      eastRate = clamp(demand.east, 5)
      northRate = clamp(demand.north, 5)
      lift = load + drag * vertical + 1.5 * (clamp(demand.vertical, 10) - vertical)
      result.message = lift <= 0 ? 'Rate · coasting down' : 'Rate · tracking surface speeds'
    } else {
      // Leave extra clearance while braking sideways. At half a gravity
      // of lateral acceleration, drift²/g estimates the stopping distance.
      const floor =
        hoverGap + Math.min(500, (0.2 * stats.drift * stats.drift) / Math.max(0.1, gravity))
      const brake = Math.min(4, 0.6 * (gap > floor ? full - load : gravity))
      lift = load + drag * vertical + approach(floor - gap, vertical, brake)
      const steady =
        Math.abs(gap - hoverGap) < 0.15 &&
        Math.abs(vertical) < 0.08 &&
        stats.drift < 0.08 &&
        stats.up > 0.999 &&
        norm(ship.angularVelocity) < 0.03
      result.outcome = steady ? 'hold' : 'flying'
      if (steady)
        result.message = ground.hazard
          ? 'Hover · use Rate to move sideways'
          : 'Hover · take control to land'
      else
        result.message = stats.drift > 1 ? 'Approach · slowing drift' : 'Approach · aiming for 8 m'
    }

    // A stationary ground point accelerates towards the spin axis. Pay for
    // its north component as well as the radial load, even at zero drift.
    const turn = body.spinRate * body.spinRate * r * inner(body.pole, up)
    const x = 0.4 * (eastRate - east) + drag * eastRate
    const y = 0.4 * (northRate - north) + drag * northRate + turn * inner(body.pole, northAxis)
    const side = Math.sqrt(x * x + y * y)
    const base = Math.max(gravity, lift)
    // Limit tilt near the pads and keep enough vertical authority on heavy worlds.
    const tilt = Math.min(
      mode === 'level' || gap < 3 ? 0.09 : 0.5,
      Math.sqrt(Math.max(0, (full / base) ** 2 - 1)),
    )
    const gain = side > 0 ? Math.min(1 / base, tilt / side) : 0
    thruster.aim(
      ship,
      up.x + gain * (x * eastAxis.x + y * northAxis.x),
      up.y + gain * (x * eastAxis.y + y * northAxis.y),
      up.z + gain * (x * eastAxis.z + y * northAxis.z),
    )
    // Compensate only for the vertical projection that exists now. The
    // pilot needs time and propellant to turn an inverted ship upright.
    if (mode !== 'level') {
      if (stats.up < 0.7) result.message = 'Turning upright · thrust off'
      else {
        const available = full * stats.up
        controls.throttle = Math.max(0, Math.min(1, lift / available))
        // Rate and local Approach both own vertical thrust. Coasting and
        // braking are transient commands, never a pilot's throttle setting.
        result.canTrim = true
        if (vertical < -1 && vertical * vertical > 2 * gap * (available - load))
          result.message = 'Impact risk · little room to brake'
        else if (budget(ship, level) < 15 * load) result.message = 'Low fuel · under 15 s of hover'
      }
    }
    return result
  }

  return {
    plan,
    reset,
    stats() {
      stats.throttle = result.controls.throttle
      stats.outcome = result.outcome
      return stats
    },
  }
}
