import { coast } from '../../tools/flight/return-coast/terrain'
import type {
  Body,
  Borrowed,
  Coordinates,
  LandingMap,
  LandingSite,
  Ship,
  Surface,
  Vec3,
} from '../core/contracts'
import { bodyRotation } from '../core/frames'
import { readExact } from '../core/images/encoded'
import { rotate } from '../ship/attitude'
import { hasFlightGround } from './flightGround'
import { earthGround, maskBytes, maskHash } from './ground/earth'

const degrees = 180 / Math.PI
const water = 'Water or shoreline'
const shoreHeight = 6 // same dry bed margin as ground/contact
const zero = { x: 0, y: 0, z: 0 }

/** Use the ship's inertial position and the current ground reading for
 * boarding and walking, including when validating an imported excursion. */
export function shipSite(
  body: Body,
  ship: Borrowed<Ship>,
  { latitude, longitude }: Coordinates,
): LandingSite {
  const p = ship.position
  return { bodyId: body.id, latitude, longitude, altitude: Math.hypot(p.x, p.y, p.z) - body.radius }
}

// The pads sit at (±3, ±3) m. Check their circle at two headings, so the
// assessment belongs to the site and won't change when the pilot turns.
const reach = 3 * Math.SQRT2
const offsets = [reach, 0, 3, 3, 0, reach, -3, 3, -reach, 0, -3, -3, 0, -reach, 3, -3]

function isEarth(body: Body) {
  return body.id === 'earth' && body.kind === 'ocean'
}

// Own an independent, one-use download. The shared loader bounds and
// authenticates /approach.bin before decompressing it. No texture lease.
async function loadCoast(body: Body, signal: AbortSignal) {
  const request = coast()
  try {
    const stream = await request.prepare(body, signal, signal)
    const bits = await readExact(stream, maskBytes, signal)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bits))
    signal.throwIfAborted()
    if (hash.some((byte, i) => byte !== parseInt(maskHash.slice(i * 2, i * 2 + 2), 16)))
      throw Error('Invalid Earth coast map')
    // Only dry() reads the coast bits. The Return relief seed has no bearing
    // on ordinary flight, which uses Earth's reference sphere throughout.
    return earthGround(bits, 0).dry
  } finally {
    request.dispose()
  }
}

function dot(a: Vec3, b: Vec3) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function cross(a: Vec3, b: Vec3, out: Vec3) {
  out.x = a.y * b.z - a.z * b.y
  out.y = a.z * b.x - a.x * b.z
  out.z = a.x * b.y - a.y * b.x
}

export function createLandingMap(surface: Surface): LandingMap {
  const life = new AbortController()
  const ready = Promise.resolve()
  let pending: Promise<void> | undefined
  let dry: ReturnType<typeof earthGround>['dry'] | undefined
  let status = 'idle'

  function prepare(body: Body) {
    if (life.signal.aborted) return Promise.reject(life.signal.reason)
    if (!isEarth(body) || dry) return ready
    if (pending) return pending
    status = 'loading'
    pending = loadCoast(body, life.signal).then((check) => {
      life.signal.throwIfAborted()
      dry = check
      status = 'ready'
      pending = undefined
    })
    void pending.catch(() => {
      if (!life.signal.aborted) status = 'unavailable'
      pending = undefined
    })
    return pending
  }

  const fixed = { ...zero }
  const east = { ...zero }
  const north = { ...zero }
  const probe = { ...zero }
  const rise = new Float64Array(8)
  const anchor = { ...zero }
  let cached: Body | undefined
  let samples = 0
  let footprints = 0

  const reading = {
    bodyId: '',
    name: '',
    eligible: false,
    hazard: '',
    latitude: 0,
    longitude: 0,
    gap: 0,
    vertical: 0,
    east: 0,
    north: 0,
    gravity: 0,
    slope: 0,
    tilt: 0,
    up: { ...zero },
    eastAxis: { ...zero },
    northAxis: { ...zero },
  }

  // Match createTangent's zero-meridian limit inside its polar cap.
  function tangent() {
    const { x, y, z } = fixed
    const rho = Math.hypot(x, y)
    if (rho >= 1e-8) {
      east.x = -y / rho
      east.y = x / rho
      east.z = 0
    } else {
      const scale = Math.sign(z) / Math.hypot(y, z)
      east.x = 0
      east.y = z * scale
      east.z = -y * scale
    }
    cross(fixed, east, north)
    return rho
  }

  function height(body: Body, point: Vec3) {
    samples++
    const value = surface.height(body, point)
    if (!(body.radius + value > 0 && Number.isFinite(value)))
      throw RangeError('Invalid landing terrain')
    return value
  }

  function footprint(body: Body, centre: number, out: { slope: number }) {
    footprints++
    const r = body.radius + centre
    const length = Math.hypot(r, reach)
    // length - r, retaining curvature without subtracting planetary radii.
    const sag = (reach * reach) / (length + r)
    let dx = 0,
      dy = 0,
      low = centre
    for (let i = 0; i < rise.length; i++) {
      const x = offsets[2 * i]!,
        y = offsets[2 * i + 1]!
      probe.x = (r * fixed.x + x * east.x + y * north.x) / length
      probe.y = (r * fixed.y + x * east.y + y * north.y) / length
      probe.z = (r * fixed.z + x * east.z + y * north.z) / length
      const h = height(body, probe)
      low = Math.min(low, h)
      const z = (h - centre - sag) * (r / length)
      rise[i] = z
      dx += z * x
      dy += z * y
    }
    // Least-squares grade through the centre. Each axis has sum of
    // squares 4 × reach² and the cross terms cancel by symmetry.
    dx /= 4 * reach * reach
    dy /= 4 * reach * reach
    out.slope = Math.atan(Math.hypot(dx, dy)) * degrees
    if (body.kind === 'ocean' && low <= shoreHeight) return water
    if (out.slope >= 5) return 'Slope too steep'
    // Leave a degree for settling. A flat average can hide a rock or a
    // hollow under one foot. Limit departures from the plane to 6 cm.
    for (let i = 0; i < rise.length; i++) {
      const residual = rise[i]! - dx * offsets[2 * i]! - dy * offsets[2 * i + 1]!
      if (Math.abs(residual) > 0.06) return 'Uneven ground'
    }
    return ''
  }

  function hazard(body: Body, centre: number, out: { slope: number }) {
    out.slope = 0
    if (life.signal.aborted) return 'Landing map closed'
    if (body.kind === 'lava') return 'Lava fissures'
    if (isEarth(body)) {
      if (dry) return dry(fixed.x, fixed.y, fixed.z) ? '' : water
      return status === 'loading' ? 'Checking coast' : 'Coast map unavailable'
    }
    if (!hasFlightGround(body)) return 'No solid surface'
    if (body.kind === 'ocean' && centre <= shoreHeight) return water
    return footprint(body, centre, out)
  }

  function inspect(
    body: Body,
    { latitude, longitude }: Coordinates,
    result = { height: 0, slope: 0, hazard: '' },
  ) {
    result.height = 0
    result.slope = 0
    result.hazard = 'Invalid coordinates'
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    )
      return result
    const lat = latitude / degrees
    const lon = longitude / degrees
    const rho = Math.abs(latitude) === 90 ? 0 : Math.cos(lat)
    fixed.x = rho * Math.cos(lon)
    fixed.y = Math.abs(longitude) === 180 ? 0 : rho * Math.sin(lon)
    fixed.z = Math.sin(lat)
    tangent()
    if (hasFlightGround(body)) result.height = height(body, fixed)
    result.hazard = hazard(body, result.height, result)
    return result
  }

  const q = { ...zero, w: 1 }
  const drift = { ...zero }
  const localUp = { ...zero }
  function read(body: Body, ship: Borrowed<Ship>, time: number) {
    const { position: p, velocity: v } = ship
    const r = Math.sqrt(dot(p, p))
    if (ship.frameId !== body.id || !(r > 0 && Number.isFinite(r + time)))
      throw RangeError('Invalid landing frame')
    const { up, eastAxis, northAxis } = reading
    up.x = p.x / r
    up.y = p.y / r
    up.z = p.z / r
    bodyRotation(body, time, q)
    rotate(q, p, fixed, -1)
    fixed.x /= r
    fixed.y /= r
    fixed.z /= r
    const rho = tangent()
    reading.latitude = Math.atan2(fixed.z, rho) * degrees
    reading.longitude = rho < 1e-14 ? 0 : Math.atan2(fixed.y, fixed.x) * degrees
    rotate(q, east, eastAxis)
    cross(up, eastAxis, northAxis)
    cross(body.pole, p, drift)
    drift.x = v.x - body.spinRate * drift.x
    drift.y = v.y - body.spinRate * drift.y
    drift.z = v.z - body.spinRate * drift.z
    reading.vertical = dot(drift, up)
    reading.east = dot(drift, eastAxis)
    reading.north = dot(drift, northAxis)
    reading.gravity = body.mu / (r * r)
    rotate(ship.attitude, up, localUp, -1)
    reading.tilt = Math.atan2(Math.hypot(localUp.x, localUp.y), -localUp.z) * degrees

    const terrain = hasFlightGround(body)
    const centre = terrain ? height(body, fixed) : 0
    const gap = r - (body.radius + centre) - 8
    reading.bodyId = body.id
    reading.name = body.name
    reading.eligible = isEarth(body) || (terrain && body.kind !== 'lava')
    // Always measure centre clearance. On approach reuse the surrounding
    // survey within half a pad radius. At the gear handoff recheck the site
    // and from then on tolerate only roundoff in a stationary stance.
    const tolerance = gap <= 3 ? 1e-6 : 0.125
    const surveyed =
      terrain && reading.eligible && !(body.kind === 'ocean' && centre <= shoreHeight)
    const dx = fixed.x - anchor.x,
      dy = fixed.y - anchor.y,
      dz = fixed.z - anchor.z
    if (
      !surveyed ||
      body !== cached ||
      (dx * dx + dy * dy + dz * dz) * body.radius ** 2 > tolerance ** 2 ||
      (gap <= 3 && reading.gap > 3)
    ) {
      reading.hazard = hazard(body, centre, reading)
      cached = surveyed ? body : undefined
      anchor.x = fixed.x
      anchor.y = fixed.y
      anchor.z = fixed.z
    }
    reading.gap = gap
    return reading
  }

  return {
    read,
    inspect,
    prepare,
    dispose() {
      life.abort()
      dry = cached = pending = undefined
      status = 'disposed'
    },
    stats: () => ({ coast: status, coastBytes: dry ? maskBytes : 0, samples, footprints }),
  }
}
