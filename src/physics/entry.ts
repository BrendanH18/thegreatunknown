import type { Body, State, Vec3 } from '../core/contracts'
import { airSample, evaluateAir } from './air'
import { empty, length } from './integration'

function derivative() {
  return {
    velocity: { x: 0, y: 0, z: 0 },
    gravityAndDrag: { x: 0, y: 0, z: 0 },
    air: airSample(),
  }
}

function offset(out: Vec3, a: Vec3, b: Vec3, h: number) {
  out.x = a.x + h * b.x
  out.y = a.y + h * b.y
  out.z = a.z + h * b.z
}

function mean(a: number, b: number, c: number, d: number) {
  return (a + 2 * (b + c) + d) / 6
}

function advance(out: Vec3, h: number, a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  out.x += h * mean(a.x, b.x, c.x, d.x)
  out.y += h * mean(a.y, b.y, c.y, d.y)
  out.z += h * mean(a.z, b.z, c.z, d.z)
}

/** Isolated single-primary fixture. Frozen mass profile must be pure.
 * One smooth RK4 interval per call. Refuse ambiguous events or stiff steps
 * before writing the caller's state. No ephemeris, fuel or thermal commits. */
export function createEntryTrial(body: Body, massAt: (epoch: number, elapsed: number) => number) {
  if (!(body.mu > 0 && body.radius > 0 && Number.isFinite(body.mu + body.radius)))
    throw new RangeError('Invalid primary')
  const a = derivative(),
    b = derivative(),
    c = derivative(),
    d = derivative()
  const temp = empty()
  const reading = {
    density: 0,
    speed: 0,
    pressurePa: 0,
    dynamicPa: 0,
    dissipatedJ: 0,
    inertialJ: 0,
  }

  function stage(state: State, epoch: number, elapsed: number, h: number, out: typeof a) {
    const { position: p, velocity: v } = state
    evaluateAir(body, state, massAt(epoch + elapsed, elapsed), out.air)
    if (h * out.air.dragRate > 0.1) throw new RangeError('Reduce stiff drag step')
    const g = -body.mu / length(p) ** 3
    offset(out.gravityAndDrag, out.air.acceleration, p, g)
    out.velocity.x = v.x
    out.velocity.y = v.y
    out.velocity.z = v.z
  }

  function shift(state: State, k: typeof a, h: number) {
    offset(temp.position, state.position, k.velocity, h)
    offset(temp.velocity, state.velocity, k.gravityAndDrag, h)
  }

  function step(state: State, epoch: number, h: number) {
    if (!(h > 0 && h <= 1 / 60 && Number.isFinite(epoch)))
      throw new RangeError('Invalid entry interval')
    const altitude = length(state.position) - body.radius
    const top = body.atmosphere?.top ?? 0
    // Drag cannot increase speed beyond the fastest gas. Bound travel
    // until the first boundary by adding the maximum gravity impulse.
    const gas = top ? Math.abs(body.spinRate) * (body.radius + top) : 0
    const travel = h * (Math.max(length(state.velocity), gas) + (h * body.mu) / body.radius ** 2)
    if (!(altitude > travel && Math.abs(altitude - top) > travel))
      throw new RangeError('Resolve surface or atmosphere boundary first')

    stage(state, epoch, 0, h, a)
    shift(state, a, h / 2)
    stage(temp, epoch, h / 2, h, b)
    shift(state, b, h / 2)
    stage(temp, epoch, h / 2, h, c)
    shift(state, c, h)
    stage(temp, epoch, h, h, d)
    advance(state.position, h, a.velocity, b.velocity, c.velocity, d.velocity)
    advance(
      state.velocity,
      h,
      a.gravityAndDrag,
      b.gravityAndDrag,
      c.gravityAndDrag,
      d.gravityAndDrag,
    )

    // Borrow the refined midpoint for a single downstream heat sample.
    reading.density = c.air.density
    reading.speed = c.air.speed
    reading.pressurePa = c.air.pressurePa
    reading.dynamicPa = c.air.dynamicPa
    reading.dissipatedJ =
      h * mean(a.air.dissipationW, b.air.dissipationW, c.air.dissipationW, d.air.dissipationW)
    reading.inertialJ = h * mean(a.air.inertialW, b.air.inertialW, c.air.inertialW, d.air.inertialW)
    return stats()
  }

  function stats(): Readonly<typeof reading> {
    return reading
  }

  return { step, stats }
}
