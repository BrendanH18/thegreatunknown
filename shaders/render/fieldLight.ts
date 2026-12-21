import { MeshBasicNodeMaterial, Vector2, Vector3, Vector4, type Node } from 'three/webgpu'
import {
  attribute,
  mix,
  mx_noise_float,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionWorld,
  reflect,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'

/** A single finish for the suit and its surroundings. Keep the existing
 * ship light list and its cached shadow map stable during an excursion. */
export function fieldLight() {
  const material = new MeshBasicNodeMaterial()
  const up = uniform(new Vector3())
  const sun = uniform(new Vector3())
  const origin = uniform(new Vector3())
  const axis = uniform(new Vector3())
  const day = uniform(1)
  const lampPower = uniform(0)
  const geology = uniform(new Vector4())
  const paint = attribute('paint', 'vec4')
  const surface = paint.a.mul(255).round()
  const pigment = paint.rgb.pow(2.2)
  const n = normalWorld
  const eye = positionWorld.normalize()
  const reflected = reflect(eye, n)
  const rim = eye.dot(n).abs().saturate().oneMinus().pow(3)
  const glint = reflected.dot(sun).saturate()
  const key = n.dot(sun).max(0).mul(day)
  const fill = n.dot(up).mul(0.068).add(0.135).mul(day.mul(0.53).add(0.71))
  const bounce = vec3(0.68, 0.8, 1).mul(fill.add(rim.mul(0.18)))

  // The two helmet lamps share a cone beyond the faceplate. Use the
  // true lamp-to-fragment vector so a rock goes dark as the pilot turns.
  const delta = positionWorld.sub(origin)
  const ray = delta.normalize()
  const light = smoothstep(0.68, 0.98, ray.dot(axis))
    .mul(n.dot(ray).negate().max(0))
    .mul(lampPower)
    .mul(24)
    .div(delta.dot(delta).add(3))
  const direct = vec3(1, 0.89, 0.76).mul(key.mul(1.33).add(light))
  const metal = surface.equal(1).or(surface.equal(6))
  const specular = metal.select(glint.pow(48).mul(1.7), glint.pow(12).mul(0.052))
  // Preserve each sample's layers on ice, basalt and dust. Only the
  // exposed mineral faces take on the local substrate colour.
  const mineral = surface.greaterThan(4)
  const value = pigment.dot(vec3(0.21, 0.72, 0.07)).sqrt()
  const stain = mix(pigment, geology.rgb.mul(value), geology.a)
  // Grain stays attached to the part. Taper it before individual
  // threads or grains become smaller than a screen pixel.
  const pixel = positionLocal.fwidth().length()
  const grit = mx_noise_float(positionLocal.mul(98)).mul(smoothstep(0.005, 0.018, pixel).oneMinus())
  const folds = mx_noise_float(positionLocal.mul(vec3(17, 42, 21))).mul(
    smoothstep(0.016, 0.06, pixel).oneMinus(),
  )
  const relief = grit.mul(0.17).add(folds.mul(0.14)).mul(mineral.select(2.1, 1))
  const lit = mineral
    .select(stain, pigment)
    .mul(bounce.add(direct))
    .mul(relief.add(0.93))
    .add(specular.mul(day))
    .add(metal.select(rim.mul(0.13).add(reflected.dot(up).abs().oneMinus().pow(9).mul(0.14)), 0))

  // Reflect the local horizon and Sun across the spherical gold coating.
  // Integrate the thin, bright line at the horizon over a screen pixel.
  const elevation = reflected.dot(up)
  const width = elevation.fwidth().max(0.035)
  const ground = smoothstep(width.negate(), width, elevation).oneMinus()
  const edge = elevation.abs().div(width).oneMinus().max(0)
  const sky = mix(vec3(0.08, 0.12, 0.19), vec3(0.004, 0.007, 0.014), smoothstep(0, 0.6, elevation))
  const ochre = mix(
    vec3(1.18, 0.55, 0.122),
    vec3(0.109, 0.043, 0.009),
    elevation.negate().saturate().sqrt(),
  )
  const soil = ochre.mul(folds.mul(0.22).add(grit.mul(0.17)).add(1))
  const tint = mix(sky, soil, ground)
  const visor = tint
    .mul(day.mul(0.84).add(0.16))
    .add(
      vec3(1, 0.66, 0.28).mul(
        edge.mul(0.61).add(glint.pow(310).mul(9)).add(glint.pow(19).mul(0.34)).mul(day),
      ),
    )
    .add(vec3(0.39, 0.59, 0.84).mul(rim))
  const bulb = pigment.mul(lampPower.mul(6).add(0.27))
  const gear = surface.equal(3).select(bulb, surface.equal(2).select(visor, lit))
  material.colorNode = surface.equal(4).select(pigment.mul(2.7), gear)
  // Only the visor's active guide remains legible through an intervening
  // wing or ridge. Ordinary outcrops and their small cues obey scene depth.
  const guide = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  guide.colorNode = pigment.mul(2.7)
  return { material, guide, sun, up, day, lampPower, geology, origin, axis }
}

/** Only shade the small tangent patch underneath the walker. Sun
 * projection and ambient boot contact are independent in darkness. */
export function fieldShadow() {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const boots = uniform(new Vector4())
  const support = uniform(new Vector2())
  const cast = uniform(new Vector2())
  const amount = uniform(0)
  const point = positionGeometry.xz
  function stroke(a: Node<'vec2'>, b: Node<'vec2'>, r: number) {
    const span = b.sub(a)
    const v = point.sub(a)
    const t = v.dot(span).div(span.dot(span).max(0.0001)).saturate()
    return v.sub(span.mul(t)).length().sub(r)
  }
  const waist = cast.mul(0.97)
  let shape = stroke(waist, cast.mul(1.49), 0.297).min(
    point.sub(cast.mul(1.72)).length().sub(0.215),
  )
  for (const side of [-1, 1]) {
    const foot = side < 0 ? boots.xy : boots.zw
    shape = shape
      .min(stroke(foot, waist.add(vec2(side * 0.12, 0)), 0.117))
      .min(
        stroke(waist.add(vec2(side * 0.36, -0.1)), cast.mul(1.34).add(vec2(side * 0.26, 0)), 0.11),
      )
  }
  const footprint = (at: Node<'vec2'>) =>
    point.sub(at).add(vec2(0, 0.05)).mul(vec2(1.65, 1)).length()
  const contact = smoothstep(0.1, 0.38, footprint(boots.xy))
    .oneMinus()
    .mul(support.x)
    .max(smoothstep(0.1, 0.38, footprint(boots.zw)).oneMinus().mul(support.y))
  const shadow = smoothstep(-0.041, 0.077, shape).oneMinus().mul(amount)
  material.opacityNode = shadow.max(contact).mul(0.76)
  material.colorNode = vec3(0.002, 0.004, 0.008)

  const stone = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  stone.opacityNode = smoothstep(0.19, 0.5, point.length()).oneMinus().mul(0.74)
  stone.colorNode = material.colorNode
  return { material, stone, boots, support, cast, amount }
}
