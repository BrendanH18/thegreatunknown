import {
  Data3DTexture,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  Vector2,
  Vector3,
  type Texture,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { Body, EarthMaps, Quaternion, Random, Vec3 } from '../../core/contracts'
import {
  diffuseRows,
  diffuseTable,
  diffuseWidth,
  directTable,
  profile,
  rows,
  width,
} from '../scattering/tables'
import { weatherMaterial } from '../../../shaders/planet/weather'

export const base = 1250,
  ceiling = 8250
export const windSpeed = 12 // equator, m/s relative to the ground

export function wind(seconds: number, radius: number, out: Vector2) {
  // Pull back the sampling frame. Positive time moves features east.
  const a = ((seconds * windSpeed) / radius) % (2 * Math.PI)
  return out.set(Math.cos(a), -Math.sin(a))
}

export function detail(random: Random) {
  const stream = random.fork('earth/weather')
  // Eight periodic cells per axis. Sample distance to the closest centre
  // for rounded crowns. Store once, avoid any per-fragment lattice search.
  const centres = Float32Array.from({ length: 3 * 8 ** 3 }, () => stream.next())
  const weights = Float32Array.from({ length: 8 ** 3 }, () => stream.next())
  const data = new Uint8Array(64 ** 3)
  for (let i = 0; i < data.length; i++) {
    const x = (i & 63) / 8,
      y = ((i >> 6) & 63) / 8,
      z = (i >> 12) / 8
    let best = 1,
      value = 0
    for (let a = (x | 0) - 1; a <= (x | 0) + 1; a++)
      for (let b = (y | 0) - 1; b <= (y | 0) + 1; b++)
        for (let c = (z | 0) - 1; c <= (z | 0) + 1; c++) {
          const j = 3 * ((a & 7) + 8 * (b & 7) + 64 * (c & 7))
          const dx = x - a - centres[j]!,
            dy = y - b - centres[j + 1]!,
            dz = z - c - centres[j + 2]!
          best = Math.min(best, dx * dx + dy * dy + dz * dz)
          value +=
            weights[j / 3]! *
            Math.max(0, 1 - Math.abs(x - a)) *
            Math.max(0, 1 - Math.abs(y - b)) *
            Math.max(0, 1 - Math.abs(z - c))
        }
    data[i] = Math.round(255 * (0.55 * (1 - Math.sqrt(best)) + 0.45 * value))
  }
  const volume = new Data3DTexture(data, 64, 64, 64)
  volume.format = RedFormat
  volume.wrapS = volume.wrapT = volume.wrapR = RepeatWrapping
  volume.magFilter = volume.minFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}

function lut(data: Float32Array, w: number, h: number) {
  const map = new DataTexture(
    Uint16Array.from(data, DataUtils.toHalfFloat),
    w,
    h,
    RGBAFormat,
    HalfFloatType,
  )
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}

export const budgets = {
  low: { air: 5, cloud: 8, light: 2 },
  high: { air: 10, cloud: 22, light: 5 },
  reference: { air: 20, cloud: 44, light: 10 },
}

// Private Earth pass. The owner supplies A019 textures and a presentation
// pose in body axes. Relative time zero is the atlas registration epoch.
export function weather(
  body: Body,
  maps: EarthMaps<Texture>,
  random: Random,
  quality: keyof typeof budgets,
) {
  if (body.id !== 'earth') throw RangeError('Earth maps required')
  const p = profile(body)
  const data = directTable(p)
  const direct = lut(data, width, rows)
  const diffuse = lut(diffuseTable(p, data, diffuseTable(p, data)), diffuseWidth, diffuseRows)
  const noise = detail(random)
  const view = {
    radial: uniform(new Vector3()),
    altitude: uniform(0),
    sun: uniform(new Vector3()),
    forward: uniform(new Vector3()),
    right: uniform(new Vector3()),
    up: uniform(new Vector3()),
    rotation: uniform(new Vector2()),
    clouds: uniform(1),
    shadows: uniform(1),
    cities: uniform(1),
  }
  const steps = budgets[quality]
  const material = weatherMaterial(p, maps, { direct, diffuse, noise }, view, steps, base, ceiling)
  const geometry = new PlaneGeometry(2, 2)
  const root = new Mesh(geometry, material)
  root.frustumCulled = false
  let disposed = false
  return {
    root,
    direct,
    diffuse,
    noise,
    update(
      eye: Vec3,
      orientation: Quaternion,
      light: Vec3,
      seconds: number,
      fov: number,
      aspect: number,
    ) {
      if (disposed) return
      const height = view.radial.value.copy(eye).length() - p.radius
      if (!(
        height >= 0 &&
        height <= p.radius * 4 &&
        aspect > 0 &&
        fov > 0 &&
        fov < 180 &&
        Number.isFinite(seconds + aspect)
      ))
        throw RangeError('Outside Earth trial')
      view.radial.value.normalize()
      view.altitude.value = height
      const scale = Math.tan((fov * Math.PI) / 360)
      view.forward.value.set(0, 0, -1).applyQuaternion(orientation)
      view.right.value.set(aspect * scale, 0, 0).applyQuaternion(orientation)
      view.up.value.set(0, scale, 0).applyQuaternion(orientation)
      view.sun.value.copy(light).normalize()
      wind(seconds, p.radius, view.rotation.value)
    },
    // Matched controls in the probe. No change of material or exposure.
    controls(clouds = true, shadows = true, cities = true) {
      view.clouds.value = Number(clouds)
      view.shadows.value = Number(shadows)
      view.cities.value = Number(cities)
    },
    stats: () => ({
      quality,
      altitude: view.altitude.value,
      maxViewSteps: 3 * steps.air + 2 * steps.cloud,
      maxLightSteps: (2 * steps.cloud + 1) * steps.light,
      textureBytes: disposed ? 0 : 64 ** 3 + 8 * (width * rows + diffuseWidth * diffuseRows),
      geometryBytes: disposed ? 0 : 140,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      material.dispose()
      material.colorNode = null
      geometry.dispose()
      direct.dispose()
      diffuse.dispose()
      noise.dispose()
    },
  }
}
