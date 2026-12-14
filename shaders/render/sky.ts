import {
  AdditiveBlending,
  type Data3DTexture,
  type Matrix3,
  type Node,
  MeshBasicNodeMaterial,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  attribute,
  cameraProjectionMatrix,
  cameraProjectionMatrixInverse,
  cameraViewMatrix,
  cameraWorldMatrix,
  float,
  positionGeometry,
  texture3D,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl'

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

export function skyMaterials(axes: Matrix3, dust: Data3DTexture) {
  const galactic = uniform(axes)
  const eye = uniform(new Vector3())
  const exposure = uniform(1)
  const focal = uniform(1)
  const pixel = uniform(new Vector2())
  const field = new MeshBasicNodeMaterial({ depthWrite: false })
  const points = new MeshBasicNodeMaterial({
    depthWrite: false,
    transparent: true,
    blending: AdditiveBlending,
  })
  // Test against the far endpoint of Three's log depth buffer, regardless
  // of projection angle or the distance of the nearest massive body.
  field.depthNode = points.depthNode = float(1)
  field.vertexNode = vec4(positionGeometry.xy, 0, 1)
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

  const source = attribute('starRay', 'vec4')
  const light = attribute('starLight', 'vec4')
  const distance = source.xyz.length().max(1e-15)
  const direction = source.xyz.div(distance)
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(direction, 0)))
  const extinction = column(eye, galactic.mul(direction), 7, 0.12, distance)
  const flux = source.w.mul(exposure).mul(extinction.mul(-0.36).exp())
  // A circular Gaussian point spread in physical pixels. Combine the
  // projected photosphere and a finite sensor footprint in quadrature.
  const size = light.w.mul(source.w.sqrt()).mul(focal).div(clip.w.max(0.01))
  const variance = size.mul(size).add(0.24).min(16)
  const corner = positionGeometry.xy.mul(pixel).mul(variance.sqrt().mul(3.5)).mul(clip.w)
  points.vertexNode = vec4(clip.xy.add(corner), 0, clip.w)
  const energy = flux.mul(26).div(variance.mul(2 * Math.PI))
  const tint = varying(light.rgb.mul(energy.div(energy.mul(0.08).add(1))))
  const offset = uv().sub(0.5).mul(7)
  points.colorNode = tint.mul(offset.dot(offset).mul(-0.5).exp())
  return { field, points, eye, exposure, focal, pixel }
}
