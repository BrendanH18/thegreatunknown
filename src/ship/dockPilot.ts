import type { DockPilot } from '../core/contracts'
import { collarOffset, stationFenderBack, stationFenderRadius } from '../core/ports'
import { rotate } from './attitude'

// Match the pilot's 1,500 N translation jets. The pilot alone applies
// thrust, including the rotation during each tick and any fuel cutoff.
const jet = 1500
const waitGap = 0.4
const backAway = 30
const rearGap = stationFenderBack - collarOffset
const bypassRadius = stationFenderRadius + 22
// At this cross-track distance a straight retrograde burn misses the
// station and its arrays even with modest steering or orbital drift.
const clearRadius = 125

// Leave a quarter of the available acceleration for corrections. Solve
// distance = speed² / (2 * brake) + 3 s * speed, giving a soft stop at
// the end of the braking curve. Return speed / distance even at zero.
function rateGain(distance: number, full: number) {
  const brake = 0.75 * full
  const margin = 3 * brake
  return (2 * brake) / (Math.sqrt(margin * margin + 2 * brake * distance) + margin)
}

export function createDockPilot(): DockPilot {
  const controls = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
  const aim = { x: 0, y: 0, z: 0 }
  const force = { ...aim }
  const result: ReturnType<DockPilot['plan']> = { controls, aim: null, clear: false, message: '' }
  const stats = { mode: 'manual', aligning: false, jets: 0, stoppingDistance: 0 }
  let retreatGap: number | null = null

  function idle(message: string) {
    result.aim = null
    result.clear = false
    result.message = message
    controls.strafe = controls.lift = controls.surge = 0
    stats.aligning = false
    stats.jets = stats.stoppingDistance = 0
    retreatGap = null
    return result
  }

  function reset() {
    stats.mode = 'manual'
    idle('')
  }

  const plan: DockPilot['plan'] = (ship, port, reading, mode, input, align) => {
    stats.mode = mode
    result.clear = false
    if (!(ship.fuel > 0)) return idle('Out of propellant')
    if (ship.landed || !(ship.integrity > 0)) return idle('Docking needs a ship in flight')
    if (mode !== 'retreat') retreatGap = null
    const { right, up, out } = port
    const { gap, offset, closing, across, vertical, drift } = reading
    const full = jet / (ship.dryMass + ship.fuel)
    stats.stoppingDistance = Math.max(0, closing) ** 2 / (2 * full)
    const behind = gap < rearGap / 2
    const late = gap >= -1 && closing > 0.05 && stats.stoppingDistance > gap

    stats.aligning = mode === 'approach' || align
    aim.x = -out.x
    aim.y = -out.y
    aim.z = -out.z
    result.aim = stats.aligning ? aim : null

    // Translation always uses the port axes, even during the opening
    // turn. With no manual demand the pilot can align and coast freely.
    let x = input.right
    let y = input.up
    let z = -input.forward
    if (mode === 'manual') {
      result.message = 'Manual · release to coast'
      if (gap >= 0 && closing > 0.2 && gap < stats.stoppingDistance + 3 * closing + 2)
        result.message = 'Brake now · slow for the collar'
      if (late) result.message = 'Too fast · brake now'
    } else {
      let lateral = 0
      let passRight = 0,
        passUp = 0
      let outward = 0
      const stopped = Math.abs(closing) < 0.01 && drift < 0.01
      if (mode === 'approach') {
        if (gap < 0 && (behind || offset >= stationFenderRadius)) {
          // Match axial motion first when we are behind the hull. Fly
          // around the nearer edge, then pass the arrays before centring.
          // On the centreline use the port's right-hand side.
          const sideError = Math.max(0, bypassRadius - offset)
          const sideSpeed = sideError * rateGain(sideError, full)
          passRight = offset < 1 ? sideSpeed : (reading.right * sideSpeed) / offset
          passUp = offset < 1 ? 0 : (reading.up * sideSpeed) / offset
          const axialError = offset < bypassRadius - 5 ? Math.min(0, rearGap - 10 - gap) : 15 - gap
          outward = axialError * rateGain(Math.abs(axialError), full)
          result.message =
            sideError > 5 ? 'Moving clear of the arrays' : 'Passing the station · hold for approach'
        } else {
          // Back clear before crossing the face of the port. Gradually
          // lower the waiting point as cross-track error and drift fall.
          if (gap >= 0) lateral = rateGain(offset, full)
          const clearance = Math.min(15, Math.max(0, offset - 0.5) + drift ** 2 / (2 * full))
          const turning = reading.angle > 5 || reading.spin > 0.9
          const error = Math.max(turning ? 4 : 0, waitGap + clearance) - gap
          outward = error * rateGain(Math.abs(error), full)
          // A pilot may engage Approach from inside the envelope. Trim to
          // the wait point without commanding a speed that disables Capture.
          if (reading.ready) {
            outward = Math.min(outward, 0.06)
            if (offset > 0) lateral = Math.min(lateral, 0.14 / offset)
          }
          result.message =
            turning || clearance > 0.1 ? 'Approach · lining up' : 'Approach · closing'
        }
      } else if (mode === 'clear') {
        // Match closing speed, open a gap on this side of the hull and
        // slide away from the centreline. Never aim back through an array
        // or pull a ship already outside the lane back towards the port.
        const sideError = Math.max(0, clearRadius - offset)
        const speed = sideError * rateGain(sideError, full)
        passRight = offset < 1 ? speed : (reading.right / offset) * speed
        passUp = offset < 1 ? 0 : (reading.up / offset) * speed
        const axialError = behind ? Math.min(0, rearGap - 20 - gap) : Math.max(0, 20 - gap)
        outward = axialError * rateGain(Math.abs(axialError), full)
        result.clear = stopped && sideError < 0.1 && Math.abs(axialError) < 0.1
        result.message = result.clear
          ? 'Clear of arrays · speed matched'
          : 'Moving clear · braking past the arrays'
      } else if (mode === 'retreat') {
        // Latch once per retreat. If already moving away fast, brake
        // beyond the mark instead of commanding a return to the lip.
        retreatGap ??= behind ? Math.min(rearGap, gap) - backAway : Math.max(0, gap) + backAway
        const error = retreatGap < 0 ? Math.min(0, retreatGap - gap) : Math.max(0, retreatGap - gap)
        outward = error * rateGain(Math.abs(error), full)
        result.message = stopped && Math.abs(error) < 0.1 ? 'Clear · speed matched' : 'Backing away'
      } else {
        result.message = stopped ? 'Port speed matched' : 'Braking · matching port speed'
      }

      // The instruments already subtract rotation at the ship centre.
      // Track relative rates with a half-second response.
      const gain = 2 / full
      x = gain * (passRight - reading.right * lateral - across)
      y = gain * (passUp - reading.up * lateral - vertical)
      z = gain * (outward + closing)
      // A large sideways correction must never steal the thrust needed
      // to stop short of the lip. Brake normally opposes the entire drift.
      if (closing > 0 && z > 0 && (mode !== 'brake' || late)) {
        const available = Math.sqrt(Math.max(0, 1 - z * z))
        const side = Math.hypot(x, y)
        if (side > available) {
          x *= available / side
          y *= available / side
        }
      }
      if (late) result.message = 'Too fast · braking'
    }
    if (reading.ready && mode !== 'retreat' && mode !== 'clear')
      result.message = 'Ready · choose Capture'
    if (x === 0 && y === 0 && z === 0) {
      controls.strafe = controls.lift = controls.surge = 0
      stats.jets = 0
      return result
    }

    force.x = x * right.x + y * up.x + z * out.x
    force.y = x * right.y + y * up.y + z * out.y
    force.z = x * right.z + y * up.z + z * out.z
    rotate(ship.attitude, force, force, -1)
    // One jet's worth of net thrust in any direction. Braking distances
    // then stay predictable even as a roll brings two jets into play.
    const demand = Math.hypot(force.x, force.y, force.z)
    if (!Number.isFinite(demand)) return idle('Check docking instruments')
    const scale = Math.max(1, demand)
    controls.strafe = force.x / scale
    controls.lift = force.y / scale
    controls.surge = -force.z / scale
    stats.jets = Math.min(1, demand)
    return result
  }

  return { plan, reset, stats: () => stats, dispose: reset }
}
