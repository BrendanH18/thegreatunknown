import { bodyRotation } from '../core/frames'
import type { Body, Borrowed, State, Surface, Vec3 } from '../core/contracts'

/** Motion over one rotating airless body. Restamped in place, so that a
 * steering tick never allocates. Directions are inertial unit vectors. */
export function createGround(body: Body, surface: Surface) {
  const q = { x: 0, y: 0, z: 0, w: 1 }
  const direction = { x: 0, y: 0, z: 0 }
  const { pole, spinRate, mu } = body
  const up = { x: 0, y: 0, z: 1 }
  /** Horizontal motion relative to the ground. Keeps its last value at rest. */
  const along = { x: 1, y: 0, z: 0 }
  const now = {
    radius: body.radius,
    /** Above the mean radius. */
    altitude: 0,
    clearance: 0,
    vertical: 0,
    lateral: 0,
    /** Horizontal inertial speed. */
    orbital: 0,
    gravity: 0,
    /** Thrust acceleration that keeps the vertical speed. */
    load: 0,
    up,
    along,
  }

  /** Terrain above the mean radius along an inertial unit vector, at the epoch
   * of the last reading. Same query as the flight's own contact test. */
  function height(x: number, y: number, z: number) {
    const tx = 2 * (q.y * z - q.z * y)
    const ty = 2 * (q.z * x - q.x * z)
    const tz = 2 * (q.x * y - q.y * x)
    direction.x = x - q.w * tx + q.y * tz - q.z * ty
    direction.y = y - q.w * ty + q.z * tx - q.x * tz
    direction.z = z - q.w * tz + q.x * ty - q.y * tx
    const length = Math.sqrt(direction.x ** 2 + direction.y ** 2 + direction.z ** 2)
    direction.x /= length
    direction.y /= length
    direction.z /= length
    return surface.height(body, direction)
  }

  /** Terrain at a distance along the surface in a horizontal direction. */
  function ahead(heading: Readonly<Vec3>, distance: number) {
    const angle = distance / body.radius
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return height(c * up.x + s * heading.x, c * up.y + s * heading.y, c * up.z + s * heading.z)
  }

  function read({ position: p, velocity: v }: Borrowed<State>, time: number) {
    bodyRotation(body, time, q)
    const r = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
    up.x = p.x / r
    up.y = p.y / r
    up.z = p.z / r
    const rise = v.x * up.x + v.y * up.y + v.z * up.z
    const tx = v.x - rise * up.x
    const ty = v.y - rise * up.y
    const tz = v.z - rise * up.z
    const x = tx - spinRate * (pole.y * p.z - pole.z * p.y)
    const y = ty - spinRate * (pole.z * p.x - pole.x * p.z)
    const z = tz - spinRate * (pole.x * p.y - pole.y * p.x)
    const lateral = Math.sqrt(x * x + y * y + z * z)
    if (lateral > 1e-9) {
      along.x = x / lateral
      along.y = y / lateral
      along.z = z / lateral
    }
    now.radius = r
    now.altitude = r - body.radius
    now.clearance = now.altitude - height(up.x, up.y, up.z)
    now.vertical = rise
    now.lateral = lateral
    now.orbital = Math.sqrt(tx * tx + ty * ty + tz * tz)
    now.gravity = mu / (r * r)
    now.load = now.gravity - (now.orbital * now.orbital) / r
    return now
  }

  return { body, now: now as Readonly<typeof now>, read, ahead, height }
}

export type Ground = ReturnType<typeof createGround>

const spots = 48
const perTick = 12

/** Terrain heights along the ground track, close together nearby and sparse far
 * ahead. A few are renewed on every tick, the whole row several times a second. */
export function createScan(ground: Ground) {
  const distance = new Float64Array(spots)
  const terrain = new Float64Array(spots)
  let next = -1
  function sample(i: number, heading: Readonly<Vec3>, reach: number) {
    distance[i] = reach * (i / (spots - 1)) ** 2
    terrain[i] = ground.ahead(heading, distance[i]!)
  }
  return {
    distance: distance as Readonly<Float64Array>,
    terrain: terrain as Readonly<Float64Array>,
    sweep(heading: Readonly<Vec3>, reach: number) {
      if (next < 0) {
        for (let i = 0; i < spots; i++) sample(i, heading, reach)
        next = 1
        return
      }
      // Straight below counts most and costs no more than the rest.
      sample(0, heading, 0)
      for (let n = 1; n < perTick; n++) {
        sample(next, heading, reach)
        next = next + 1 < spots ? next + 1 : 1
      }
    },
  }
}
