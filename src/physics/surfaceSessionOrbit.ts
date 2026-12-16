import type { Ship, StepResult, Vec3 } from '../core/contracts'
import { createLocalPose } from '../core/localPose'
import { createPilot } from '../ship'
import { deliveredSite } from './contactDeliveryMesh'
import { createBoundary } from './boundary'
import { lunarSite, neutral as idle, tick } from './handover'
import { handoverArc } from './handoverArc'
import { handoverSurface } from './handoverSurface'
import { createOrbitStepper } from './stepper'

export const zero = { x: 0, y: 0, z: 0 }
export const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z)
export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

// Only the pinned C1506 site. Generate and validate the complete R3 mesh
// privately. Neither the guide nor the caller owns the collision arrays.
export function surfaceOrbit(
  ship: Ship,
  epoch: number,
  site: Vec3,
  engineLevel: number,
  delivered?: object,
) {
  const { moon, system, patch } = delivered === undefined ? lunarSite() : deliveredSite(delivered)
  const surface = handoverSurface(moon, patch)
  const boundary = createBoundary(system, moon.id, surface, surface.rise)
  const orbit = createOrbitStepper(system, {
    height: (b, ray) => (b.id === moon.id ? surface.height(b, ray) : 0),
  })
  const bridge = createLocalPose(moon, orbit.frame(moon.id), 0, patch.up, patch.height, epoch)
  const pilot = createPilot()
  const pose = {
    position: { ...zero },
    velocity: { ...zero },
    angularVelocity: { ...zero },
    attitude: { ...zero, w: 1 },
  }
  function dispose() {
    pilot.dispose()
    orbit.dispose()
  }

  function coverage(time: number) {
    bridge.sample(time)
    bridge.toLocal(ship, pose)
    const { position: p, velocity: v, angularVelocity: w } = pose
    // C1204 centre reservation, including the full 20 m/s² arc bound.
    const reach = norm(v) * tick + 10 * tick ** 2 + 1e-5
    if (!(
      norm(v) <= 12 &&
      norm(w) <= 0.2 &&
      Math.max(Math.abs(p.x), Math.abs(p.y)) + reach < 4 &&
      p.z - reach > 25 &&
      p.z + reach < 60
    ))
      throw RangeError('Uncovered sweep')
  }
  try {
    if (distance(site, bridge.origin.position) !== 0) throw RangeError('Wrong lunar site')
    coverage(epoch)
  } catch (error) {
    dispose()
    throw error
  }

  function predict(time: number, seconds: number, throttle: number) {
    const next = structuredClone(ship)
    const load = pilot.plan(next, { ...idle, throttle }, zero, engineLevel, null)
    if (!((load.cutoffSeconds ?? Infinity) > seconds)) throw RangeError('Cutoff inside arc')
    const out: StepResult = { frameId: '', seconds: 0, reason: 'normal', rails: false }
    orbit.advance(next, moon.id, load, time, seconds, false, out)
    if (
      out.frameId !== moon.id ||
      out.seconds !== seconds ||
      out.rails ||
      out.reason !== (throttle ? 'thrust' : 'normal')
    )
      throw RangeError('Interrupted orbit')
    pilot.commit(next, seconds)
    return next
  }

  function sweep(time: number, throttle: number) {
    coverage(time)
    const full = predict(time, tick, throttle)
    const arc = handoverArc(moon, ship, full, tick)
    const hit = { ...boundary.sweep(arc, time, tick, 256) }
    if (hit.outcome === 'clear') return { next: full, hit }
    const h = hit.seconds
    if (hit.outcome !== 'enter' || !(h > 0 && h < tick))
      throw RangeError('Unsafe sweep ' + hit.outcome + ' ' + hit.reason)
    const next = predict(time, h, throttle)
    const dense = arc.sample(h)
    const prefix = handoverArc(moon, ship, next, h)
    const safe = { ...boundary.sweep(prefix, time, h, 256) }
    if (!(
      distance(next.position, dense.position) < 1e-7 &&
      distance(next.velocity, dense.velocity) < 1e-6 &&
      safe.outcome === 'clear' &&
      safe.padClearance > 30 &&
      safe.padClearance <= 30.0001
    ))
      throw RangeError('Uncertified prefix')
    return { next, hit, safe, full }
  }
  return { bridge, moon, patch, sweep, coverage, boundary, dispose }
}
