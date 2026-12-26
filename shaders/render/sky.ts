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

// Materials and uniforms for one sky, with the projection and pixel
// profile of its stars. Each owner keeps its own sources, flux and depth.
export function starPass() {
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
  function project(source: Node<'vec4'>) {
    const relative = source.xyz.sub(travel)
    const distance = relative.length().max(1e-15)
    const direction = relative.div(distance)
    const ratio = source.xyz.length().div(distance)
    const apparent = source.w.mul(ratio.mul(ratio))
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(direction, 0)))
    return { distance, direction, apparent, clip }
  }
  // Rasterization snaps quad corners to a subpixel grid. Evaluate the
  // footprint at pixel centres relative to the unsnapped optical centre.
  function footprint(clip: Node<'vec4'>, variance: Node<'float'>) {
    const centre = varying(clip.xy.mul(vec2(1, -1)).div(clip.w.max(1e-6)).add(1).div(pixel))
    const offset = screenCoordinate.sub(centre)
    return offset
      .dot(offset)
      .mul(varying(float(-0.5).div(variance)))
      .exp()
  }
  return { travel, exposure, focal, pixel, field, points, project, footprint }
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
  const pass = starPass()
  const { field, points, exposure, focal, pixel, travel } = pass
  const firstDistant = uniform(0)
  const distantFade = uniform(1)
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
    .r.mul(0.48)
    .add(texture3D(dust, p.mul(4.53)).r.mul(0.32))
    .add(texture3D(dust, p.mul(25.7)).r.mul(0.2))
    .sub(0.5)
  // Red light survives more of the dust lane. The same column binds
  // bright stellar knots and the dark rifts that cut across the bulge.
  const dustDepth = lane.mul(clouds.mul(9).exp())
  const transmit = vec3(-0.23, -0.32, -0.48).mul(dustDepth).exp()
  const haze = vec3(0.006, 0.0078, 0.0115)
    .mul(disc)
    .add(vec3(0.097, 0.074, 0.052).mul(core))
  const knots = clouds.mul(4.3).exp()
  field.colorNode = vec3(0.002, 0.0028, 0.0044).add(haze.mul(transmit).mul(knots).mul(exposure))

  const { index, texel, corner: vertex } = sprite(rays.image.width, selection)
  const source = textureLoad(rays, texel)
  const light = textureLoad(colours, texel)
  const { distance, direction, apparent, clip } = pass.project(source)
  const extinction = column(eye, galactic.mul(direction), 7, 0.12, distance)
  const sourceFlux = apparent.mul(extinction.mul(-0.36).exp())
  const received = sourceFlux.mul(exposure).min(pointFluxLimit)
  // A gentler toe than the surface response. Keep catalogue colour and
  // magnitude ordering down to the threshold of the 8-bit display.
  // Meter the entire response. A square root of already-exposed light
  // would keep the faintest points half a stop brighter per stop lost.
  const flux = sourceFlux.add(sourceFlux.sqrt().mul(0.21)).mul(exposure).min(pointFluxLimit)
  // Spread highlights into neighbouring pixels before ACES instead of
  // compressing their energy. The 0.66 px sensor floor keeps a sampled
  // Gaussian's phase ripple below 0.1%. Cap unresolved proxies at 4 px.
  const size = light.w.mul(apparent.sqrt()).mul(focal).div(clip.w.max(0.01))
  const variance = size
    .mul(size)
    .add(0.44)
    .add(received.pow(0.75).mul(1.4))
    .min((starExtent / 4) ** 2)
  const corner = vertex.mul(pixel).mul(variance.sqrt().mul(4)).mul(clip.w)
  points.vertexNode = vec4(clip.xy.add(corner), clip.w, clip.w)
  const energy = flux.mul(pointGain).div(variance.mul(2 * Math.PI))
  const visibility = index.toFloat().lessThan(firstDistant).select(1, distantFade)
  const tint = varying(light.rgb.mul(energy.mul(visibility)))
  points.colorNode = tint.mul(pass.footprint(clip, variance))
  return { field, points, eye, exposure, focal, pixel, travel, firstDistant, distantFade }
}
