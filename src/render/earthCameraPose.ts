import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { relativeState } from '../core'
import type { Body, Session, Voyage } from '../core/contracts'
import { propagate } from '../physics'
import type { TerrainSample } from '../planet/ground/view'
import { solarSystem } from '../universe/sol'
import { daylight } from './sky'
import { checkEarth } from './uploads/earthLoansBudget'

export interface EarthFrame {
  sample: TerrainSample
  width: number
  height: number
  session?: Session
  /** Radians about local Y then X. Does not move the observer. */
  look?: { yaw: number; pitch: number }
  exposure?: number
  clearAir?: boolean
}

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const sun = sol.bodies[0]!

function checkSun(body: Body) {
  if (
    body.id !== sun.id ||
    body.kind !== 'star' ||
    body.parentId !== null ||
    body.mu !== sun.mu ||
    body.radius !== sun.radius ||
    body.temperature !== sun.temperature
  )
    throw RangeError('Expected the Sol light source')
}

export function checkSystem(body: Body, star: Body, voyage: Voyage) {
  checkEarth(body)
  checkSun(star)
  checkEarth(voyage.sol.bodies.find((b) => b.id === 'earth')!)
  checkSun(voyage.sol.bodies[0]!)
  if (voyage.sol.star.id !== 'sun' || voyage.authority.homeId !== 'sun')
    throw RangeError('Expected a Sol voyage')
}

function controlsValid({ flight: { ship, controls, density } }: Session) {
  const a = ship.attitude
  return (
    density >= 0 &&
    controls.throttle >= 0 &&
    controls.throttle <= 1 &&
    Math.abs(Math.hypot(a.x, a.y, a.z, a.w) - 1) < 1e-5
  )
}
export function earthPose() {
  const camera = new PerspectiveCamera(42, 1, 0.02, 1e10)
  const state = { position: new Vector3(), velocity: new Vector3() }
  const eye = new Vector3(),
    down = new Vector3(),
    light = new Vector3()
  const current: number[] = [],
    prior: number[] = []
  // Compare values, never retain mutable flight snapshots across a warm or fence.
  function update(input: EarthFrame) {
    const { sample, width, height, session, look, exposure = 1 } = input
    const { observer, primary, source, camera: base, time } = sample
    const yaw = look?.yaw ?? 0,
      pitch = look?.pitch ?? 0
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width < 1 ||
      height < 1 ||
      width * height > 2048 * 1024 ||
      height !== sample.pixelHeight ||
      !(Math.abs(base.aspect - width / height) < 1e-8) ||
      !base.isPerspectiveCamera ||
      base.parent ||
      base.position.lengthSq() !== 0 ||
      base.view?.enabled ||
      base.filmOffset ||
      !(Math.abs(base.quaternion.lengthSq() - 1) < 1e-6) ||
      !(base.getEffectiveFOV() > 0 && base.getEffectiveFOV() < 150) ||
      !(exposure > 0 && exposure <= 16) ||
      !Number.isFinite(time + yaw + pitch)
    )
      throw RangeError('Invalid Earth camera or dimensions')
    if (
      primary.id !== 'earth' ||
      source.id !== 'sun' ||
      observer.parent !== primary ||
      primary.parent !== source
    )
      throw RangeError('Expected an Earth-relative eye in the Sol tree')
    propagate(earth.orbit!, sun.mu + earth.mu, time, state)
    if (!(
      state.position.distanceTo(primary.position) < 0.01 &&
      state.velocity.distanceTo(primary.velocity) < 1e-6
    ))
      throw RangeError('Earth epoch mismatch')
    relativeState(observer, source, state)
    eye.copy(state.position)
    down.copy(observer.position).negate()
    const altitude = down.length() - earth.radius
    if (!(
      altitude >= 0.1 &&
      altitude <= 4 * earth.radius &&
      Number.isFinite(state.velocity.lengthSq())
    ))
      throw RangeError('Earth eye outside optical range')
    if (session) {
      const { flight, view } = session
      const { ship } = flight
      checkEarth(flight.primary.body)
      checkSun(flight.sources[0]!.body)
      const arm = light.copy(ship.position).distanceTo(observer.position)
      if (
        !controlsValid(session) ||
        flight.time !== time ||
        flight.primary.frame !== primary ||
        flight.sources[0]!.frame !== source ||
        ship.frameId !== 'earth' ||
        !(view === 'cockpit' ? arm < 0.001 : arm >= 12 && arm <= 400)
      )
        throw RangeError('Detached flight camera')
    }
    camera.fov = base.getEffectiveFOV()
    camera.aspect = width / height
    camera.quaternion.copy(base.quaternion).normalize()
    camera.rotateY(yaw)
    camera.rotateX(pitch)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const q = camera.quaternion
    current.length = 0
    current.push(
      time,
      width,
      height,
      down.x,
      down.y,
      down.z,
      q.x,
      q.y,
      q.z,
      q.w,
      camera.fov,
      exposure,
      Number(!!input.clearAir),
    )
    if (session) {
      const { ship, controls, density } = session.flight
      const p = ship.position,
        a = ship.attitude
      current.push(
        session.view === 'cockpit' ? 1 : session.view === 'photo' ? 2 : 0,
        p.x,
        p.y,
        p.z,
        a.x,
        a.y,
        a.z,
        a.w,
        ship.fuel,
        controls.throttle,
        density,
        Number(session.settings.reducedMotion),
        Number(session.settings.preset === 'low'),
      )
    }
    if (!current.every(Number.isFinite)) throw RangeError('Invalid Earth state')
    return daylight(sun, light.copy(eye).negate(), earth, down)
  }
  return {
    camera,
    eye,
    update,
    unchanged: () => prior.length === current.length && current.every((n, i) => n === prior[i]),
    accept() {
      prior.length = 0
      prior.push(...current)
    },
  }
}
