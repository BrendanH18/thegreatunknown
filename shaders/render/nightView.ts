import { Vector3, type Node } from 'three/webgpu'
import {
  Fn,
  If,
  cross,
  dFdx,
  dFdy,
  float,
  fwidth,
  mix,
  normalize,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl'
import type { Vec3 } from '../../src/core/contracts'

type V = Node<'vec3'>

/** False-colour ground for a landing in the dark. Rings mark horizontal
 * range from the point below the ship and a spoke points north. The relief
 * comes from the drawn surface itself, so it needs no sunlight. */
export function nightView() {
  const amount = uniform(0)
  const spacing = uniform(5)
  const height = uniform(0)
  const up = uniform(new Vector3())
  const east = uniform(new Vector3())
  const north = uniform(new Vector3())

  /** Colour and weight at a point relative to the ship, in body axes. */
  function scan(delta: V) {
    return Fn(() => {
      const result = vec4(0).toVar()
      If(amount.greaterThan(0), () => {
        // Work in ring spacings, so every scale keeps the same line weights.
        const x = delta.dot(east).div(spacing).toVar()
        const y = delta.dot(north).div(spacing).toVar()
        const r = x.mul(x).add(y.mul(y)).sqrt().toVar()
        const face = normalize(cross(dFdx(delta), dFdy(delta))).toVar()
        // The two graphics backends step down the screen in opposite directions.
        const grade = face.dot(east).mul(face.dot(up).sign())
        const rise = delta.dot(up).add(height).div(spacing)
        const bed = mix(
          vec3(0.01, 0.021, 0.048),
          vec3(0.027, 0.105, 0.132),
          smoothstep(-0.3, 0.3, rise),
        ).mul(grade.mul(4).add(0.68).clamp(0.3, 1.1))

        const blur = fwidth(r).max(0.001)
        const ring = smoothstep(float(0), blur.mul(1.08), r.add(0.5).fract().sub(0.5).abs())
          .oneMinus()
          .mul(smoothstep(0.13, 0.48, blur).oneMinus())
        const first = smoothstep(0.7, 0.9, r).mul(smoothstep(1.1, 1.3, r).oneMinus())
        const scale = mix(vec3(0.055, 0.18, 0.225), vec3(0.17, 0.42, 0.39), first)
        const spoke = smoothstep(0, fwidth(x).max(0.012), x.abs())
          .oneMinus()
          .mul(smoothstep(0, 0.6, y))
        // Eight short divisions on the first ring.
        const axis = x.abs().min(y.abs()).min(x.abs().sub(y.abs()).abs().mul(0.7071))
        const tick = smoothstep(0, fwidth(axis).max(0.014), axis)
          .oneMinus()
          .mul(smoothstep(0.06, 0.088, r.sub(1).abs()).oneMinus())
        const sensor = mix(
          mix(bed, scale, ring.mul(0.78)),
          vec3(0.18, 0.55, 0.52),
          spoke.mul(0.55).max(tick),
        )
        result.assign(vec4(sensor, amount.mul(smoothstep(3, 23, r).oneMinus())))
      })
      return result
    })()
  }

  return {
    scan,
    /** Ring spacing in metres, or zero to hide the view. Vectors use body axes. */
    update(rings: number, clearance: number, radial: Readonly<Vec3>) {
      amount.value = rings > 0 ? Math.max(0, Math.min(1, (2000 - clearance) / 400)) : 0
      if (!amount.value) return
      spacing.value = rings
      height.value = clearance
      up.value.copy(radial).normalize()
      const { x, y } = up.value
      if (Math.hypot(x, y) < 1e-8) east.value.set(0, 1, 0)
      else east.value.set(-y, x, 0).normalize()
      north.value.crossVectors(up.value, east.value)
    },
    stats: () => ({ nightView: amount.value }),
  }
}
