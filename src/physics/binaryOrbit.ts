import type { Body, StarSystem, State } from '../core/contracts'
import { G } from '../universe/planetary'
import { address } from '../universe/starSchema'

// The secondary is a physical child, never another catalogue address.
// Only the generated detached pair is supported in the public flight tree.
export function binaryOrbit({ star, companions, bodies, belt }: StarSystem, root: Body) {
  address(star.id)
  const child = companions[0]
  const secondary = bodies.at(-1)
  const anchor = { ...star.position }
  if (
    companions.length !== 1 ||
    !child ||
    child.id !== star.id + '/binary/b' ||
    child.position.x !== anchor.x ||
    child.position.y !== anchor.y ||
    child.position.z !== anchor.z ||
    !secondary ||
    secondary.kind !== 'star' ||
    secondary.parentId !== root.id ||
    secondary.id !== child.id ||
    secondary.mass !== child.mass ||
    secondary.temperature !== child.temperature ||
    !(secondary.mass > 0 && secondary.mass <= root.mass) ||
    root.mu !== G * root.mass ||
    secondary.mu !== G * secondary.mass ||
    !secondary.orbit ||
    secondary.orbit.inclination !== 0 ||
    !(secondary.orbit.eccentricity <= 0.2)
  )
    throw new RangeError('Expected a generated wide binary')

  const fraction = secondary.mass / (root.mass + secondary.mass)
  const q = secondary.orbit.periapsis
  // A fixed patch inside half the pericentre Hill estimate. Unlike a
  // Laplace sphere for comparable masses this stays below 0.28 q even for
  // twins. Keep its 1.25x approach warning entirely outside the disk.
  const soi = 0.5 * q * Math.cbrt(fraction / 3)
  const limit = q - 1.25 * soi
  if (
    !(soi > secondary.radius && limit > root.radius) ||
    (belt && (belt.parentId !== root.id || !(belt.outer < limit)))
  )
    throw new RangeError('Insufficient binary separation')

  function reflex({ position: r, velocity: v }: State, out: State) {
    out.position.x = anchor.x - fraction * r.x
    out.position.y = anchor.y - fraction * r.y
    out.position.z = anchor.z - fraction * r.z
    out.velocity.x = -fraction * v.x
    out.velocity.y = -fraction * v.y
    out.velocity.z = -fraction * v.z
  }
  return { secondary, soi, limit, reflex }
}
