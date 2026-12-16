import {
  DataTexture,
  DataUtils,
  EqualDepth,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  RedFormat,
  Vector3,
  type Node,
} from 'three/webgpu'
import {
  Fn,
  Loop,
  float,
  normalize,
  positionGeometry,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec4,
} from 'three/tsl'
import { earthRadius as R, type earthGround } from './earth'
import type { TerrainSample } from './view'
import { coastMask } from '../../../shaders/planet/coastMask'
import type { CoastMaps } from '../coast'

type V = Node<'vec3'>
type F = Node<'float'>

const size = 128,
  pitch = 750,
  span = size * pitch
export const shadowBytes = size * size * 2
// A view-local receiver lookup only. Never feed interpolated heights to
// C905, C505 or contact. A 6 km recenter margin leaves room for both the
// receiver and blocker. Retain signed values across the shore.
export function reliefShadow(oracle: ReturnType<typeof earthGround>, sun: V, angular: F) {
  const east = uniform(new Vector3()),
    north = uniform(new Vector3())
  const centre = new Vector3(),
    sample = new Vector3()
  const heights = new Uint16Array(size ** 2)
  const map = new DataTexture(heights, size, size, RedFormat, HalfFloatType)
  map.magFilter = map.minFilter = LinearFilter
  let fills = 0
  function update(axis: Vector3, budget: number) {
    if (centre.distanceToSquared(axis) * R * R < 6000 ** 2) return 0
    if (budget < shadowBytes) return -1
    centre.copy(axis)
    east.value.set(-axis.y, axis.x, 0).normalize()
    north.value.crossVectors(axis, east.value)
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        sample
          .copy(axis)
          .multiplyScalar(R)
          .addScaledVector(east.value, (i + 0.5 - size / 2) * pitch)
          .addScaledVector(north.value, (j + 0.5 - size / 2) * pitch)
          .normalize()
        heights[j * size + i] = DataUtils.toHalfFloat(oracle.bed(sample.x, sample.y, sample.z))
      }
    map.needsUpdate = true
    fills++
    return shadowBytes
  }
  // Compare the terrain elevation along the sunward azimuth to the
  // finite solar radius. Curvature term from the tangent-plane drop.
  // Fade before the lookup boundary. Low relief only, no remote shadows.
  function blocked(n: V, h: F, range: F) {
    const project = (v: V) => vec2(east.dot(v), north.dot(v))
    const here = project(n).mul(R)
    const slope = project(sun)
    const mu = n.dot(sun)
    const obstruction = float(0).toVar()
    Loop(32, ({ i }) => {
      const s = float(i).add(1).mul(750)
      const p = here.add(slope.mul(s)).div(span).add(0.5)
      const z = texture(map, p).level(float(0)).r
      const elevation = z
        .sub(h)
        .sub(3)
        .div(s)
        .sub(s.div(2 * R))
      const shade = smoothstep(angular.negate(), angular, elevation.sub(mu))
      obstruction.assign(obstruction.max(shade.mul(smoothstep(0, 8, z))))
    })
    return obstruction
      .mul(smoothstep(12000, 17000, range).oneMinus())
      .mul(smoothstep(-0.005, 0.001, mu))
      .mul(smoothstep(0.09, 0.13, mu).oneMinus())
  }
  return { update, blocked, map, fills: () => fills }
}

// The unchanged C2105 reflection knows nothing about land between its
// specular point and the Sun. Blend towards the hazed indirect term only
// on shadowed water. Test against the *same* log depth; never write it.
export function seaReceiver(
  coast: CoastMaps,
  axis: V,
  altitude: F,
  shadow: ReturnType<typeof reliefShadow>,
  indirect: (dir: V, range: F, n: V) => V,
) {
  const right = uniform(new Vector3()),
    up = uniform(new Vector3()),
    forward = uniform(new Vector3())
  const inverse = new Quaternion()
  const plane = forward.add(right.mul(positionGeometry.x)).add(up.mul(positionGeometry.y))
  const ray = normalize(plane)
  const r = altitude.add(R)
  const b = r.mul(ray.dot(axis)).negate()
  const c = altitude.mul(r.add(R))
  const hit = b.greaterThanEqual(c.sqrt())
  const distance = c.div(b.max(c.sqrt()).add(b.pow2().sub(c).max(0).sqrt()))
  const n = normalize(axis.mul(r).add(ray.mul(distance)))
  const m = new MeshBasicNodeMaterial()
  m.transparent = true
  m.depthWrite = false
  m.vertexNode = vec4(positionGeometry.xy, 0, 1)
  // The owner binds the actual C2105 depth graph. Even a near-equivalent
  // second calculation can disagree by a few samples at the strand.
  m.depthFunc = EqualDepth
  // Include the fractional water response within the footprint of a
  // mixed coast texel. The signed land mesh wins the nearer depth test.
  m.maskNode = hit.and(distance.lessThan(17000)).and(coastMask(coast, n).sea.greaterThan(0))
  m.opacityNode = Fn(() => shadow.blocked(n, float(0), distance))()
  m.colorNode = Fn(() => indirect(ray, distance, n))()
  const root = new Mesh(new PlaneGeometry(2, 2), m)
  root.name = 'Earth water shadow'
  root.frustumCulled = false
  function update({ camera }: TerrainSample, spin: Quaternion, dir: Vector3) {
    camera.getWorldQuaternion(inverse)
    inverse.premultiply(rotation.copy(spin).invert())
    const scale = Math.tan((camera.getEffectiveFOV() * Math.PI) / 360)
    right.value.set(camera.aspect * scale, 0, 0).applyQuaternion(inverse)
    up.value.set(0, scale, 0).applyQuaternion(inverse)
    forward.value.copy(dir)
  }
  const rotation = new Quaternion()
  function dispose() {
    root.removeFromParent()
    root.geometry.dispose()
    m.dispose()
    shadow.map.dispose()
  }
  return { root, update, dispose }
}
