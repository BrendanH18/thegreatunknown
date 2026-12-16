import { Mesh, PlaneGeometry, Quaternion, Vector3, type PerspectiveCamera } from 'three/webgpu'
import { bodyRotation } from '../core'
import type { Vec3, Voyage } from '../core/contracts'
import { createEphemeris } from '../physics'
import { substellar, surveyCell } from '../universe/anomalies'
import { wait } from '../universe/skyDepth'
import { anomalyMaterial } from '../../shaders/planet/anomaly'

export type Finding = Awaited<ReturnType<typeof surveyCell>>['finds'][number]
const targets = {
  ocean: [0, 14, 0, 0, 1],
  ring: [1, 44, -2, 1, 2],
  rogue: [0, 25, -2, 2, 1],
} as const

// Three narrow Planck bands relative to the solar spectrum per bolometric watt.
// Leave the loss of visible flux at low temperature in the signal.
export function bands(k: number) {
  const channel = (nm: number) =>
    (Math.expm1(14387769 / (nm * 5772)) / Math.expm1(14387769 / (nm * k))) * (5772 / k) ** 4
  return new Vector3(channel(610), channel(550), channel(465))
}

export async function observe(v: Voyage, kind: Finding['kind'], signal: AbortSignal) {
  signal.throwIfAborted()
  const [seed, x, y, slot, index] = targets[kind]
  if (v.authority.seed !== seed) throw Error('Wrong survey seed')
  const id = 'gen/1/' + [x, y, 1].join(',') + '/' + slot + '/disk/p' + index
  const survey = await wait(surveyCell(v, x, y, 1), signal)
  signal.throwIfAborted()
  const found = survey.finds.find((f) => f.bodyId === id && f.kind === kind)
  if (!found) throw Error('Missing survey finding')
  const f = found
  const resolved = await v.body(id, signal)
  const host = await v.authority.star(f.starId, signal)
  if (
    !host ||
    !resolved ||
    resolved.parentId !== host.id ||
    resolved.radius !== f.radius ||
    resolved.mass !== f.mass
  )
    throw Error('Mismatched discovery')
  const body = resolved,
    star = host
  const system = v.system(star)
  const tree = f.kind === 'rogue' ? null : createEphemeris(system)
  const offset = tree?.frame(body.id).position
  const rotation = new Quaternion(),
    sun = new Vector3(),
    centre = new Vector3(),
    inverse = new Quaternion()
  const state = { rotation, sun, centre, flux: 0, melt: 0, angular: 0 }
  // Borrowed until the next sample. Keep the inertial stellar offset
  // out of both relative lighting and view geometry.
  function at(time: number) {
    if (!Number.isFinite(time)) throw RangeError('Bad epoch')
    if (f.kind === 'rogue') {
      // C1103 is a detached J2000 analogue. No inherited attitude or orbit.
      if (time !== 0) throw RangeError('Rogue requires epoch zero')
      centre.copy(f.position)
    } else {
      tree!.sample(time)
      const p = offset!
      centre.copy(star.position).add(p)
      bodyRotation(body, time, rotation)
      const d = Math.hypot(p.x, p.y, p.z)
      state.flux = f.nearFlux * (body.orbit!.periapsis / d) ** 2
      state.angular = system.bodies[0]!.radius / d
      if (f.kind === 'ocean') {
        substellar(body, time, p, sun)
        state.melt =
          (0.61 * 5.670374419e-8 * 273.15 ** 4 - f.tidal - (0.7 * state.flux * 0.75) / 4) /
          (0.7 * state.flux * 0.25)
      } else sun.copy(p).normalize().negate().applyQuaternion(inverse.copy(rotation).invert())
    }
    return state
  }
  const sample = await v.sample(at(0).centre, f.kind === 'rogue' ? '' : star.id, signal)
  signal.throwIfAborted()
  return { f, body, system, sample, at }
}

// One private screen pass after the background. Borrow the scene, catalogue
// and camera. The caller supplies a perspective and inertial offsets.
export function createAnomaly(model: Awaited<ReturnType<typeof observe>>, signal: AbortSignal) {
  signal.throwIfAborted()
  const { f, body, system } = model
  const spectrum = f.kind === 'rogue' ? new Vector3() : bands(system.bodies[0]!.temperature)
  const u = anomalyMaterial(f, body.atmosphere)
  const root = new Mesh(new PlaneGeometry(2, 2), u.material)
  root.frustumCulled = false
  root.renderOrder = 1
  const inverse = new Quaternion()
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    signal.removeEventListener('abort', dispose)
    root.removeFromParent()
    root.geometry.dispose()
    root.material.dispose()
  }
  signal.addEventListener('abort', dispose)
  function update(
    time: number,
    eye: Vec3,
    camera: PerspectiveCamera,
    mode: 'visible' | 'altimeter' | 'mask' | 'clear' = 'visible',
  ) {
    if (disposed) throw Error('Retired survey')
    if (mode === 'altimeter' && f.kind !== 'rogue') throw Error('Expected rogue')
    const s = model.at(time)
    inverse.copy(s.rotation).invert()
    u.eye.value.copy(eye).applyQuaternion(inverse).divideScalar(f.radius)
    const range = u.eye.value.length()
    if (!(range > 1 && Number.isFinite(range))) throw RangeError('Invalid orbital eye')
    inverse.multiply(camera.quaternion)
    const m = camera.projectionMatrix.elements
    // Include an off-axis principal point, matching the catalogue projection.
    u.forward.value.set(m[8] / m[0], m[9] / m[5], -1).applyQuaternion(inverse)
    u.right.value.set(1 / m[0], 0, 0).applyQuaternion(inverse)
    u.up.value.set(0, 1 / m[5], 0).applyQuaternion(inverse)
    u.sun.value.copy(s.sun)
    u.beam.value.copy(spectrum).multiplyScalar(s.flux / 1361)
    u.melt.value = s.melt
    u.angular.value = s.angular
    u.mask.value = Number(mode === 'mask')
    u.instrument.value = Number(mode === 'altimeter')
    u.shadows.value = Number(mode !== 'clear')
    return s.centre
  }
  return {
    root,
    gain: u.gain,
    bounds: u.bounds,
    update,
    dispose,
    stats: () => ({
      disposed,
      geometryBytes: disposed ? 0 : 140,
      textures: 0,
      draws: disposed ? 0 : 1,
      irradianceRGB: u.beam.value.toArray(),
      instrument: !!u.instrument.value,
    }),
  }
}
