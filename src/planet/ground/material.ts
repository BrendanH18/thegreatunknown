import {
  BufferAttribute,
  DataTexture,
  LinearFilter,
  LinearMipMapLinearFilter,
  type Mesh,
  type MeshBasicNodeMaterial,
  RepeatWrapping,
  Sphere,
  Vector3,
} from 'three/webgpu'
import { attribute, normalLocal, uniform, varying } from 'three/tsl'
import { ground, orbitalApproach } from '../../../shaders/planet/ground'
import type { Body, Random, Vec3 } from '../../core/contracts'
import { createMeshes, reservation, slotBytes, type TerrainFrame } from './mesh'
import { checkWorld, contactHeight, type kinds, ramp, scale } from './relief'
import type { Leaves } from './stitch'
import { cells } from './tile'
import type { OrbitalSurface } from '../orbitalDetail'

const size = 256
export const detailBytes = (4 * (4 * size ** 2 - 1)) / 3 // RGBA8 through 1×1
export const litSlotBytes = slotBytes + (cells + 1) ** 2 * 4
export const litReservation = (reservation / slotBytes) * litSlotBytes + detailBytes

// One periodic field for every octave. Pack height, derivatives and fractured
// crust coverage separately so distant fissures integrate into the mip chain.
function stone(random: Random) {
  const heights = new Float32Array(size * size)
  const pixels = new Uint8ClampedArray(4 * heights.length)
  const lattice = new Float32Array(size * size)
  // Keep the interpolation in doubles until the octave is accumulated.
  // Every row uses the same horizontal weights and only n vertical blends.
  const weights = new Float64Array(size)
  const row = new Float64Array(size + 1)
  for (let n = 8; n <= size; n *= 2) {
    for (let i = 0; i < n * n; i++) lattice[i] = random.next() - 0.5
    const step = size / n
    const gain = (8 / n) ** 0.62
    for (let i = 0; i < step; i++) weights[i] = ramp(i / step)
    for (let y = 0; y < size; y++) {
      const j = Math.floor(y / step)
      const v = weights[y % step]!
      const next = ((j + 1) % n) * n
      for (let i = 0; i < n; i++) row[i] = (1 - v) * lattice[j * n + i]! + v * lattice[next + i]!
      row[n] = row[0]!
      let k = y * size
      for (let i = 0; i < n; i++) {
        const a = row[i]!
        const b = row[i + 1]!
        for (let x = 0; x < step; x++, k++) {
          const u = weights[x]!
          heights[k] = heights[k]! + gain * ((1 - u) * a + u * b)
        }
      }
    }
  }
  const sample = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)]!
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const h = sample(x, y)
      pixels[i] = 127.5 + h * 176
      pixels[i + 1] = 127.5 + (sample(x - 1, y) - sample(x + 1, y)) * 720
      pixels[i + 2] = 127.5 + (sample(x, y - 1) - sample(x, y + 1)) * 720
      pixels[i + 3] = 255 * ramp(1 - Math.abs(h) * 14)
    }
  const map = new DataTexture(new Uint8Array(pixels.buffer), size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = LinearFilter
  map.minFilter = LinearMipMapLinearFilter
  map.needsUpdate = true
  return map
}

type Kind = (typeof kinds)[number]

// Adapt only newly written C505 slots, including recycled geometry. Read
// the split floor in doubles before moving submerged vertices to contact.
// Keep signed bed height for the shoreline and preserve the worker cache.
function prepare(kind: Kind, radius: number, quantum: number) {
  const stagingColor = normalLocal.add(attribute('bed', 'float'))
  const versions = new WeakMap<BufferAttribute, number>()
  const anchor = new Vector3(),
    p = new Vector3()
  return (mesh: Mesh, origin: Vector3) => {
    const geometry = mesh.geometry
    const low = geometry.getAttribute('position') as BufferAttribute
    if (versions.get(low) === low.version) return
    versions.set(low, low.version)
    const grid = geometry.getAttribute('grid')
    let bed = geometry.getAttribute('bed')
    if (!bed) {
      bed = new BufferAttribute(new Float32Array(low.count), 1)
      geometry.setAttribute('bed', bed)
      // Include the extra attribute in the invisible C505 staging upload.
      const staging = mesh.material as MeshBasicNodeMaterial
      staging.colorNode = stagingColor
    }
    anchor.addVectors(origin, mesh.position)
    let extent = 0
    for (let i = 0; i < low.count; i++) {
      p.fromBufferAttribute(grid, i).add(anchor)
      p.x += low.getX(i)
      p.y += low.getY(i)
      p.z += low.getZ(i)
      const length = p.length()
      const h = length - radius
      bed.setX(i, h)
      const contact = contactHeight(kind, h)
      if (h !== contact) p.multiplyScalar((radius + contact) / length)
      extent = Math.max(extent, p.distanceToSquared(anchor))
      if (h === contact) continue
      for (let k = 0; k < 3; k++) {
        const value = p.getComponent(k)
        const high = Math.round(value / quantum) * quantum
        grid.array[i * 3 + k] = high - anchor.getComponent(k)
        low.array[i * 3 + k] = value - high
      }
    }
    bed.needsUpdate = true
    // The position attribute alone contains only residuals. Rebuild even
    // on reuse, after moving submerged vertices to their actual waterline.
    geometry.boundingSphere ??= new Sphere()
    geometry.boundingSphere.center.set(0, 0, 0)
    geometry.boundingSphere.radius = Math.sqrt(extent)
  }
}

/** One immutable C305 world. Prewarm detail separately before admitting
 * geometry. Use C505's body-axis camera and submitted() convention. */
export function createGroundMaterial(
  kind: Kind,
  radius: number,
  random: Random,
  frame?: TerrainFrame & { body: Body; surface?: OrbitalSurface | undefined },
) {
  checkWorld(kind, radius, 0)
  const meshes = createMeshes(radius, frame)
  const map = stone(random.fork('ground/detail'))
  const sun = uniform(new Vector3())
  const camera = uniform(new Vector3())
  const unit = scale(radius)
  const bands = [9, 151, 2557, 43103, 725413].map((period) => ({
    period: period * unit,
    phase: uniform(new Vector3()),
  }))
  const point = frame ? varying(meshes.point) : undefined
  const lit = ground(kind, unit, map, bands, camera, sun, point, frame?.surface)
  meshes.material.colorNode = lit
  if (frame?.surface && point) {
    const pass = orbitalApproach(frame.body, point, camera, frame.surface, lit)
    meshes.material.colorNode = pass.near
    meshes.setApproach(pass.far, pass.threshold)
  }
  // Mirror C505's exact integer origin, including its far-distance clamp.
  const quantum = 2 ** (Math.ceil(Math.log2(radius)) - 18)
  const origin = new Vector3()
  const write = prepare(kind, radius, quantum)
  const stats = { ...meshes.stats(), textureBytes: detailBytes }
  function read() {
    const raw = meshes.stats()
    Object.assign(stats, raw)
    stats.textureBytes = raw.disposed ? 0 : detailBytes
    stats.bytes = (raw.bytes / slotBytes) * litSlotBytes + stats.textureBytes
    stats.peakBytes = (raw.peakBytes / slotBytes) * litSlotBytes + detailBytes
    stats.upload = (raw.upload / slotBytes) * litSlotBytes
    return stats as Readonly<typeof stats>
  }
  function update(leaves: Leaves, eye: Readonly<Vec3>, light: Readonly<Vec3>, allowance: number) {
    if (!Number.isSafeInteger(allowance) || allowance < 0 || allowance > 1048576)
      throw RangeError('Invalid terrain upload allowance')
    meshes.update(leaves, eye, light, Math.floor(allowance / litSlotBytes) * slotBytes)
    sun.value.copy(light).normalize()
    camera.value.copy(eye)
    for (const { phase, period } of bands) {
      phase.value.set(
        (eye.x % period) / period,
        (eye.y % period) / period,
        (eye.z % period) / period,
      )
    }
    if (!meshes.stats().upload) return
    origin
      .copy(eye)
      .divideScalar(quantum)
      .clampScalar(-(2 ** 22), 2 ** 22)
      .round()
      .multiplyScalar(quantum)
    for (const mesh of meshes.root.children as Mesh[])
      if (mesh.visible && mesh.material === meshes.staging) write(mesh, origin)
  }
  function dispose() {
    if (meshes.stats().disposed) return
    map.dispose()
    meshes.dispose()
  }
  return { ...meshes, detail: map, update, stats: read, dispose }
}
