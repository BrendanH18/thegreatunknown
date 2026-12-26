import type { Borrowed, Controls, Ship, StationView } from '../../../src/core/contracts'
import { dockReading, pilotRange, stationFenderRadius } from '../../../src/core/ports'
import { readDock } from '../../../src/physics/ports'
import { rotate } from '../../../src/ship/attitude'

const margin = 20

/** Request sideways jets until the drift clears a station behind the ship by
 * the time the deorbit burn carries it back. False once no more is needed. */
export function separation(ship: Borrowed<Ship>) {
  const r = dockReading()
  const push = { x: 0, y: 0, z: 0 }
  return (station: Borrowed<StationView> | null | undefined, left: number, c: Controls) => {
    c.strafe = c.lift = c.surge = 0
    if (!station || station.range > pilotRange) return false
    readDock(ship, station.pose, r)
    // The burn is centred on the node and passes the station within seconds
    // of ignition. Count the drift only until about ten seconds before it.
    const drift = Math.max(0, left - 10)
    const right = r.right + r.across * drift
    const up = r.up + r.vertical * drift
    if (r.gap < 0 || Math.hypot(right, up) > stationFenderRadius + margin) return false
    const { right: x, up: y } = station.pose
    const across = right < 0 ? -1 : 1
    const vertical = up < 0 ? -1 : 1
    push.x = across * x.x + vertical * y.x
    push.y = across * x.y + vertical * y.y
    push.z = across * x.z + vertical * y.z
    rotate(ship.attitude, push, push, -1)
    const scale = Math.max(Math.abs(push.x), Math.abs(push.y), Math.abs(push.z))
    c.strafe = push.x / scale
    c.lift = push.y / scale
    c.surge = -push.z / scale
    return true
  }
}
