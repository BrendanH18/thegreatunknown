import { Quaternion, Vector3 } from 'three'
import type { LocalPose } from '../../../src/core/localPose'
import type { Vec3 } from '../../../src/core/contracts'
import { facet, type Patch } from '../../../src/planet/ground/contact'
import { rotatingField } from '../../../src/physics/contactPatch'
import { earth, v } from '../../physics/earth-envelope/frame'
import { idle } from '../earth-support/forces'
import type { Reading } from '../earth-support/rig'

// Command a westward displacement comparable to the measured drift.
const east = -0.01
const z = new Vector3(0, 0, 1)
const corners = [
  [-3, -3],
  [-3, 3],
  [3, -3],
  [3, 3],
] as const
const axis = (q: Quaternion) => new Vector3(0, 0, -1).applyQuaternion(q)
export function feet(p: Patch, l: LocalPose) {
  const q = new Quaternion().copy(l.attitude).normalize()
  return corners.map(([x, y]) => {
    const arm = new Vector3(x, y, 7.75).applyQuaternion(q)
    const c = arm.clone().add(l.position),
      n = new Vector3()
    const gap = (c.z - facet(p, c.x, c.y, n)) * n.z - 0.25
    const speed = v(l.angularVelocity).cross(arm.addScaledVector(n, -0.25)).add(l.velocity)
    return { gap, closing: -n.dot(speed), slip: speed.projectOnPlane(n).length() }
  })
}
const aim = (flat: Quaternion, up: Vector3) =>
  new Quaternion().setFromUnitVectors(z, up).multiply(flat)
// Within the admitted patch, remove the two slope modes
// of the square. Its horizontal second moment is 36 m² on each axis.
function fit(p: Patch, flat: Quaternion) {
  const up = z.clone()
  for (let i = 0; i < 3; i++) {
    const q = aim(flat, up),
      slope = new Vector3()
    for (const [x, y] of corners) {
      const c = new Vector3(x, y, 7.75).applyQuaternion(q),
        n = new Vector3()
      const height = facet(p, c.x + east, c.y, n) + 0.25 / n.z
      slope.addScaledVector(new Vector3(x, y, 0).applyQuaternion(flat), height)
    }
    up.copy(z)
      .addScaledVector(slope, -1 / 36)
      .normalize()
  }
  const attitude = aim(flat, up)
  const gaps = feet(p, {
    position: { x: east, y: 0, z: 8 },
    attitude,
    velocity: new Vector3(),
    angularVelocity: new Vector3(),
  }).map((f) => f.gap)
  return { up, flat, attitude, spread: Math.max(...gaps) - Math.min(...gaps) }
}
export function steering(p: Patch, start: Reading, gravity: number) {
  const q = new Quaternion().copy(start.local.attitude).normalize()
  const flat = new Quaternion().setFromUnitVectors(axis(q), z).multiply(q)
  let goal = fit(p, flat),
    yaw = 0
  // Bounded heading search using only geometry, before ignition.
  for (let i = -330; i <= 330; i++) {
    const candidate = fit(p, new Quaternion().setFromAxisAngle(z, i / 1000).multiply(flat))
    if (candidate.spread < goal.spread) {
      goal = candidate
      yaw = i / 1000
    }
  }
  const field = rotatingField(p, earth.spinRate, gravity)
  function plan(last: Reading, mass: number, stock: number, variation: number) {
    const l = last.local,
      h = last.stats.padClearance,
      u = l.velocity
    field.sample(l.position, u, l.angularVelocity)
    const g = field.g,
      att = new Quaternion().copy(l.attitude).normalize()
    // Match the last half metre to dh/dt = -sink - h/s.
    const sink = 0.04
    const boost =
      h < 0.5 ? -g.z - u.z + 6 * (-sink - h - u.z) : (stock * 240000 * axis(att).z) / mass
    const pulse = last.ticks < 6 ? variation : 0
    const throttle = Math.min(
      1,
      Math.max(0, (boost * mass) / (240000 * axis(att).z) + 0.015 * pulse),
    )
    // Brake laterally before levelling onto the footprint. Lead the
    // residual slope acceleration by the effective blend duration.
    const t = Math.log1p(h / sink)
    const blend = Math.min(1, Math.max(0, (1.5 - t) / 0.75))
    function steer(x: number, speed: number, gx: number, normal: number) {
      const lead = -1.01 * (gx - g.z * normal)
      const desired = t > 2.5 ? -x - 1.55 * lead : lead
      return (-gx + 2 * (desired - speed)) / Math.max(1, boost)
    }
    const up = new Vector3(
      steer(l.position.x - east, u.x, g.x, goal.up.x),
      steer(l.position.y, u.y, g.y, goal.up.y),
      1,
    ).normalize()
    const target = aim(goal.flat, up.lerp(goal.up, blend).normalize())
    // Stop chasing heading in the last 400 ms. Brake the remaining spin.
    const turn = couple(att, target, l.angularVelocity, t < 0.4)
    if (pulse) {
      turn.x += 0.01 * pulse
      turn.clampLength(0, 1)
    }
    return {
      ...idle,
      throttle,
      pitch: turn.x,
      yaw: turn.y,
      roll: turn.z,
    }
  }
  return { goal, yaw, plan }
}
// Shortest ENU error with critical damping, projected into body axes.
export function couple(q: Quaternion, target: Quaternion, spin: Vec3, settle = false) {
  const inv = q.clone().invert(),
    e = target.clone().multiply(inv)
  const a = new Vector3(e.x, e.y, settle ? 0 : e.z)
    .multiplyScalar((e.w < 0 ? -2 : 2) * 6)
    .clampLength(0, 0.12)
    .multiplyScalar(24)
    .addScaledVector(spin, -24)
  return a.applyQuaternion(inv).multiplyScalar(4).clampLength(0, 1)
}
