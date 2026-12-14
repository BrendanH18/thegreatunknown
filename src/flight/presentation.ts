import { Quaternion } from 'three/webgpu'
import { relativeState } from '../core'
import type { Borrowed, Ephemeris, Ship, State, Vec3 } from '../core/contracts'

type Coast = (start: Borrowed<Ship>, epoch: number, seconds: number, out: State) => string

function assign(out: Vec3, input: Readonly<Vec3>) {
  out.x = input.x
  out.y = input.y
  out.z = input.z
}

function copy(out: Ship, input: Borrowed<Ship>) {
  assign(out.position, input.position)
  assign(out.velocity, input.velocity)
  assign(out.angularVelocity, input.angularVelocity)
  out.frameId = input.frameId
  const q = input.attitude
  out.attitude.x = q.x
  out.attitude.y = q.y
  out.attitude.z = q.z
  out.attitude.w = q.w
  out.dryMass = input.dryMass
  out.fuel = input.fuel
  out.heat = input.heat
  out.deltaV = input.deltaV
  out.integrity = input.integrity
  out.hold = input.hold
  out.landed = input.landed
}

function component(
  key: keyof Pick<Vec3, 'x' | 'y' | 'z'>,
  a: State,
  b: State,
  out: State,
  seconds: number,
  u: number,
) {
  // Difference form avoids cancellation in the derivative at large offsets.
  const start = a.position[key]
  const travel = b.position[key] - start
  const left = seconds * a.velocity[key]
  const right = seconds * b.velocity[key]
  const c = 3 * travel - 2 * left - right
  const d = left + right - 2 * travel
  out.position[key] = start + u * (left + u * (c + u * d))
  out.velocity[key] = (left + u * (2 * c + 3 * u * d)) / seconds
}

/**
 * Each accepted tick stores two independent inertial endpoints. Advance and
 * sample only the presentation ephemeris here. The caller supplies an
 * independent W4 coast evaluator for longer arcs.
 */
export function createPresentation(tree: Ephemeris, initial: Ship, epoch: number, coast: Coast) {
  let a = structuredClone(initial)
  let b = structuredClone(initial)
  const ship = structuredClone(initial)
  const view = { time: epoch, ship }
  const qa = new Quaternion()
  const qb = new Quaternion()
  const qaToB = new Quaternion()
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  let start = epoch
  let end = epoch
  let longArc = false

  function reset(current: Ship, time: number) {
    copy(a, current)
    copy(b, current)
    start = end = time
    longArc = false
  }

  function push(current: Ship, time: number, coasting: boolean) {
    if (!Number.isFinite(time) || time < end) throw new RangeError('Non-monotonic simulation')
    const reuse = a
    a = b
    b = reuse
    copy(b, current)
    start = end
    end = time
    longArc = coasting && end - start > 8
    if (!longArc && a.frameId !== b.frameId) {
      tree.sample(start)
      relativeState(tree.frame(a.frameId), tree.frame(b.frameId), offset)
      a.position.x += offset.position.x
      a.position.y += offset.position.y
      a.position.z += offset.position.z
      a.velocity.x += offset.velocity.x
      a.velocity.y += offset.velocity.y
      a.velocity.z += offset.velocity.z
      a.frameId = b.frameId
    }
  }

  function sample(u: number) {
    if (!(u >= 0 && u <= 1)) throw new RangeError('Invalid interpolation fraction')
    const seconds = end - start
    view.time = start + u * seconds
    tree.sample(view.time)
    copy(ship, b)
    if (seconds === 0 || u === 1) return view
    if (u === 0) {
      copy(ship, a)
      return view
    }
    if (longArc) {
      ship.frameId = coast(a, start, u * seconds, ship)
    } else {
      component('x', a, b, ship, seconds, u)
      component('y', a, b, ship, seconds, u)
      component('z', a, b, ship, seconds, u)
    }
    qaToB.slerpQuaternions(qa.copy(a.attitude), qb.copy(b.attitude), u).normalize()
    const q = ship.attitude
    q.x = qaToB.x
    q.y = qaToB.y
    q.z = qaToB.z
    q.w = qaToB.w
    ship.fuel = a.fuel + u * (b.fuel - a.fuel)
    ship.deltaV = a.deltaV + u * (b.deltaV - a.deltaV)
    ship.heat = a.heat + u * (b.heat - a.heat)
    ship.integrity = a.integrity + u * (b.integrity - a.integrity)
    return view
  }
  return { sample, push, reset }
}
