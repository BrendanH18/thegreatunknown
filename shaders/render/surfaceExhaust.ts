import { BackSide } from 'three/webgpu'
import { interval } from '../../tools/worlds/plume-depth/interval.mjs'
import { AdditiveBlending, BoxGeometry, MeshBasicNodeMaterial } from 'three/webgpu'
import { Fn, Loop, exp, float, mix, modelWorldMatrixInverse, uniform, vec3, vec4 } from 'three/tsl'

// Local units are nozzle radii. Integrate optically thin emission from
// the first visible point to the far wall, including end-on views.
export function exhaust() {
  const power = uniform(0)
  const pressure = uniform(0)
  const phase = uniform(0)
  const geometry = new BoxGeometry(8, 8, 12).translate(0, 0, 6)
  const material = new MeshBasicNodeMaterial({
    side: BackSide,
    forceSinglePass: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  material.colorNode = Fn(() => {
    const eye = modelWorldMatrixInverse.mul(vec4(0, 0, 0, 1)).xyz
    const { dir, start, step } = interval(material, eye)
    const length = mix(11.7, 7.5, pressure).mul(power.mul(0.66).add(0.34))
    const flux = vec3(0).toVar()
    Loop(32, ({ i }) => {
      const q = start.add(dir.mul(step.mul(float(i).add(0.5))))
      const z = q.z.max(0)
      const t = z.div(length).clamp()
      const fade = t.oneMinus().pow(2)
      // Expanding plume in vacuum, tighter shock cells in dense gas.
      const wave = z.mul(4.8).add(phase.sin().mul(0.25)).cos().mul(pressure)
      const width = z
        .mul(mix(0.175, 0.009, pressure))
        .add(0.69)
        .add(wave.mul(0.16))
      const r2 = q.xy.dot(q.xy).div(width.mul(width))
      const core = exp(r2.mul(-3.8))
        .mul(exp(z.mul(-0.85)))
        .mul(7)
      const halo = exp(r2.mul(-1.85)).mul(wave.oneMinus()).div(width)
      const emission = vec3(0.96, 1.55, 2)
        .mul(core)
        .add(vec3(0.045, 0.19, 0.72).mul(halo))
      flux.addAssign(emission.mul(fade))
    })
    return flux.mul(step).mul(power)
  })()
  return { geometry, material, power, pressure, phase }
}
