import { relativeState } from '../core'
import type { Ephemeris, GravitySource, Propulsion, State, Vec3 } from '../core/contracts'

const c = 299792458
const maxSpeed = 0.005 * c
const maxThrust = 100 // m/s², private trials with bounded continuous propulsion only
const exclusion = (mu: number) => 100000 * ((2 * mu) / (c * c))

export interface TrialTree extends Ephemeris {
  readonly field?: ReturnType<typeof createWeakField>
}

function norm(v: Vec3) {
  return Math.hypot(v.x, v.y, v.z)
}

function refuse(): never {
  throw new RangeError('Outside the private weak-field flight envelope')
}

// Bound each prescribed orbit for every epoch, including the full excursion
// of any nested satellite. No spectral, luminosity or name test on the root.
export function createWeakField(sources: readonly GravitySource[]) {
  const root = sources[0]!
  const minimum = Math.max(root.body.radius, exclusion(root.body.mu))
  const bounds = new Map<
    string,
    { mu: number; distance: number; speed: number; acceleration: number }
  >()
  let maxAcceleration = 0
  if (!Number.isFinite(minimum) || root.body.atmosphere) refuse()
  for (const { body } of sources) {
    const { orbit, parentId, mu, radius } = body
    if (!orbit) continue
    const parent = bounds.get(parentId!)
    const { periapsis: q, eccentricity: e } = orbit
    const distance = parent ? parent.distance - (q * (1 + e)) / (1 - e) : q
    const combined = mu + (parent?.mu ?? root.body.mu)
    const speed = (parent?.speed ?? 0) + Math.sqrt((combined * (1 + e)) / q)
    const acceleration = (parent?.acceleration ?? 0) + combined / (q * q)
    if (
      !(distance - radius > minimum && speed < maxSpeed && radius > exclusion(mu)) ||
      body.atmosphere ||
      body.kind === 'white-dwarf' ||
      body.kind === 'neutron-star' ||
      body.kind === 'black-hole'
    )
      refuse()
    bounds.set(body.id, { mu, distance, speed, acceleration })
    maxAcceleration = Math.max(maxAcceleration, acceleration)
  }

  const offset: State = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  let radiusLower = 0
  let speedUpper = 0
  function check(state: State, from: GravitySource) {
    relativeState(from.frame, root.frame, offset)
    const { position: p, velocity: v } = offset
    // Include cancellation when a supplied local frame is far from the ship.
    const dr = 16 * Number.EPSILON * (norm(p) + norm(state.position))
    const dv = 16 * Number.EPSILON * (norm(v) + norm(state.velocity))
    p.x += state.position.x
    p.y += state.position.y
    p.z += state.position.z
    v.x += state.velocity.x
    v.y += state.velocity.y
    v.z += state.velocity.z
    radiusLower = norm(p) - dr
    speedUpper = norm(v) + dv
    if (!(radiusLower > minimum && speedUpper < maxSpeed)) refuse()
  }

  // Certify the whole proposed interval before RK stages or Kepler solves.
  // Until any separation halves, its inverse-square term is at most 4x.
  // Include indirect terms and both moving origins. Limit linear travel
  // to 1/4 and curvature to 1/5 of every separation, so none can halve.
  function limit(
    state: State,
    from: GravitySource,
    start: number,
    end: number,
    rails: boolean,
    powered = false,
  ) {
    check(state, from)
    const { position: p, velocity: v } = offset
    const inward = Math.max(0, -(p.x * v.x + p.y * v.y + p.z * v.z) / radiusLower)
    let acceleration = 2 * maxAcceleration + (powered ? maxThrust : 0)
    let nearest = Infinity
    let h = end - start
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i]!
      if (rails && source !== from) continue
      relativeState(source.frame, from.frame, offset)
      if (source !== from) {
        const centre = norm(p)
        nearest = Math.min(nearest, centre)
        h = Math.min(h, (0.25 * centre) / norm(v))
        acceleration += (4 * source.body.mu) / (centre * centre)
      }
      const d = Math.hypot(p.x - state.position.x, p.y - state.position.y, p.z - state.position.z)
      const w = Math.hypot(v.x - state.velocity.x, v.y - state.velocity.y, v.z - state.velocity.z)
      nearest = Math.min(nearest, d)
      h = Math.min(h, (0.25 * d) / w)
      acceleration += (4 * source.body.mu) / (d * d)
    }
    h = Math.min(h, Math.sqrt((0.4 * nearest) / acceleration))
    // Project onto the starting radial direction. A shallow pass can
    // have two safe endpoints but violate the bound in between.
    for (let i = 0; i < 8; i++, h /= 2) {
      const dv = acceleration * h
      if (h > 0 && radiusLower - (inward + dv / 2) * h > minimum && speedUpper + dv < maxSpeed) {
        if (h === end - start) return end
        // Rounding an absolute epoch upward must not extend a certified span.
        let next = start + h
        if (next - start > h) next = start + 0.75 * h
        if (next > start && next - start <= h) return next
      }
    }
    refuse()
  }

  let profile: Propulsion
  const bounded: Propulsion = {
    get active() {
      return profile.active
    },
    get cutoffSeconds() {
      return profile.cutoffSeconds ?? Infinity
    },
    accelerationAt(t, out) {
      profile.accelerationAt(t, out)
      if (!(norm(out) <= maxThrust)) refuse()
    },
  }
  function propulsion(force: Propulsion) {
    profile = force
    return force.active ? bounded : force
  }

  return { minimum, maxSpeed, check, limit, propulsion }
}
