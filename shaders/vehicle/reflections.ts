import { Color, Vector3, type Node } from 'three/webgpu'
import {
  attribute,
  mix,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  reflect,
  uniform,
  uv,
  vec3,
  vertexColor,
} from 'three/tsl'
import { arrayLayout, bells, workLights } from '../../src/render/skiff'

// A conductor narrower than a pixel contributes its fractional coverage.
// The unresolved grid tends towards its average, even on the compact preset.
function wire(coordinate: Node<'float'>, coverage: number) {
  const pixel = coordinate.fwidth().max(0.0001)
  const d = coordinate.add(0.5).fract().sub(0.5).abs()
  const local = pixel
    .add(coverage)
    .mul(0.5)
    .sub(d)
    .div(pixel)
    .clamp(0, pixel.reciprocal().mul(coverage).min(1))
  return mix(local, coverage, pixel.smoothstep(0.45, 1))
}

/** An angular approximation to the reflected sky. The material and the
 * vehicle each see the same primary, terminator and sun direction. */
export function reflections(power: Node<'float'>, relief?: Node<'float'>) {
  const shine = uniform(new Color(0))
  const down = uniform(new Vector3())
  const sun = uniform(new Vector3())
  const sunlight = uniform(1)
  const horizon = uniform(0)
  const beacon = uniform(0)
  const base = attribute('finish', 'vec4')
  const light = base.z.mul(relief ? 4 : 1)
  const dye = vertexColor().rgb
  const colour = relief ? dye.mul(relief) : dye
  const incident = positionWorld.normalize()
  const ray = reflect(incident, normalWorld)
  const rough = base.y
  const metal = base.x
  const edge = ray.dot(down).sub(horizon)
  const width = rough.pow2().mul(0.8).add(0.055).max(edge.fwidth().mul(0.7))
  const disc = edge.smoothstep(width.negate(), width)
  const limb = edge.abs().div(width).oneMinus().max(0).pow2()
  const hot = ray.dot(sun).smoothstep(0.63, 0.98)
  const scatter = mix(vec3(0.27, 0.62, 1), vec3(1, 0.48, 0.18), hot)
  const environment = disc.mul(0.42).add(0.075).add(scatter.mul(limb).mul(0.84)).mul(shine)
  const cosine = incident.dot(normalWorld).abs().saturate()
  const grazing = cosine.oneMinus().pow(5)
  // The rolled plates catch a thin warm edge when backlit. Separate the
  // direct, shadowed highlight from the softer grazing reflection.
  const incidence = normalWorld.dot(sun)
  const tangent = cosine
    .oneMinus()
    .pow2()
    .mul(sunlight)
    .mul(incident.dot(sun).smoothstep(0.23, 0.86))
  const rim = vec3(1.9, 0.65, 0.16).mul(incidence.smoothstep(0, 0.25)).mul(tangent)
  const glancing = vec3(0.82, 0.25, 0.052).mul(incidence.smoothstep(-0.155, 0.29)).mul(tangent)
  const glass = rough.smoothstep(0.16, 0.26).oneMinus()
  const baseReflect = mix(vec3(0.036).add(glass.mul(0.09)), colour, metal)
  const reflectance = mix(baseReflect, vec3(1), grazing.mul(rough.oneMinus()))
  // Retain a thin cool edge in eclipse. This is part of the silhouette
  // visibility aid and independent of the physically lit planetary cap.
  const safety = vec3(0.015, 0.024, 0.04).mul(grazing.add(metal.mul(0.17)))
  const reflection = environment.mul(reflectance).add(safety).add(glancing)
  const lamps = light.max(0).add(base.w.negate().max(0).mul(beacon))
  let emission = colour.mul(lamps).add(reflection)
  if (relief) {
    const { inset, pitch, chord, taper } = arrayLayout
    const v = uv().y.div(
      uv()
        .x.mul(-pitch * taper)
        .add(chord - taper * inset)
        .max(0.2),
    )
    const bars = wire(uv().x.mul(2), 0.042)
      .add(wire(v.mul(8), 0.065))
      .min(1)
    // A shallow bow in the protective film sends a narrow, angled
    // reflection across the dark glass as the viewing angle changes.
    const angle = cosine.add(uv().x.mul(0.044)).sub(v.mul(0.18))
    const glint = angle.sub(0.64).abs().smoothstep(0, 0.097).oneMinus()
    const coating = vec3(0.002, 0.005, 0.012).add(vec3(0.034, 0.054, 0.082).mul(glint))
    const conductor = mix(coating, vec3(0.096, 0.117, 0.145), bars)
    emission = emission.add(conductor.mul(shine).mul(base.w.max(0)))
  }

  // Fold the mirrored pods onto the same light sources. A little light
  // on each housing gives the white strips a visible mount in eclipse.
  const x = positionLocal.x.abs()
  const [main, , side] = bells
  const centre = x.lessThan(side[0] / 2)
  const point = vec3(x, positionLocal.yz)
  const fixture = centre.select(vec3(...workLights[0]), vec3(...workLights[1])).sub(point)
  const d2 = fixture.dot(fixture)
  const pool = d2.oneMinus().max(0).pow2().div(d2.add(0.045))
  emission = emission.add(vec3(0.0028, 0.0053, 0.007).mul(pool))

  // Local spill from the nearest bell. The bright region is just aft of
  // its throat. Gate by axial depth to avoid lighting through the tank.
  const port = centre.select(vec3(main[0], main[1], main[2]), vec3(side[0], side[1], side[2]))
  const delta = port.sub(point).add(vec3(0, 0, 0.63))
  const facing = delta.dot(vec3(normalLocal.x.mul(positionLocal.x.sign()), normalLocal.yz))
  const spill = facing
    .max(0)
    .mul(delta.z.smoothstep(1.75, 3.55).oneMinus())
    .div(delta.dot(delta).add(0.45))
  const liner = light.negate().max(0)
  const hotRing = liner.smoothstep(0.8, 1.2)
  const heat = mix(vec3(0.17, 0.54, 1), vec3(1.05, 0.26, 0.055), hotRing).mul(liner)
  const flame = heat.add(vec3(0.065, 0.2, 0.39).mul(spill)).mul(power)
  return { shine, down, sun, sunlight, horizon, beacon, rim, emission: emission.add(flame) }
}
