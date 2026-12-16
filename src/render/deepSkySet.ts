import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  type Scene,
  Vector3,
} from 'three/webgpu'
import { deepMaterials, diffuseGain } from '../../shaders/render/deepSky'
import type { Star, Vec3 } from '../core/contracts'
import { pointTransmission, type GalacticPacket } from '../universe/galacticLight'
import { starTransmission, type NebulaPacket } from '../universe/nebulaWindow'
import { sideMetres } from '../universe/starSchema'

const pc = 3.085677581491367e16
const kpc = 1000 * pc
const rows = 129
export const stripBytes = 512 * rows * 8
export const setBytes = stripBytes * 4
export const maxPoints = 16384

// Yield between strips and chunks of stellar columns. Cancellation drops
// CPU arrays only. No scene or GPU resources before the final eye check.
function pause() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

function band(nm: number, k: number) {
  const t = 14387769 / nm
  return Math.expm1(t / 6600) / Math.expm1(t / k)
}

export async function prepareLight(
  local: NebulaPacket,
  distant: GalacticPacket,
  stars: readonly Star[],
  primary: string,
  signal: AbortSignal,
) {
  const eye = local.eye
  if (
    eye.x !== distant.eye.x ||
    eye.y !== distant.eye.y ||
    eye.z !== distant.eye.z ||
    local.range !== sideMetres ||
    distant.near !== 25 * sideMetres ||
    stars.length > maxPoints
  )
    throw new RangeError('Incoherent sky')
  const strips: Uint16Array<ArrayBuffer>[] = []
  for (const p of [local, distant]) {
    if (p.width !== 512 || p.height !== 256 || p.data.length !== 512 * 256 * 4)
      throw new RangeError('Incomplete sky')
    for (const start of [0, 127]) {
      signal.throwIfAborted()
      const data = new Uint16Array(stripBytes / 2)
      const offset = start * 512 * 4
      for (let i = 0; i < data.length; i++) {
        const value = p.data[offset + i]!
        if (!(value >= 0 && value <= 65504))
          throw new RangeError('Invalid radiance or optical depth')
        data[i] = DataUtils.toHalfFloat(value)
      }
      strips.push(data)
      await pause()
    }
  }
  const rays = new Float32Array(stars.length * 4)
  const tints = new Float32Array(stars.length * 4)
  const seen = new Set<string>()
  let count = 0,
    outside = 0,
    nearest = Infinity
  for (let i = 0; i < stars.length; i++) {
    if (i && i % 1024 === 0) await pause()
    signal.throwIfAborted()
    const { id, position, absoluteMagnitude, temperature } = stars[i]!
    if (id === primary || seen.has(id) || temperature <= 0) continue
    seen.add(id)
    const x = position.x - eye.x,
      y = position.y - eye.y,
      z = position.z - eye.z
    const distance = Math.hypot(x, y, z)
    if (
      !Number.isFinite(distance) ||
      !Number.isFinite(temperature) ||
      !Number.isFinite(absoluteMagnitude) ||
      Math.abs(absoluteMagnitude) > 100
    )
      throw new RangeError('Invalid star')
    if (!distance) continue
    if (distance > distant.near) {
      outside++
      continue
    }
    const transmission = pointTransmission(eye, position) * starTransmission(local, position)
    if (transmission < 1e-30) continue
    const power = 10 ** (-0.4 * absoluteMagnitude) * ((10 * pc) / distance) ** 2
    const k = Math.max(1500, Math.min(50000, temperature))
    const r = band(610, k),
      g = band(550, k),
      b = band(465, k)
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    // Keep photosphere size independent of the foreground optical depth.
    const angular = (695700000 / (10 * pc)) * 10 ** (0.2 * 4.83) * (5772 / k) ** 2
    const j = count++ * 4
    rays[j] = x / kpc
    rays[j + 1] = y / kpc
    rays[j + 2] = z / kpc
    rays[j + 3] = Math.min(1e24, power) * transmission
    tints[j] = r / lum
    tints[j + 1] = g / lum
    tints[j + 2] = b / lum
    tints[j + 3] = angular / Math.sqrt(transmission)
    nearest = Math.min(nearest, distance)
  }
  signal.throwIfAborted()
  return { strips, rays, tints, count, outside, nearest, eye, primary }
}
export type PreparedLight = Awaited<ReturnType<typeof prepareLight>>

export function mountLight(scene: Scene, data: PreparedLight) {
  const maps = data.strips.map((bytes) => {
    const map = new DataTexture(bytes, 512, rows, RGBAFormat, HalfFloatType)
    map.wrapS = RepeatWrapping
    map.minFilter = map.magFilter = LinearFilter
    map.needsUpdate = true
    return map
  })
  const { field, points, travel, pixel, focal, gain, exposure, daylightWeight } =
    deepMaterials(maps)
  const plane = new PlaneGeometry(2, 2)
  const sky = new Mesh(plane, field)
  const geometry = new InstancedBufferGeometry()
  const quad = new PlaneGeometry(2, 2)
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.attributes.position!)
  geometry.setAttribute('uv', quad.attributes.uv!)
  geometry.setAttribute('starRay', new InstancedBufferAttribute(data.rays, 4))
  geometry.setAttribute('starLight', new InstancedBufferAttribute(data.tints, 4))
  geometry.instanceCount = data.count
  const stars = new Mesh(geometry, points)
  sky.name = 'Galactic continuum and hydrogen'
  stars.name = 'Extincted stars'
  sky.renderOrder = stars.renderOrder = -100
  sky.visible = stars.visible = sky.frustumCulled = stars.frustumCulled = false
  scene.add(sky, stars)
  // A colourless draw makes each upload visible to the existing scene
  // ledger, including the overlap with the incumbent. Advance only after
  // submission. A skipped viewport update must not expose a partial set.
  let submitted = 0
  const stages = maps.map((map, index) => {
    const material = new MeshBasicNodeMaterial({
      map,
      depthWrite: false,
      depthTest: false,
      colorWrite: false,
    })
    const mesh = new Mesh(plane, material)
    mesh.name = 'Prewarm sky'
    mesh.visible = mesh.frustumCulled = false
    mesh.onAfterRender = () => {
      submitted = index + 1
    }
    scene.add(mesh)
    return mesh
  })
  function finish() {
    for (const mesh of stages) {
      mesh.removeFromParent()
      mesh.material.dispose()
    }
    stages.length = 0
  }
  const anchor = new Vector3().copy(data.eye)
  return {
    eye: data.eye,
    primary: data.primary,
    nearest: data.nearest,
    count: data.count,
    outside: data.outside,
    geometryBytes: 140 + 92 + data.rays.byteLength + data.tints.byteLength,
    get submitted() {
      return submitted
    },
    stage() {
      if (submitted === 4) {
        finish()
        return true
      }
      for (let i = 0; i < stages.length; i++) stages[i]!.visible = i === submitted
      return false
    },
    draw(
      eye: Readonly<Vec3>,
      camera: PerspectiveCamera,
      height: number,
      sunlight: number,
      adapted: boolean,
      daylight = 0,
    ) {
      daylightWeight.value = daylight
      travel.value.subVectors(eye, anchor).multiplyScalar(1 / kpc)
      exposure.value = 1 / (1 + 15 * Math.max(0, Math.min(1, sunlight)))
      gain.value = diffuseGain * (adapted ? 8 : 1)
      pixel.value.set(2 / (camera.aspect * height), 2 / height)
      focal.value = height * 0.5 * camera.projectionMatrix.elements[5]
      sky.visible = true
      stars.visible = data.count > 0
    },
    dispose() {
      finish()
      scene.remove(sky, stars)
      field.dispose()
      points.dispose()
      geometry.dispose()
      plane.dispose()
      for (const map of maps) map.dispose()
    },
  }
}
