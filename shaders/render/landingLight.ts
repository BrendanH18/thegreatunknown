import { Matrix3, Matrix4, Quaternion, Vector3, type Node, type Object3D } from 'three/webgpu'
import { Fn, If, float, mix, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import { bodyRotation, relativePosition } from '../../src/core/frames'
import type { Frame, Session } from '../../src/core/contracts'
import { walkAxes } from '../../src/render/walkAxes'
import { nightView } from './nightView'

type V = Node<'vec3'>

// Each rotating globe has its own receiver. The ordinary flight owner
// registers it before the worker terrain compiles its near material.
export const receivers = new WeakMap<Object3D, ReturnType<typeof landingLight>>()

/** Solar projection in ship coordinates. A small set of silhouette
 * primitives gives Low the same landing cues without a second depth map.
 * Evaluate at the actual terrain fragment, including on inclined ground. */
export function landingLight() {
  const origin = uniform(new Vector3())
  const local = uniform(new Matrix3())
  const light = uniform(new Vector3())
  const strength = uniform(0)
  const day = uniform(0)
  const power = uniform(0)
  const lamp = uniform(new Vector3())
  const beam = uniform(new Vector3())
  const night = uniform(0)
  const overlay = nightView()
  const spin = new Quaternion()
  const inverse = new Quaternion()
  const matrix = new Matrix4()
  const up = new Vector3()
  const eye = new Vector3()
  function update(
    session: Session,
    position: Vector3,
    sun: Vector3,
    illuminates: boolean,
    observer: Frame,
    rings = 0,
  ) {
    const { flight } = session
    const { ship, primary, time, excursion } = flight
    const height = flight.clearance ?? flight.altitude
    strength.value = illuminates ? Math.max(0, Math.min(1, (180 - height) / 80)) : 0
    night.value = 0
    const visible = illuminates ? rings : 0
    if (!visible) overlay.update(0, height, up)
    if (!strength.value && !excursion && !visible) return
    bodyRotation(primary.body, time, spin)
    origin.value.copy(position).applyQuaternion(inverse.copy(spin).invert())
    if (visible) overlay.update(visible, height, up.copy(ship.position).applyQuaternion(inverse))
    if (excursion) {
      const { walker } = excursion
      walkAxes(walker, up, beam.value)
      relativePosition(observer, primary.frame, eye)
      eye.applyQuaternion(inverse)
      lamp.value
        .copy(up)
        .multiplyScalar(primary.body.radius + walker.altitude + 1.74)
        .sub(eye)
      beam.value.addScaledVector(up, -0.32).normalize()
      night.value = Math.min(1, Math.max(0, 1 - up.applyQuaternion(spin).dot(sun) * 6))
    }
    if (!strength.value) return
    inverse.copy(ship.attitude).invert()
    day.value = Math.max(0, Math.min(1, up.copy(ship.position).normalize().dot(sun) * 24))
    light.value.copy(sun).applyQuaternion(inverse)
    local.value.setFromMatrix4(matrix.makeRotationFromQuaternion(inverse.multiply(spin)))
    power.value = ship.fuel > 0 ? Math.sqrt(flight.controls.throttle) : 0
  }

  // One combined pool for the two helmet lamps. Ground points and the
  // light share eye-relative metres in rotating axes, even 1 km from home.
  function suit(point: V) {
    return Fn(() => {
      const energy = float(0).toVar()
      If(night.greaterThan(0), () => {
        const delta = point.sub(lamp).toVar()
        const d2 = delta.dot(delta).max(0.01)
        const cone = smoothstep(0.68, 0.98, delta.dot(beam).div(d2.sqrt()))
        const spill = float(0.34).div(d2.mul(0.22).add(1))
        const spot = cone.mul(0.68).div(d2.mul(0.042).add(1))
        energy.assign(
          spill
            .add(spot)
            .mul(night)
            .mul(smoothstep(400, 900, d2).oneMinus()),
        )
      })
      return energy
    })()
  }

  function shade(colour: V, point: V) {
    // Orthographic silhouettes of the pressure vessel, tanks and arrays.
    const project = (p: V) => p.sub(light.mul(p.dot(light)))
    const delta = point.sub(origin)
    const effect = Fn(() => {
      const result = vec4(0, 0, 0, 1).toVar()
      If(strength.greaterThan(0).and(delta.dot(delta).lessThan(260 * 260)), () => {
        const p = local.mul(delta).toVar()
        const q = project(p).toVar()
        function capsule(a: V, b: V, radius: number) {
          const start = project(a)
          const span = project(b).sub(start)
          const u = q.sub(start)
          const t = u.dot(span).div(span.dot(span).max(0.0001)).saturate()
          return u.sub(span.mul(t)).length().sub(radius)
        }
        let shadow = capsule(vec3(0, 0.24, -6.6), vec3(0, 0.24, 4.6), 1.35)
        for (const side of [-1, 1]) {
          shadow = shadow.min(capsule(vec3(side * 4, -0.62, -3), vec3(side * 4, -0.62, 4), 0.98))
          shadow = shadow.min(
            capsule(vec3(side * 4.7, -0.6, 1.6), vec3(side * 8.1, 1.1, 4.14), 0.74),
          )
          shadow = shadow.min(capsule(vec3(side, 0, 2), vec3(side * 4, -0.6, 2.6), 0.36))
          for (const y of [-1, 1]) {
            const sole = vec3(side * 3, y * 3, 7.75)
            shadow = shadow
              .min(capsule(vec3(side * 1.05, 0.24 + y * 0.86, 3.6), sole, 0.11))
              .min(q.sub(project(sole)).length().sub(0.4))
          }
        }
        const along = p.dot(light).negate()
        const penumbra = along.max(0).mul(0.009).add(0.09)
        const projected = smoothstep(penumbra.negate(), penumbra, shadow)
          .oneMinus()
          .mul(smoothstep(-2, 1, along))
          .mul(smoothstep(165, 250, along).oneMinus())
          .mul(day)
        const foot = p.xy.abs().sub(3).length()
        const occlusion = smoothstep(0.35, 1.25, foot)
          .oneMinus()
          .mul(smoothstep(0, 1.2, p.z.sub(8).abs()).oneMinus())
        const d = p.xy.dot(p.xy).add(p.z.sub(6).pow2().mul(0.5))
        const contact = float(1).div(d.mul(0.045).add(1))
        const shade = projected.mul(0.84).max(occlusion.mul(0.83)).max(contact.mul(0.45))
        // Warm work lights stay visible in eclipse. A live jet adds cool
        // light beneath the nozzles. Neither follows the camera.
        const throwDistance = p.z.sub(6).max(0)
        const width = throwDistance.mul(0.27).add(4.2)
        const beam = float(1)
          .div(p.xy.dot(p.xy).div(width.pow2()).add(1))
          .pow2()
          .div(throwDistance.mul(0.05).add(1))
          .mul(occlusion.mul(0.88).oneMinus())
        const lamps = vec3(0.51, 0.47, 0.4).mul(day.oneMinus()).mul(beam)
        const plume = vec3(0.18, 0.35, 0.67).mul(power).mul(contact.pow2())
        result.assign(vec4(lamps.add(plume).mul(strength), shade.mul(strength).oneMinus()))
      })
      return result
    })()
    // Keep the texture nodes in the public graph for admission accounting.
    // Dim the work lights under the night view, or they wash out its rings.
    const view = overlay.scan(delta)
    return mix(colour, view.rgb, view.a)
      .mul(effect.w)
      .add(effect.rgb.mul(view.a.mul(0.8).oneMinus()))
  }
  const receiver = {
    update,
    suit,
    shade,
    stats: overlay.stats,
    bind(root: Object3D) {
      receivers.set(root, receiver)
    },
  }
  return receiver
}
