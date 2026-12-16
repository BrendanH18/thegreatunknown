import {
  cameraNear,
  cameraFar,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  modelWorldMatrixInverse,
  screenUV,
  texture,
  vec3,
  vec4,
  Discard,
} from 'three/tsl'

// Rasterize the exit wall. It remains visible when the eye or near
// plane is inside a volume. Even a hidden exit may have a visible prefix.
// The rigid arm is <=100 m and the far clip is 1e10 m in returnOptics.
export function interval(material, eye) {
  const snapshot = material.userData.opaque
  if (!snapshot) throw Error('Plume needs a per-eye depth snapshot')
  const logDepth = texture(snapshot, screenUV).r
  const depth = cameraNear.mul(cameraFar.div(cameraNear).pow(logDepth))
  // Interpolated wall positions can include raster edge coverage outside
  // the analytical box. Reconstruct the backing-pixel centre instead.
  const ndc = vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(-2).add(1), 0, 1)
  const v = cameraProjectionMatrixInverse.mul(ndc).xyz
  const world = cameraWorldMatrix.mul(vec4(v.div(v.z.negate()), 0))
  // Local radii per axial metre. The translation drops out for directions.
  const ray = modelWorldMatrixInverse.mul(world).xyz
  const half = vec3(4, 4, 6)
  const p = eye.sub(vec3(0, 0, 6)).mul(ray.sign())
  const speed = ray.abs().max(1e-10)
  const lo = half.negate().sub(p).div(speed)
  const hi = half.sub(p).div(speed)
  const enter = lo.x.max(lo.y).max(lo.z).max(cameraNear)
  const exit = hi.x.min(hi.y).min(hi.z).min(depth).min(cameraFar)
  Discard(exit.lessThanEqual(enter))
  return {
    dir: ray.normalize(),
    start: eye.add(ray.mul(enter)),
    step: exit.sub(enter).mul(ray.length()).div(32),
  }
}
