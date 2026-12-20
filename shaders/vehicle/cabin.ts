import { MeshBasicNodeMaterial } from 'three/webgpu'
import {
  attribute,
  int,
  normalWorld,
  positionWorld,
  texture,
  varying,
  vec3,
  vertexColor,
} from 'three/tsl'
import type { createVehicle } from '../../src/render/vehicle'

export type CabinLight = NonNullable<ReturnType<typeof createVehicle>['cabin']>

/** The inward faces are behind glass and lit by the panel. Interpolate
 * their broad reflections on the actual facets, then sample the same
 * brushed finish as the hull. No shadow or engine work on these panels. */
export function cabinMaterial({ map, sun, sunlight, down, shine }: CabinLight) {
  const finish = attribute('finish', 'vec4')
  const metal = finish.x
  const lamp = finish.z.mul(4)
  const n = normalWorld
  const eye = positionWorld.normalize().negate()
  const facing = n.dot(eye).abs().saturate()
  const rim = facing.oneMinus().pow2()
  const incidence = n.dot(sun)
  const key = incidence.max(0).add(incidence.smoothstep(-0.5, 0.4).mul(0.15)).mul(sunlight)
  const sheen = rim.mul(metal).mul(sunlight).mul(incidence.smoothstep(-0.2, 0.24))
  const daylight = vec3(1, 0.58, 0.31).mul(key.mul(0.72).add(sheen))
  const ground = n.dot(down).mul(0.5).add(0.5)
  const bounce = shine.rgb.mul(ground.mul(0.29).add(0.09))
  const cabin = vec3(0.13, 0.21, 0.31).mul(ground.mul(0.78).add(0.48))
  const dye = vertexColor().rgb
  const edge = vec3(0.054, 0.105, 0.16).mul(metal.add(0.1)).mul(rim)
  const light = varying(dye.mul(daylight.add(bounce).add(cabin).add(lamp)).add(edge))
  const surface = texture(map).depth(int(1))
  const brushed = surface.a.mul(255 / 218).mul(surface.b)
  const clean = attribute('craftPlate', 'float').lessThan(0)
  const material = new MeshBasicNodeMaterial()
  material.colorNode = light.mul(clean.select(1, brushed))
  material.name = 'Cabin trim'
  return material
}
