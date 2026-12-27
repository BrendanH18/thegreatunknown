import { Vector3 } from 'three/webgpu'
import type { Flight } from '../core/contracts'
import { relativePosition } from '../core/frames'
import { flightReliefBound } from '../planet/flightGround'

// The framed chase arm is at most 320 m back, plus the above-ship offset.
// Bound the eye offset for every aspect and field of view.
const chaseReach = 400

/** Only name a body if it blocks the whole target from every possible framed eye. */
export function frameBlocker({ ship, primary, sources, target, altitude }: Flight) {
  if (!target) return null
  const line = new Vector3()
  relativePosition(target.frame, primary.frame, line)
  line.sub(ship.position)
  const distance2 = line.lengthSq()
  const extent = Math.max(
    target.body.rings?.[1] ?? 0,
    target.body.radius + Math.max(flightReliefBound(target.body), target.body.atmosphere?.top ?? 0),
  )
  if (!(distance2 > extent * extent)) return null

  // The ground check can lift the eye above the surrounding terrain.
  const reach = chaseReach + Math.max(0, flightReliefBound(primary.body) + chaseReach - altitude)
  const centre = new Vector3()
  let nearest = 1
  let blocker = null
  for (const { body, frame } of sources) {
    if (body.id === target.body.id) continue
    relativePosition(frame, primary.frame, centre)
    centre.sub(ship.position)
    const fraction = centre.dot(line) / distance2
    if (!(fraction > 0 && fraction < nearest)) continue

    // At this fraction of the way from eye to target, every sight line
    // lies inside a ball with the interpolated radius. Require that whole
    // ball to fit inside solid ground. Air and rings cannot prove a blockage.
    const solid = body.radius - flightReliefBound(body)
    if (centre.lengthSq() <= solid * solid) continue
    const width = (1 - fraction) * reach + fraction * extent
    const separation = centre.addScaledVector(line, -fraction).length()
    if (separation + width < solid) {
      nearest = fraction
      blocker = body
    }
  }
  return blocker
}
