import {
  Color,
  Matrix3,
  Matrix4,
  MeshBasicNodeMaterial,
  Vector3,
  Vector4,
  type Node,
  type Quaternion,
  type Texture,
} from 'three/webgpu'
import {
  cameraFar,
  cameraNear,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  float,
  mix,
  normalize,
  positionGeometry,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  viewZToLogarithmicDepth,
} from 'three/tsl'
import { project } from '../planet/earthSampling'
import { landingLight } from './landingLight'

// Presentation only. Shoreline safety belongs to the landing map.
export function oceanTint(base: Node<'vec3'>) {
  return smoothstep(0.001, 0.004, base.b.sub(base.r.max(base.g))).mul(
    smoothstep(0.008, 0.055, base.r).oneMinus(),
  )
}

/** The orbital triangles fall hundreds of metres below Earth's datum.
 * Intersect the real sphere in metres, factoring the discriminant to
 * preserve the last few centimetres of depth in both graphics backends. */
export function landingGround(noise: Texture, dayMap?: Texture) {
  const material = new MeshBasicNodeMaterial({ transparent: true })
  const lighting = landingLight()
  const axis = uniform(new Vector3())
  const sun = uniform(new Vector3())
  const inverse = uniform(new Matrix3())
  const rotation = new Matrix4()
  const radius = uniform(1)
  const height = uniform(0)
  const tint = uniform(new Color())
  const opacity = uniform(0)
  const phase = uniform(new Vector4())

  const view = normalize(cameraProjectionMatrixInverse.mul(vec4(positionGeometry.xy, 0, 1)).xyz)
  const ray = inverse.mul(cameraWorldMatrix.mul(vec4(view, 0)).xyz)
  const b = ray.dot(axis).negate().mul(radius.add(height))
  const c = height.mul(radius.mul(2).add(height))
  const distance = c.div(b.add(b.pow2().sub(c).max(0).sqrt()).max(0.001))
  const point = ray.mul(distance)
  const radial = normalize(axis.mul(radius.add(height)).add(point))
  const mu = radial.dot(sun)
  const noon = smoothstep(-0.04, 0.18, mu)
  const lit = mu.max(0).mul(0.88).add(0.24).mul(noon)
  // Wrapped body-fixed phases, calculated before conversion to Float32.
  // The two oblique projections avoid axial streaks near either pole.
  const u = vec2(point.x.add(point.z.mul(0.64)), point.y.sub(point.z.mul(0.78))).add(phase.xy)
  const v = vec2(point.y.add(point.x.mul(0.73)), point.z.add(point.x.mul(0.42))).add(phase.zw)
  const fine = texture(noise, u.div(8))
    .r.add(texture(noise, v.div(16)).g)
    .sub(1)
  const mid = texture(noise, v.div(128))
    .b.add(texture(noise, u.div(512)).r)
    .sub(1)
  const broad = texture(noise, u.div(2048))
    .g.add(texture(noise, v.div(8192)).r)
    .sub(1)
  const grain = fine.mul(0.56).add(mid.mul(0.36)).add(broad.mul(0.27)).add(1).max(0.2)
  const base = dayMap ? project(radial).surface(dayMap, float(0)).rgb : tint.rgb
  const sea = dayMap ? oceanTint(base) : float(0)
  const soil = dayMap ? mix(vec3(0.14, 0.103, 0.054), base.mul(1.38), 0.66) : base
  const ripple = ray.dot(radial).negate().saturate().oneMinus().pow(5)
  const water = mix(vec3(0.005, 0.035, 0.083), vec3(0.24, 0.42, 0.56), ripple)
  const albedo = mix(soil, water, sea)
  const shade = albedo.mul(lit.add(0.009).add(lighting.suit(point))).mul(grain)
  const haze = vec3(0.32, 0.44, 0.55).mul(noon)
  const ground = dayMap ? mix(shade, haze, distance.div(-9500).exp().oneMinus()) : shade
  material.vertexNode = vec4(positionGeometry.xy, 0, 1)
  material.depthNode = viewZToLogarithmicDepth(
    view.z.mul(distance),
    cameraNear,
    cameraFar,
  ).saturate()
  material.maskNode = b.greaterThan(c.sqrt()).and(distance.lessThan(24000))
  material.colorNode = lighting.shade(ground, point)
  material.opacityNode = opacity.mul(smoothstep(7000, 24000, distance).oneMinus())
  return {
    material,
    lighting,
    dayMap,
    update(
      eye: Vector3,
      light: Vector3,
      spin: Quaternion,
      r: number,
      color: number,
      amount: number,
      datumEye: Vector3,
    ) {
      axis.value.copy(datumEye).normalize()
      radius.value = r
      height.value = Math.max(0.1, datumEye.length() - r)
      phase.value.set(
        (eye.x + eye.z * 0.64) % 8192,
        (eye.y - eye.z * 0.78) % 8192,
        (eye.y + eye.x * 0.73) % 8192,
        (eye.z + eye.x * 0.42) % 8192,
      )
      inverse.value.setFromMatrix4(rotation.makeRotationFromQuaternion(spin))
      sun.value.copy(light).applyQuaternion(spin)
      tint.value.setHex(color)
      opacity.value = amount
    },
  }
}
