import {
  BufferAttribute,
  BufferGeometry,
  Data3DTexture,
  DataTexture,
  FloatType,
  LinearFilter,
  Matrix3,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  type Scene,
  Vector3,
} from 'three/webgpu'
import type { Body, Random, Star, Vec3 } from '../core/contracts'
import { pointFluxLimit, pointGain, skyMaterials, starExtent } from '../../shaders/render/sky'
import { band } from './skyColour'

const pc = 3.085677581491367e16
const invKpc = 1 / (1000 * pc)
const side = 128
const capacity = side * side
const au = 149_597_870_700

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

// Blend out dark adaptation in daylight. Earth and the eye are in their
// respective parent frames (Sun and Earth), in parallel inertial axes.
// Keep the observer height local even at astronomical distances.
export function atmosphericDaylight(earth: Body, primary: Readonly<Vec3>, eye: Readonly<Vec3>) {
  const air = earth.atmosphere
  if (!air) return 0
  const range = Math.hypot(eye.x, eye.y, eye.z)
  const altitude = range - earth.radius
  if (altitude >= air.top || !range) return 0
  const dot = primary.x * eye.x + primary.y * eye.y + primary.z * eye.z
  if (dot >= 0) return 0
  const distance = Math.hypot(primary.x, primary.y, primary.z)
  const elevation = Math.asin(Math.min(1, -dot / (range * distance)))
  // Sunrise spans the horizon dip at one density scale height. Above
  // that height, recover the space exposure smoothly up to the air cap.
  const dip = Math.acos(earth.radius / (earth.radius + air.scaleHeight))
  return smooth(elevation / dip) * smooth((air.top - altitude) / (air.top - air.scaleHeight))
}

// Direct irradiance relative to daylight at 1 AU. Use local eye-relative
// vectors even for a remote system. As for the vehicle, approximate the
// primary's limb as a straight edge crossing the stellar disc.
export function daylight(star: Body, sun: Vector3, primary: Body, down: Vector3) {
  const distance = Math.max(star.radius, sun.length())
  const t = star.temperature > 0 ? star.temperature : 5772
  const flux = ((star.radius / 695700000) * (au / distance)) ** 2 * (t / 5772) ** 4
  const range = down.length()
  if (primary.id === star.id || range >= distance) return flux
  if (range < primary.radius) return 0
  const cosine = sun.dot(down) / (range * distance)
  const angle = Math.acos(Math.min(1, Math.max(-1, cosine)))
  const limb = Math.asin(primary.radius / range)
  const radius = Math.asin(star.radius / distance)
  return flux * Math.min(1, Math.max(0, 0.5 + (angle - limb) / (2 * radius)))
}

// Same J2000 basis as W3. Galactic +X from centre to Sun, +Y at l=90°, +Z north.
// prettier-ignore
const axes = new Matrix3().set(
  0.054875560416, 0.993821379062, 0.096476626128,
  0.494109427876, -0.110990733417, 0.86228587509,
  -0.867666149019, -0.000351589905, 0.497147191716,
)

export function dustVolume(random: Random) {
  const stream = random.fork('sky/dust')
  const data = new Uint8Array(64 ** 3)
  for (let i = 0; i < data.length; i++) data[i] = stream.uint32() >>> 24
  const volume = new Data3DTexture(data, 64, 64, 64)
  volume.format = RedFormat
  volume.wrapS = volume.wrapT = volume.wrapR = RepeatWrapping
  volume.magFilter = volume.minFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}

function validBatch(batch: readonly Star[]) {
  if (!Array.isArray(batch) || batch.length > capacity) return false
  // Include holes. Bound extreme but finite inputs before conversion to f32.
  for (let i = 0; i < batch.length; i++) {
    const star: Star | undefined = batch[i]
    const p = star?.position
    if (
      !p ||
      !Number.isFinite(star.temperature) ||
      star.temperature <= 0 ||
      !Number.isFinite(star.absoluteMagnitude) ||
      Math.abs(star.absoluteMagnitude) > 100 ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.z) ||
      Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) >= 1e30
    )
      return false
  }
  return true
}

// Keep the ordered source tables fixed when the pilot pans. Only upload a
// new list of indices on a change to the conservative visible set.
function starSelection(rays: BufferAttribute, geometry: BufferGeometry) {
  const indices = new Float32Array(capacity)
  const map = new DataTexture(indices, side, side, RedFormat, FloatType)
  map.name = 'starOrder'
  const orientation = new Quaternion()
  const parented = new Quaternion()
  const forward = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const ray = new Vector3()
  let extentX = 0
  let extentY = 0

  function refresh(camera: PerspectiveCamera, height: number, count: number, rebase: boolean) {
    // Include the complete footprint and a sample of guard space. The
    // Observatory pans with an off-axis projection, including at high zoom.
    const p = camera.projectionMatrix.elements
    const margin = (2 * (starExtent + 1)) / height
    const x = (1 + Math.abs(p[8]) + margin / camera.aspect) / p[0]
    const y = (1 + Math.abs(p[9]) + margin) / p[5]
    const q = camera.parent ? camera.getWorldQuaternion(parented) : camera.quaternion
    if (!rebase && x <= extentX && y <= extentY && Math.abs(orientation.dot(q)) >= Math.cos(0.03))
      return 0
    extentX = x
    extentY = y
    orientation.copy(q)
    forward.set(0, 0, -1).applyQuaternion(q)
    right.set(1, 0, 0).applyQuaternion(q)
    up.set(0, 1, 0).applyQuaternion(q)
    // The camera can turn 0.06 radians before the next refresh. The eye
    // moves less than 1/32 of the nearest range between ray rebases.
    // sin(0.06 + asin(1/32)) < 0.1. Scale by each plane normal's length.
    const padX = 0.1 * Math.hypot(1, x)
    const padY = 0.1 * Math.hypot(1, y)
    let dirty = map.version === 0
    let n = 0
    for (let i = 0; i < count; i++) {
      ray.fromBufferAttribute(rays, i)
      const depth = ray.dot(forward)
      const range = ray.length()
      if (
        Math.abs(ray.dot(right)) > depth * x + padX * range ||
        Math.abs(ray.dot(up)) > depth * y + padY * range
      )
        continue
      if (indices[n] !== i) dirty = true
      indices[n++] = i
    }
    geometry.setDrawRange(0, 6 * n)
    if (!dirty) return 0
    map.needsUpdate = true
    return indices.byteLength
  }
  return { map, refresh, bytes: indices.byteLength }
}

export function createSky(scene: Scene, random: Random) {
  const dust = dustVolume(random)
  const geometry = new BufferGeometry()
  const rays = new BufferAttribute(new Float32Array(capacity * 4), 4)
  const light = new BufferAttribute(new Float32Array(capacity * 4), 4)
  const sources = new Float64Array(capacity * 4)
  const rayMap = new DataTexture(rays.array, side, side, RGBAFormat, FloatType)
  const colourMap = new DataTexture(light.array, side, side, RGBAFormat, FloatType)
  rayMap.name = 'starRay'
  colourMap.name = 'starLight'
  const selection = starSelection(rays, geometry)
  const { field, points, eye, exposure, focal, pixel, travel, firstDistant, distantFade } =
    skyMaterials(axes, dust, rayMap, colourMap, selection.map)
  const sky = new Mesh(new PlaneGeometry(2, 2), field)
  let fieldBytes = sky.geometry.index!.array.byteLength
  for (const attr of Object.values(sky.geometry.attributes)) fieldBytes += attr.array.byteLength
  const dustBytes = dust.image.data!.byteLength
  const textureBytes = dustBytes + rays.array.byteLength + light.array.byteLength + selection.bytes
  const stars = new Mesh(geometry, points)
  sky.name = 'Milky Way'
  stars.name = 'stars'
  stars.visible = sky.visible = stars.frustumCulled = sky.frustumCulled = false
  // Draw the background last among opaque surfaces, at the far depth.
  // Stars still precede transparent discs, atmospheres, glass and gauges.
  sky.renderOrder = 100
  stars.renderOrder = -100
  scene.add(sky, stars)
  let count = 0
  let localCount = 0
  let disposed = false
  const anchor = new Vector3()
  let nearest = Infinity
  let rayError = 0
  let rejected = 0
  let changed = false
  let firstField = true
  let upload = 0

  function append(x: number, y: number, z: number, absoluteMagnitude: number, temperature: number) {
    const k = Math.max(1500, Math.min(50000, temperature))
    const r = band(610, k),
      g = band(550, k),
      b = band(465, k)
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const power = 10 ** (-0.4 * absoluteMagnitude)
    // Approximate photosphere radius at unit apparent flux (mag 0),
    // taking V as bolometric and scaling as sqrt(L)/T².
    const angular = (695700000 / (10 * pc)) * 10 ** (0.2 * 4.83) * (5772 / k) ** 2
    light.setXYZW(count, r / luminance, g / luminance, b / luminance, angular)
    const i = count++ * 4
    sources[i] = x
    sources[i + 1] = y
    sources[i + 2] = z
    sources[i + 3] = power * (10 * pc) ** 2
  }

  /** Replace on cell changes only. Omit system bodies rendered by the viewport.
   * Copy all inputs. Positions are Sol-relative J2000 ecliptic metres. */
  function setStars(
    batch: readonly Star[],
    primary?: string,
    companion?: string,
    distant?: Float32Array,
  ) {
    if (disposed) return
    // Validate the entire publication before touching either buffer. A failed
    // replacement leaves the previous double precision sources usable.
    if (!validBatch(batch)) {
      rejected++
      throw new RangeError('Invalid sky publication or more than 16384 stars')
    }
    const hadDistant = count > localCount
    count = 0
    for (const { id, position, temperature, absoluteMagnitude } of batch) {
      if (id === primary || id === companion) continue
      append(position.x, position.y, position.z, absoluteMagnitude, temperature)
    }
    localCount = count
    firstDistant.value = localCount
    // Never evict an addressable star, add a draw call or allocate a
    // second set of textures. The extra HYG table is selected from Sol.
    if (primary === 'sun' && distant) {
      for (let i = 0; i + 4 < distant.length && count < capacity; i += 5)
        append(distant[i]!, distant[i + 1]!, distant[i + 2]!, distant[i + 3]!, distant[i + 4]!)
    }
    if (!hadDistant && count > localCount) distantFade.value = 0
    changed = true
    stars.visible = false
  }

  function resize(camera: PerspectiveCamera, height: number) {
    focal.value = height * 0.5 * camera.projectionMatrix.elements[5]
    pixel.value.set(2 / (camera.aspect * height), 2 / height)
  }

  function hide() {
    stars.visible = sky.visible = false
    upload = 0
  }

  /** Before render, after updating the perspective camera. Observer uses the
   * same axes and origin as setStars. Height is physical pixels. Sunlight
   * is an exposure cue from 0 (dark adapted) through 1 (full daylight). */
  function update(
    observer: Readonly<Vec3>,
    camera: PerspectiveCamera,
    height: number,
    sunlight: number,
  ) {
    updateMetered(observer, camera, height, 1 / (1 + 15 * Math.max(0, Math.min(1, sunlight))))
  }

  function updateMetered(
    observer: Readonly<Vec3>,
    camera: PerspectiveCamera,
    height: number,
    adapted: number,
    seconds = 0,
  ) {
    if (disposed) return
    eye.value.copy(observer).multiplyScalar(invKpc).applyMatrix3(axes)
    eye.value.x += 8.2
    exposure.value = adapted
    distantFade.value = seconds > 0 ? Math.min(1, distantFade.value + seconds / 0.8) : 1
    resize(camera, height)
    upload = firstField ? dustBytes + fieldBytes : 0
    firstField = false
    sky.visible = true
    stars.visible = count > 0
    rayError = 0
    if (!count) return
    // Translate all anchored rays with one uniform. For displacement D and
    // minimum range R, float subtraction error relative to the new range
    // is bounded by 4u (R+D)/(R-D), u=2^-24. Perspective magnifies angular
    // error by at most f sec²(theta) at the corner. Reserve another factor
    // of two for the perturbed ray. Re-anchor before cancellation or 0.01 px.
    const delta = travel.value.subVectors(observer, anchor)
    const d = delta.length()
    if (!changed && (!d || d < nearest / 32)) {
      const f = focal.value
      const slope = (height * 0.5) / f
      const scale = f * (1 + (1 + camera.aspect ** 2) * slope ** 2)
      const error = scale * 2 ** -21 * ((nearest + d) / (nearest - d))
      if (!d || error <= 0.01) {
        if (d) rayError = error
        delta.multiplyScalar(invKpc)
        upload += selection.refresh(camera, height, count, false)
        return
      }
    }
    delta.setScalar(0)
    anchor.copy(observer)
    nearest = Infinity
    // Never subtract galactic coordinates in float32. Only relative kpc vectors
    // and flux relative to a mag 0 star cross the rendering boundary.
    for (let i = 0; i < count; i++) {
      const j = i * 4
      const x = sources[j]! - observer.x
      const y = sources[j + 1]! - observer.y
      const z = sources[j + 2]! - observer.z
      const square = x * x + y * y + z * z
      nearest = Math.min(nearest, square)
      if (square === 0) rays.setXYZW(i, 0, 0, 1, 0)
      else
        rays.setXYZW(
          i,
          x * invKpc,
          y * invKpc,
          z * invKpc,
          Math.min(1e24, sources[j + 3]! / square),
        )
    }
    nearest = Math.sqrt(nearest)
    if (changed) colourMap.needsUpdate = true
    rayMap.needsUpdate = true
    upload += rays.array.byteLength + (changed ? light.array.byteLength : 0)
    upload += selection.refresh(camera, height, count, true)
    changed = false
  }

  return {
    setStars,
    update,
    updateMetered,
    resize,
    hide,
    stats: () => ({
      skyStars: localCount,
      skyDistantStars: count - localCount,
      skyDistantFade: distantFade.value,
      skySubmittedStars: stars.visible ? geometry.drawRange.count / 6 : 0,
      skyRejectedBatches: rejected,
      skyPointGain: pointGain,
      skyPointFluxLimit: pointFluxLimit,
      skyTranslationErrorPx: rayError,
      skyDraws: Number(sky.visible) + Number(stars.visible),
      skyExposure: exposure.value,
      skyBufferBytes: disposed ? 0 : fieldBytes,
      skyTextureBytes: disposed ? 0 : textureBytes,
      skySourceBytes: disposed ? 0 : sources.byteLength,
      skyCpuBytes: disposed ? 0 : fieldBytes + textureBytes + sources.byteLength,
      skyUploadBytes: upload,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      count = localCount = 0
      hide()
      scene.remove(sky, stars)
      geometry.dispose()
      sky.geometry.dispose()
      field.dispose()
      points.dispose()
      dust.dispose()
      rayMap.dispose()
      colourMap.dispose()
      selection.map.dispose()
    },
  }
}
