import {
  AdditiveBlending,
  type Data3DTexture,
  type DataTexture,
  type Matrix3,
  type Node,
  MeshBasicNodeMaterial,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  cameraProjectionMatrix,
  cameraProjectionMatrixInverse,
  cameraViewMatrix,
  cameraWorldMatrix,
  float,
  positionGeometry,
  screenCoordinate,
  texture3D,
  textureLoad,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { sprite } from './sprite'

// Display gain in integrated linear intensity per V=0 star. Limit extreme
// close encounters before the half-float target. Resolved suns use W5.
export const pointGain = 24
export const pointFluxLimit = 4096
export const starExtent = 16

// Integral along the forward ray through a Gaussian ellipsoid in kpc.
// In scaled space the perpendicular distance fixes the peak density.
// tanh approximates the error function at the near and far endpoints.
function column(
  origin: Node<'vec3'>,
  ray: Node<'vec3'>,
  radius: number,
  height: number,
  length?: Node<'float'>,
) {
  const scale = vec3(1 / radius, 1 / radius, 1 / height)
  const p = origin.mul(scale)
  const d = ray.mul(scale)
  const speed = d.length().max(1e-7)
  const axis = d.div(speed)
  const t = p.dot(axis)
  const closest = p.sub(axis.mul(t))
  const peak = closest.dot(closest).negate().exp()
  const end = length ? t.add(speed.mul(length)).mul(1.2).clamp(-10, 10).tanh() : float(1)
  const path = end.sub(t.mul(1.2).clamp(-10, 10).tanh())
  return peak.mul(path).mul(0.88623).div(speed)
}

export function skyMaterials(
  axes: Matrix3,
  dust: Data3DTexture,
  rays: DataTexture,
  colours: DataTexture,
  selection: DataTexture,
) {
  const galactic = uniform(axes)
  const eye = uniform(new Vector3())
  const travel = uniform(new Vector3())
  const exposure = uniform(1)
  const focal = uniform(1)
  const pixel = uniform(new Vector2())
  const field = new MeshBasicNodeMaterial({ depthWrite: false })
  const points = new MeshBasicNodeMaterial({
    depthWrite: false,
    transparent: true,
    blending: AdditiveBlending,
  })
  // z = w puts both layers at depth 1 on either backend. Skip Three's
  // log-depth fragment write so opaque geometry can reject sky work early.
  field.setupDepth = points.setupDepth = () => {}
  field.vertexNode = vec4(positionGeometry.xy, 1, 1)
  const view = cameraProjectionMatrixInverse.mul(vec4(positionGeometry.xy, 0, 1))
  const ray = varying(galactic.mul(cameraWorldMatrix.mul(vec4(view.xyz, 0)).xyz)).normalize()
  const disc = column(eye, ray, 8, 0.48)
  const core = column(eye, ray, 1.65, 0.94)
  const lane = column(eye, ray, 7, 0.12)
  // Sample a continuous 3D noise volume, no longitude seam or pole.
  // The clouds are a proxy shell that moves through it with the eye.
  const p = ray.mul(0.53).add(eye.mul(0.18))
  const clouds = texture3D(dust, p)
    .r.mul(0.36)
    .add(texture3D(dust, p.mul(2.29)).r.mul(0.27))
    .add(texture3D(dust, p.mul(5.13)).r.mul(0.19))
    .add(texture3D(dust, p.mul(11.7)).r.mul(0.12))
    .add(texture3D(dust, p.mul(26.3)).r.mul(0.06))
  const dustDepth = lane.mul(clouds.sub(0.5).mul(9).exp())
  const transmit = vec3(-0.28, -0.36, -0.47).mul(dustDepth).exp()
  const haze = vec3(0.0045, 0.0051, 0.0068)
    .mul(disc)
    .add(vec3(0.061, 0.046, 0.032).mul(core))
  const knots = clouds.sub(0.5).mul(5).exp()
  field.colorNode = vec3(0.006, 0.008, 0.013).add(haze.mul(transmit).mul(knots).mul(exposure))

  const { texel, corner: vertex } = sprite(rays.image.width, selection)
  const source = textureLoad(rays, texel)
  const light = textureLoad(colours, texel)
  const relative = source.xyz.sub(travel)
  const distance = relative.length().max(1e-15)
  const direction = relative.div(distance)
  const ratio = source.xyz.length().div(distance)
  const apparent = source.w.mul(ratio.mul(ratio))
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(direction, 0)))
  const extinction = column(eye, galactic.mul(direction), 7, 0.12, distance)
  const flux = apparent.mul(exposure).mul(extinction.mul(-0.36).exp()).min(pointFluxLimit)
  // Spread highlights into neighbouring pixels before ACES instead of
  // compressing their energy. The 0.66 px sensor floor keeps a sampled
  // Gaussian's phase ripple below 0.1%. Cap unresolved proxies at 4 px.
  const size = light.w.mul(apparent.sqrt()).mul(focal).div(clip.w.max(0.01))
  const variance = size
    .mul(size)
    .add(0.44)
    .add(flux.pow(0.75).mul(3.25))
    .min((starExtent / 4) ** 2)
  const corner = vertex.mul(pixel).mul(variance.sqrt().mul(4)).mul(clip.w)
  points.vertexNode = vec4(clip.xy.add(corner), clip.w, clip.w)
  const energy = flux.mul(pointGain).div(variance.mul(2 * Math.PI))
  const tint = varying(light.rgb.mul(energy))
  // Rasterization snaps quad corners to a subpixel grid. Evaluate the
  // footprint at pixel centres relative to the unsnapped optical centre.
  const centre = varying(clip.xy.mul(vec2(1, -1)).div(clip.w.max(1e-6)).add(1).div(pixel))
  const offset = screenCoordinate.sub(centre)
  points.colorNode = tint.mul(
    offset
      .dot(offset)
      .mul(varying(float(-0.5).div(variance)))
      .exp(),
  )
  return { field, points, eye, exposure, focal, pixel, travel }
}
