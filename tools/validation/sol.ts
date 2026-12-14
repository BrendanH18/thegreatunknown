import { bodyRotation, relativeState } from '../../src/core/frames'
import type { Body, Ephemeris, Orbit, StarSystem, State, Vec3 } from '../../src/core/contracts'
import { createEphemeris, describe, propagate } from '../../src/physics'
import { solarSystem } from '../../src/universe'
import { references, sites, tracks } from '../../tests/fixtures/sol'

const day = 86400
const year = 365.25 * day
const degree = Math.PI / 180
const state = (): State => ({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } })

function within(label: string, error: number, limit: number) {
  if (!(Math.abs(error) < limit)) throw Error(`${label}: ${error} outside ±${limit}`)
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z
const length = (v: Vec3) => Math.hypot(v.x, v.y, v.z)
const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const vector = ([x, y, z]: readonly [number, number, number]): Vec3 => ({ x, y, z })
const scale = (v: Vec3, k: number) => ({ x: k * v.x, y: k * v.y, z: k * v.z })
const unit = (v: Vec3) => scale(v, 1 / length(v))
const cross = (a: Vec3, b: Vec3) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})

function axes(body: Body, time: number) {
  const q = { x: 0, y: 0, z: 0, w: 0 }
  bodyRotation(body, time, q)
  const { x, y, z, w } = q
  within(`${body.id} quaternion norm`, Math.hypot(x, y, z, w) - 1, 1e-12)
  const prime = { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) }
  const east = { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) }
  return { prime, east, north: cross(prime, east) }
}

function checkSite(body: Body, site: (typeof sites)[number]) {
  const rays = site.positions.map((p) => scale(unit(vector(p)), -1))
  const errorsRad = rays.map((ray, index) => {
    const actual = axes(body, (index * day) / 4).prime
    const angle = Math.atan2(length(cross(ray, actual)), dot(ray, actual))
    within(`${site.id} prime meridian at +${index * 6} h`, angle, site.toleranceRad)
    return angle
  })
  // In six hours both bodies rotate less than half a turn. The ordered
  // site rays reveal the angular velocity axis, even for retrograde Pluto.
  const spinAxis = unit(cross(rays[0]!, rays[1]!))
  const north = axes(body, 0).north
  if (!(north.z > 0)) throw Error(`${body.id} southern model pole`)
  const poleError = distance(scale(north, Math.sign(body.spinRate)), spinAxis)
  within(`${site.id} directed pole chord`, poleError, site.toleranceRad)
  return { id: body.id, errorsRad, poleError }
}

function checkBody(body: Body, parent: Body | undefined, ref: (typeof references)[number]) {
  const [id, parentId, gm, km, rate, days, precision = gm * 1e-12] = ref
  if (body.parentId !== parentId) throw Error(`${id} expected parent ${parentId}`)
  const tolerance = precision / gm
  within(`${id} GM`, body.mu / 1e9 - gm, precision)
  within(`${id} mean radius (m)`, body.radius - km * 1000, 1e-6)
  within(`${id} mass`, (body.mass * 6.6743e-11) / (1e9 * gm) - 1, tolerance)
  const gravity = body.mu / body.radius ** 2
  const escape = Math.sqrt((2 * body.mu) / body.radius)
  within(`${id} surface gravity`, gravity / ((1000 * gm) / km ** 2) - 1, tolerance)
  within(`${id} escape speed`, escape / (1000 * Math.sqrt((2 * gm) / km)) - 1, tolerance)
  if (rate !== null) within(`${id} signed spin`, (body.spinRate * day) / degree / rate - 1, 1e-11)
  let periodDays = null
  if (days !== null) {
    if (!parent || !body.orbit) throw Error(`${id} missing orbit`)
    const expected = days === 'lock' ? 360 / Math.abs(rate!) : days
    const mu = parent.mu + body.mu
    const sample = state()
    const orbit: Orbit = { periapsis: 0, apoapsis: null, period: null, energy: 0, eccentricity: 0 }
    propagate(body.orbit, mu, 0, sample)
    describe(sample, mu, orbit)
    if (orbit.period === null) throw Error(`${id} unbound`)
    periodDays = orbit.period / day
    within(`${id} sidereal period`, periodDays / expected - 1, 1e-10)
    // A fitted orbit must actually come back to its initial state at
    // the external period, independently of the period reported by describe.
    const next = state()
    propagate(body.orbit, mu, expected * day, next)
    for (const key of ['position', 'velocity'] as const)
      within(`${id} return ${key}`, distance(sample[key], next[key]) / length(sample[key]), 1e-9)
  }
  return { id, gravity, escape, periodDays }
}

function checkTrack(body: Body, tree: Ephemeris, ref: (typeof tracks)[number]) {
  const { id, positions, velocity, siderealDays } = ref
  const parent = tree.frame(body.parentId!)
  const child = tree.frame(id)
  const sample = state()
  function at(time: number) {
    tree.sample(time)
    relativeState(child, parent, sample)
    return sample.position
  }
  const offsetsKm = positions.map((position, i) => {
    const actual = at([0, year / 12, year][i]!)
    const error = distance(scale(actual, 0.001), vector(position))
    within(`${id} position ${i} (km)`, error, ref.limitsKm[i]!)
    return error
  })
  at(0)
  const original = scale(vector(velocity), 1000)
  const speedDelta = length(sample.velocity) - length(original)
  within(`${id} velocity direction`, distance(unit(sample.velocity), unit(original)), 1e-10)
  within(`${id} speed fit (m/s)`, speedDelta, id === 'moon' ? 4.1 : 0.1)
  // Measure passage through the original radial line in the forward
  // direction. Bracket from the published month/year, without using elements.
  const radial = unit(vector(positions[0]))
  const tangent = unit(cross(cross(radial, original), radial))
  let low = 0.99 * siderealDays
  let high = 1.01 * siderealDays
  if (!(dot(at(low * day), tangent) < 0 && dot(at(high * day), tangent) > 0))
    throw Error(`${id} missing crossing`)
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2
    if (dot(at(mid * day), tangent) < 0) low = mid
    else high = mid
  }
  if (!(dot(at(high * day), radial) > 0)) throw Error(`${id} opposite ray`)
  within(`${id} measured sidereal period`, high / siderealDays - 1, id === 'earth' ? 0.001 : 0.005)
  return { id, offsetsKm, speedDelta, measuredDays: high }
}

function checkLock(body: Body, tree: Ephemeris, rate: number) {
  const child = tree.frame(body.id)
  const parent = tree.frame(body.parentId!)
  const sample = state()
  function survey(grid: string, count: number, step: number) {
    let sine = 0,
      cosine = 0,
      peak = 0
    for (let i = 0; i < count; i++) {
      const time = i * step
      tree.sample(time)
      relativeState(parent, child, sample)
      const { prime, east } = axes(body, time)
      const x = dot(sample.position, prime)
      const y = dot(sample.position, east)
      const r = Math.hypot(x, y)
      sine += y / r
      cosine += x / r
      peak = Math.max(peak, Math.abs(Math.atan2(y, x) / degree))
    }
    // Circular, equally time-weighted mean. Opposite-facing angles on
    // either side of ±180° must not cancel to a spurious zero.
    const mean = Math.atan2(sine, cosine) / degree
    within(`${body.id} ${grid} mean longitude (deg)`, mean, 5)
    within(`${body.id} ${grid} peak longitude (deg)`, peak, 10)
    return { mean, peak }
  }
  return {
    id: body.id,
    orbit: survey('orbit', 128, (360 * day) / Math.abs(rate) / 128),
    monthly: survey('monthly', 120, year / 12),
    annual: survey('annual', 100, year),
  }
}

export function verifySol(system: StarSystem = solarSystem()) {
  const tree = createEphemeris(system)
  const byId = new Map(system.bodies.map((b) => [b.id, b]))
  function find(id: string) {
    const body = byId.get(id)
    if (!body) throw Error(`missing ${id}`)
    return body
  }
  if (byId.size !== references.length) throw Error('unexpected Sol inventory')
  const bodies = references.map((ref) =>
    checkBody(find(ref[0]), ref[1] ? find(ref[1]) : undefined, ref),
  )
  const orientations = sites.map((site) => checkSite(find(site.id), site))
  const trajectories = tracks.map((ref) => checkTrack(find(ref.id), tree, ref))
  const locks = references
    .filter((ref) => ref[5] === 'lock')
    .map(([id, , , , rate]) => checkLock(find(id), tree, rate!))
  return { bodies, orientations, trajectories, locks }
}
