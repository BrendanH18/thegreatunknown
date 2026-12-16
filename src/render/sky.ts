import {
  Data3DTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Matrix3,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  type Scene,
  Vector3,
} from 'three/webgpu'
import type { Body, Random, Star, Vec3 } from '../core/contracts'
import { pointFluxLimit, pointGain, skyMaterials } from '../../shaders/render/sky'

const pc = 3.085677581491367e16
const invKpc = 1 / (1000 * pc)
const capacity = 16384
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

// Three narrow Planck samples, white balanced at 6600 K. The wavelength
// prefactor cancels in the ratio. Normalize Y so tint doesn't change V.
function band(nm: number, kelvin: number) {
  const t = 14387769 / nm
  return Math.expm1(t / 6600) / Math.expm1(t / kelvin)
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

export function createSky(scene: Scene, random: Random) {
  const dust = dustVolume(random)
  const { field, points, eye, exposure, focal, pixel, travel } = skyMaterials(axes, dust)
  const sky = new Mesh(new PlaneGeometry(2, 2), field)
  const geometry = new InstancedBufferGeometry()
  const quad = new PlaneGeometry(2, 2)
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.attributes.position!)
  geometry.setAttribute('uv', quad.attributes.uv!)
  const rays = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const light = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const sources = new Float64Array(capacity * 4)
  geometry.setAttribute('starRay', rays)
  geometry.setAttribute('starLight', light)
  function bytes(shape: PlaneGeometry | InstancedBufferGeometry) {
    let size = shape.index!.array.byteLength
    for (const attr of Object.values(shape.attributes)) size += attr.array.byteLength
    return size
  }
  const fieldBytes = bytes(sky.geometry)
  const starBytes = bytes(geometry)
  const textureBytes = dust.image.data!.byteLength
  const stars = new Mesh(geometry, points)
  sky.name = 'Milky Way'
  stars.name = 'stars'
  stars.visible = sky.visible = stars.frustumCulled = sky.frustumCulled = false
  // Background before opaque draws. Stars after opaque depth, before
  // transparent body discs, atmospheres, windows and instrument overlays.
  sky.renderOrder = stars.renderOrder = -100
  scene.add(sky, stars)
  let count = 0
  let disposed = false
  const anchor = new Vector3()
  let nearest = Infinity
  let rayError = 0
  let rejected = 0
  let changed = false
  let firstField = true
  let firstStars = true
  let upload = 0

  /** Replace on cell changes only. Omit system bodies rendered by the viewport.
   * Copy all inputs. Positions are Sol-relative J2000 ecliptic metres. */
  function setStars(batch: readonly Star[]) {
    if (disposed) return
    // Validate the entire publication before touching either buffer. A failed
    // replacement leaves the previous double precision sources usable.
    if (!validBatch(batch)) {
      rejected++
      throw new RangeError('Invalid sky publication or more than 16384 stars')
    }
    count = 0
    for (const { position, temperature, absoluteMagnitude } of batch) {
      const k = Math.max(1500, Math.min(50000, temperature))
      const r = band(610, k),
        g = band(550, k),
        b = band(465, k)
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
      const power = 10 ** (-0.4 * absoluteMagnitude)
      // Approximate photosphere radius at unit apparent flux (mag 0),
      // taking V as bolometric and scaling as sqrt(L)/T².
      const angular = (695700000 / (10 * pc)) * 10 ** (0.2 * 4.83) * (5772 / k) ** 2
      light.setXYZW(count, r / y, g / y, b / y, angular)
      const i = count++ * 4
      sources[i] = position.x
      sources[i + 1] = position.y
      sources[i + 2] = position.z
      sources[i + 3] = power * (10 * pc) ** 2
    }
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
    if (disposed) return
    eye.value.copy(observer).multiplyScalar(invKpc).applyMatrix3(axes)
    eye.value.x += 8.2
    exposure.value = 1 / (1 + 15 * Math.max(0, Math.min(1, sunlight)))
    resize(camera, height)
    upload = firstField ? textureBytes + fieldBytes : 0
    firstField = false
    geometry.instanceCount = count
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
    if (!changed && !d) return
    if (!changed && d < nearest / 32) {
      const f = focal.value
      const slope = (height * 0.5) / f
      const scale = f * (1 + (1 + camera.aspect ** 2) * slope ** 2)
      const error = scale * 2 ** -21 * ((nearest + d) / (nearest - d))
      if (error <= 0.01) {
        rayError = error
        delta.multiplyScalar(invKpc)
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
    if (changed) light.needsUpdate = true
    rays.needsUpdate = true
    upload += firstStars
      ? starBytes
      : rays.array.byteLength + (changed ? light.array.byteLength : 0)
    firstStars = changed = false
  }

  return {
    setStars,
    update,
    resize,
    hide,
    stats: () => ({
      skyStars: count,
      skyRejectedBatches: rejected,
      skyPointGain: pointGain,
      skyPointFluxLimit: pointFluxLimit,
      skyTranslationErrorPx: rayError,
      skyDraws: Number(sky.visible) + Number(stars.visible),
      skyExposure: exposure.value,
      skyBufferBytes: disposed ? 0 : starBytes + fieldBytes,
      skyTextureBytes: disposed ? 0 : textureBytes,
      skySourceBytes: disposed ? 0 : sources.byteLength,
      skyCpuBytes: disposed ? 0 : starBytes + fieldBytes + textureBytes + sources.byteLength,
      skyUploadBytes: upload,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      count = 0
      hide()
      scene.remove(sky, stars)
      geometry.dispose()
      sky.geometry.dispose()
      field.dispose()
      points.dispose()
      dust.dispose()
    },
  }
}
