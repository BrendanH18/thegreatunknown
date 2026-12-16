import { relativeState } from '../core'
import type { Elements, Frame, State, Vec3 } from '../core/contracts'
import { propagate } from '../physics'

const offset: State = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }

// Work in the tracked frame even when its parent is light-years from Sol.
// Subtract the camera offset in metres before converting to screen pixels.
export class Projection {
  x = 0
  y = 0
  scale = 1
  width = 0
  height = 0

  pan(dx: number, dy: number) {
    this.x -= dx / this.scale
    this.y += dy / this.scale
  }

  zoom(factor: number, dx = 0, dy = 0) {
    this.pan(-dx, -dy)
    this.scale = Math.min(1, Math.max(1e-16, this.scale * factor))
    this.pan(dx, dy)
  }

  locate(frame: Frame, origin: Frame, out: Point, local?: Vec3) {
    relativeState(frame, origin, offset)
    out.x = this.width / 2 + (offset.position.x - this.x + (local?.x ?? 0)) * this.scale
    out.y = this.height / 2 - (offset.position.y - this.y + (local?.y ?? 0)) * this.scale
  }
}

export type Point = { x: number; y: number }

export function range(body: Frame, primary: Frame, ship: Vec3) {
  relativeState(body, primary, offset)
  const { x, y, z } = offset.position
  return Math.hypot(x - ship.x, y - ship.y, z - ship.z)
}

// E = 0 and π/2 give the two projected axes including inclination. At
// quadrature M = E − e sin E. The origin of each ellipse is its moving parent.
export function ellipse(orbit: Elements, mu: number) {
  const e = orbit.eccentricity
  const sample = { ...orbit, meanAnomaly: 0 }
  propagate(sample, mu, sample.epoch, offset)
  const ux = offset.position.x / (1 - e)
  const uy = offset.position.y / (1 - e)
  sample.meanAnomaly = Math.PI / 2 - e
  propagate(sample, mu, sample.epoch, offset)
  const vx = offset.position.x + e * ux
  const vy = offset.position.y + e * uy
  const a = orbit.periapsis / (1 - e)
  return {
    a,
    period: (2 * Math.PI * a) / Math.sqrt(mu / a),
    matches: (other: Elements, gm: number) =>
      gm === mu &&
      other.periapsis === sample.periapsis &&
      other.eccentricity === e &&
      other.inclination === sample.inclination &&
      other.ascendingNode === sample.ascendingNode &&
      other.argumentOfPeriapsis === sample.argumentOfPeriapsis,
    extent: a * (1 + e),
    x: (angle: number) => ux * (Math.cos(angle) - e) + vx * Math.sin(angle),
    y: (angle: number) => uy * (Math.cos(angle) - e) + vy * Math.sin(angle),
  }
}

// Clip before passing coordinates to Canvas. Uniform chords or a huge
// transformed circle lose the nearby arc at ship scale. The second derivative
// has length at most a, bounding chord error by a * ΔE² / 8.
export function trace(
  ctx: CanvasRenderingContext2D,
  view: Projection,
  parent: Point,
  path: ReturnType<typeof ellipse>,
) {
  const pixels = path.a * view.scale
  if (pixels < 4) return
  const x = (t: number) => parent.x + view.scale * path.x(t)
  const y = (t: number) => parent.y - view.scale * path.y(t)
  function arc(t: number, step: number, ax: number, ay: number, bx: number, by: number) {
    const error = (pixels * step * step) / 8
    const pad = 2 + error
    if (
      Math.max(ax, bx) < -pad ||
      Math.min(ax, bx) > view.width + pad ||
      Math.max(ay, by) < -pad ||
      Math.min(ay, by) > view.height + pad
    )
      return
    if (error <= 0.3) {
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
      return
    }
    const half = step / 2
    const mx = x(t + half),
      my = y(t + half)
    arc(t, half, ax, ay, mx, my)
    arc(t + half, half, mx, my, bx, by)
  }
  ctx.beginPath()
  arc(0, 2 * Math.PI, x(0), y(0), x(0), y(0))
  ctx.stroke()
}
