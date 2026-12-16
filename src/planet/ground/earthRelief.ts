import {
  Frustum,
  Group,
  Matrix3,
  Matrix4,
  Sphere,
  Vector3,
  type Mesh,
  type MeshBasicNodeMaterial,
  type WebGPURenderer,
} from 'three/webgpu'
import { normalLocal, varying } from 'three/tsl'
import type { Body, Job, JobPool } from '../../core/contracts'
import { relativeState } from '../../core/frames'
import { createJobs } from '../../core/jobs'
import { validEarthMaps } from '../earthMaps'
import type { SunsetMaps } from '../sunset'
import { earthGround, earthRadius as R, maskBytes, maskHash } from './earth'
import { reliefLight } from './earthReliefLight'
import { createLod, createTerrainQueue } from './lod'
import { createMeshes, slotBytes } from './mesh'
import { centre } from './neighbours'
import { cells, header, stride, tileLength } from './tile'
import { createTerrainPose, type TerrainSample } from './view'

type Oracle = ReturnType<typeof earthGround>

// Only the authenticated C905 payload may seed a visual or its workers.
// Own the snapshot across the asynchronous digest and the worker lifetime.
export async function reliefMask(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== maskBytes)
    throw RangeError('Missing relief bits')
  const copy = bytes.slice()
  const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', copy))
  if (Array.from(sha, (n) => n.toString(16).padStart(2, '0')).join('') !== maskHash)
    throw Error('Incorrect relief digest')
  return copy
}

// Audit the transferred boundary and centre against the main-thread oracle
// before a tile can become resident. No replacement of heights or normals.
export function verifyRelief(oracle: Oracle, job: Job, data: Float64Array) {
  const [, face, level, col, row] = job.params
  if (job.seed !== oracle.seed || data.length !== tileLength || job.params[0] !== R)
    throw Error('Unexpected relief job')
  const v = { x: 0, y: 0, z: 0 }
  const n = 2 ** level!
  for (let j = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++) {
      if (j && j < cells && i && i < cells && (j !== cells / 2 || i !== cells / 2)) continue
      const k = header + (j * (cells + 1) + i) * stride
      centre(face!, (2 * (col! + i / cells)) / n - 1, (2 * (row! + j / cells)) / n - 1, v)
      const { x, y, z } = v
      const h = oracle.bed(x, y, z)
      if (
        data[k + 3] !== x ||
        data[k + 4] !== y ||
        data[k + 5] !== z ||
        data[k + 6] !== h ||
        data[k + 7] !== Math.max(0, h) ||
        data[k] !== x * (R + h) - data[0]! ||
        data[k + 1] !== y * (R + h) - data[1]! ||
        data[k + 2] !== z * (R + h) - data[2]!
      )
        throw Error('Unregistered relief tile')
    }
  }
}

export function reliefSpan(oracle: Oracle, axis: Vector3, altitude: number, near: number) {
  if (altitude > 5000) return 'smooth'
  if (altitude < 0.1) return 'submerged'
  if (Math.abs(axis.z) > Math.sin(Math.PI / 3)) return 'polar'
  if (altitude - oracle.height(axis) <= 6 + near) return 'clearance'
  return 'local'
}

// Companion to the private C2105 opaque scene. Borrow the same immutable
// maps, lifetime and sample. Only present local frames with status 'ready'.
// Draw staging behind a hold screen and acknowledge only completed submits.
export async function createEarthRelief(
  body: Body,
  seed: number,
  maps: SunsetMaps,
  worker: () => Worker,
  lifetime: AbortSignal,
  renderer: Pick<WebGPURenderer, 'initTexture'>,
  atmosphere: MeshBasicNodeMaterial,
) {
  lifetime.throwIfAborted()
  const width = maps.earth.day.width
  // The Sol catalogue converts km to m, differing by one binary64 ulp.
  if (
    body.id !== 'earth' ||
    !(Math.abs(body.radius - R) < 1e-7) ||
    (width !== 4096 && width !== 8192) ||
    !validEarthMaps(maps.earth, width)
  )
    throw RangeError('Expected registered Earth maps')
  if (!atmosphere.depthNode) throw Error('Missing C2105 depth')
  const loans = [
    atmosphere,
    maps.earth.day,
    maps.earth.cloud,
    maps.earth.lights,
    maps.coast.bits,
    maps.coast.area,
    maps.tables.direct,
    maps.tables.diffuse,
  ]
  let retired = false
  const retire = () => {
    retired = true
  }
  for (const map of loans) map.addEventListener('dispose', retire)
  let bits: Uint8Array
  try {
    bits = await reliefMask(maps.coast.bits.image.data as Uint8Array)
  } finally {
    for (const map of loans) map.removeEventListener('dispose', retire)
  }
  if (retired) throw Error('Relief maps retired')
  lifetime.throwIfAborted()
  const oracle = earthGround(bits, seed)
  const frame = { rotation: new Matrix3(), show: false }
  const meshes = createMeshes(R, frame)
  const lighting = reliefLight(body, maps, varying(meshes.point), oracle)
  lighting.receiver.root.material.depthNode = atmosphere.depthNode
  meshes.material.colorNode = lighting.colour
  meshes.material.maskNode = lighting.land
  meshes.staging.colorNode = normalLocal
  const pose = createTerrainPose(body)
  const rotation = new Matrix4()
  const frustum = new Frustum(),
    clip = new Matrix4(),
    bound = new Sphere()
  const axis = new Vector3()
  const star = { position: new Vector3(), velocity: new Vector3() }
  function lane(): JobPool {
    const pool = createJobs(() => {
      const w = worker()
      w.postMessage({ bits, seed })
      return w
    })
    return {
      ...pool,
      async submit(job, signal) {
        const data = await pool.submit(job, signal)
        verifyRelief(oracle, job, data)
        return data
      },
    }
  }
  const pools = [lane(), lane()] as const
  const queue = createTerrainQueue(pools, { tilesPerUpdate: 32 })
  const lod = createLod(pools[0], 'ocean', R, seed, queue)
  const stats = {
    status: 'pending',
    collisionEligible: false,
    seed,
    bed: 0,
    dry: false,
    altitude: 0,
    visible: 0,
    drawn: 0,
    held: 0,
    missedDraws: 0,
    missedBudget: 0,
    peakUpload: 0,
    upload: 0,
    shadowUpload: 0,
    shadowFills: 0,
  }
  let awaiting = false
  const root = new Group()
  root.add(meshes.root, lighting.receiver.root)
  root.visible = false
  function update(sample: TerrainSample) {
    root.visible = false
    if (lod.stats().disposed) throw Error('Retired relief')
    if (awaiting) stats.missedDraws++
    awaiting = false
    stats.status = 'pending'
    stats.drawn = stats.visible = stats.upload = stats.shadowUpload = 0
    lighting.receiver.root.visible = false
    const { camera, source, primary, allowance } = sample
    pose.update(sample)
    const { view, spin, sun } = pose
    const eye = view.position
    const altitude = eye.length() - R
    relativeState(source, primary, star)
    const distance = star.position.length()
    if (!(
      Number.isFinite(altitude) &&
      source.id === 'sun' &&
      distance > 1.4e11 &&
      distance < 1.6e11 &&
      Number.isSafeInteger(allowance) &&
      allowance >= 0 &&
      camera.near > 0 &&
      camera.far > 400000 &&
      !camera.view?.enabled &&
      !camera.filmOffset &&
      !camera.reversedDepth
    ))
      throw RangeError('Invalid relief view')
    axis.copy(eye).normalize()
    stats.altitude = altitude
    stats.bed = oracle.bed(axis.x, axis.y, axis.z)
    stats.dry = oracle.dry(axis.x, axis.y, axis.z)
    const span = reliefSpan(oracle, axis, altitude, camera.near)
    if (span !== 'local') {
      stats.status = span
      if (span !== 'smooth') stats.held++
      return span
    }
    frame.rotation.setFromMatrix4(rotation.makeRotationFromQuaternion(spin))
    lighting.update(eye, sun, distance, sample.time)
    // Use extra angular resolution for the silhouette. C405 uses generic
    // ocean height only for prioritization. All actual data comes from C905.
    view.pixelHeight = Math.max(1000, view.pixelHeight)
    lod.update(view)
    if (lod.stats().failed) throw Error('Earth relief delivery failed')
    if (!lod.stats().pending && !lod.stats().fallback) {
      meshes.update(lod.leaves, eye, sun, Math.min(1048576, allowance))
      const gpu = meshes.stats()
      stats.upload = gpu.upload
      stats.peakUpload = Math.max(stats.peakUpload, stats.upload)
      if (gpu.pending * slotBytes > gpu.upload) stats.missedBudget++
      clip
        .copy(camera.matrixWorldInverse)
        .setPosition(0, 0, 0)
        .multiply(rotation)
        .premultiply(camera.projectionMatrix)
      frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth)
      for (const mesh of meshes.root.children as Mesh[]) {
        if (mesh.material === meshes.staging) {
          if (!mesh.visible) continue
          const grid = mesh.geometry.getAttribute('grid')
          let d = 0
          for (let i = 0; i < grid.count; i++)
            d = Math.max(d, grid.getX(i) ** 2 + grid.getY(i) ** 2 + grid.getZ(i) ** 2)
          // Both eye and endpoint residuals have at most 16 m per
          // component. Also pad for FP32 rotation at planet scale.
          mesh.geometry.boundingSphere ??= new Sphere()
          mesh.geometry.boundingSphere.radius = Math.sqrt(d) + 80
          continue
        }
        mesh.visible = false
        if (gpu.current) {
          stats.visible++
          bound.center.copy(mesh.position)
          bound.radius = mesh.geometry.boundingSphere!.radius
          mesh.visible = frustum.intersectsSphere(bound)
          if (mesh.visible) stats.drawn++
        }
      }
      root.visible = true
      awaiting = !gpu.current
      if (gpu.current && gpu.active) {
        const bytes = lighting.shadow.update(axis, allowance)
        if (bytes < 0) {
          root.visible = false
          stats.drawn = stats.visible = 0
          stats.missedBudget++
        } else {
          stats.shadowUpload = bytes
          if (bytes) renderer.initTexture(lighting.shadow.map)
          stats.shadowFills = lighting.shadow.fills()
          lighting.receiver.update(sample, spin, view.direction)
          lighting.receiver.root.visible = axis.dot(sun) < 0.14
          return (stats.status = 'ready')
        }
      }
    }
    stats.held++
    return (stats.status = 'pending')
  }
  function submitted() {
    if (!awaiting) return
    awaiting = false
    const expected = meshes.stats().pending - stats.upload / slotBytes
    meshes.submitted()
    if (meshes.stats().pending > expected) stats.missedDraws++
  }
  function dispose() {
    if (lod.stats().disposed) return
    lifetime.removeEventListener('abort', dispose)
    for (const map of loans) map.removeEventListener('dispose', dispose)
    awaiting = root.visible = false
    stats.drawn = stats.visible = stats.upload = stats.shadowUpload = 0
    stats.status = 'retired'
    lod.dispose()
    for (const pool of pools) pool.dispose()
    meshes.dispose()
    lighting.solar.dispose()
    lighting.receiver.dispose()
    root.removeFromParent()
  }
  for (const map of loans) map.addEventListener('dispose', dispose)
  lifetime.addEventListener('abort', dispose, { once: true })
  return {
    root,
    solar: lighting.solar,
    withDetail: lighting.withDetail,
    update,
    submitted,
    dispose,
    stats: () => stats as Readonly<typeof stats>,
    jobs: queue.stats,
    selection: lod.stats,
    slots: meshes.stats,
  }
}
