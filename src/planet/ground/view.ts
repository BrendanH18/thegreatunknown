import {
  Frustum,
  Group,
  Matrix3,
  Matrix4,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Sphere,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu'
import { bodyRotation, relativeState } from '../../core'
import type { Body, Frame, JobPool, Random, WorldVisual } from '../../core/contracts'
import type { TerrainQueue } from '../../core/terrainQueue'
import { createLod } from './lod'
import { createGroundMaterial, detailBytes, litSlotBytes } from './material'
import { DrawnCover } from './mesh'
import { checkWorld, scale } from './relief'
import { tileLength } from './tile'

export interface TerrainSample {
  // One presentation epoch. Observer is the actual eye, including any
  // chase arm and its velocity. Camera orientation is inertial.
  observer: Frame
  primary: Frame
  source: Frame
  camera: PerspectiveCamera
  time: number
  pixelHeight: number
  allowance: number
}

// Reserve two complete cuts alongside the low-preset cockpit. Each split
// replaces one leaf with four, retaining the parent only on the CPU.
const flightSplits = 144
const geometry = 2 * (6 + 3 * flightSplits) * litSlotBytes
// A shared tile starts with two atomic words. Reserve the larger of
// the shared and transferable layouts, also while old jobs drain.
const reservedTileBytes = tileLength * 8 + 8
export const terrainBudget = {
  gpu: geometry + detailBytes,
  // Keep these reservations even during a cancelled writer's drain.
  mirror: geometry + 256 ** 2 * 4,
  outstanding: 2 * reservedTileBytes,
  decoded: (6 + flightSplits * 4) * reservedTileBytes,
  upload: 1048576,
} as const

export function createTerrainPose(body: Body) {
  const state = { position: new Vector3(), velocity: new Vector3() }
  const star = { position: new Vector3(), velocity: new Vector3() }
  const spin = new Quaternion(),
    inverse = new Quaternion()
  const view = { ...state, direction: new Vector3(), verticalFov: 0, pixelHeight: 0, aspect: 0 }
  function update({ observer, primary, source, camera, time, pixelHeight }: TerrainSample) {
    if (primary.id !== body.id || !Number.isFinite(time)) throw RangeError('Invalid terrain epoch')
    relativeState(observer, primary, state)
    relativeState(source, primary, star)
    const sun = star.position
    if (!(sun.lengthSq() > 0 && Number.isFinite(sun.lengthSq())))
      throw RangeError('Invalid terrain light')
    bodyRotation(body, time, spin)
    inverse.copy(spin).invert()
    sun.applyQuaternion(inverse).normalize()
    const p = state.position.applyQuaternion(inverse)
    const v = state.velocity.applyQuaternion(inverse)
    // d(R^-1 r)/dt = R^-1 v - omega x (R^-1 r)
    v.x += body.spinRate * p.y
    v.y -= body.spinRate * p.x
    camera.getWorldDirection(view.direction).applyQuaternion(inverse)
    view.verticalFov = camera.getEffectiveFOV()
    view.aspect = camera.aspect
    view.pixelHeight = pixelHeight
  }
  return { update, view, spin, sun: star.position }
}

/** Transfer ownership of the already admitted orbital visual.
 * Borrow the terrain lanes and the renderer for the entire visit.
 * Add only this identity root to the scene. Acknowledge successful draws. */
export function createTerrainView(
  body: Body,
  seed: number,
  pool: JobPool,
  random: Random,
  globe: WorldVisual<Object3D>,
  renderer: Pick<WebGPURenderer, 'initTexture'>,
  queue?: TerrainQueue,
  measureCover = false,
) {
  const { kind, radius } = body
  checkWorld(kind, radius, seed)
  const root = new Group()
  const pose = createTerrainPose(body)
  const cover = measureCover ? new DrawnCover() : undefined
  const frame = { body, rotation: new Matrix3(), show: false, cover }
  const ground = createGroundMaterial(kind, radius, random, frame)
  const rotation = new Matrix4(),
    clip = new Matrix4()
  const frustum = new Frustum(),
    bound = new Sphere(),
    residual = new Vector3()
  const quantum = 2 ** (Math.ceil(Math.log2(radius)) - 18)
  let lod: ReturnType<typeof createLod> | undefined
  let initialized = false
  let awaiting = false
  root.add(globe.root, ground.root)
  const stats = {
    terrain: false,
    collisionEligible: false,
    hold: false,
    current: false,
    active: 0,
    drawn: 0,
    painted: 0,
    level: -1,
    staged: 0,
    pending: 0,
    fallback: 0,
    limited: false,
    transition: 0,
    swaps: 0,
    handoffs: 0,
    missedFrames: 0,
    missedDraws: 0,
    cancelled: 0,
    upload: 0,
    peakUpload: 0,
    bytes: 0,
    peakBytes: 0,
    decoded: 0,
    peakDecoded: 0,
    failed: 0,
    disposed: false,
  }
  let retiredCancellations = 0,
    retiredFailures = 0
  function release() {
    if (!lod) return
    stats.peakDecoded = Math.max(stats.peakDecoded, lod.stats().peak * tileLength * 8)
    lod.dispose()
    retiredCancellations += lod.stats().cancelled
    retiredFailures += lod.stats().failed
    lod = undefined
    ground.clear()
  }

  function update(sample: TerrainSample) {
    if (stats.disposed) throw Error('Terrain view disposed')
    const { camera, allowance, time } = sample
    if (!Number.isSafeInteger(allowance) || allowance < 0)
      throw RangeError('Invalid terrain budget')
    const budget = Math.min(terrainBudget.upload, allowance)
    pose.update(sample)
    const { view, spin, sun } = pose
    const eye = view.position
    const distance = eye.length()
    if (!(distance > 0 && Number.isFinite(distance))) throw RangeError('Invalid terrain position')
    if (awaiting) stats.missedDraws++
    awaiting = false
    stats.upload = stats.drawn = stats.staged = 0
    stats.painted = 0
    stats.level = -1
    cover?.begin(eye)
    rotation.makeRotationFromQuaternion(spin)
    frame.rotation.setFromMatrix4(rotation)
    // The orbital root lives in scene coordinates. Terrain bypasses the
    // camera translation and rotates only the reconstructed relative point.
    globe.root.quaternion.copy(spin)
    camera.getWorldPosition(globe.root.position)
    globe.root.position.addScaledVector(residual.copy(eye).applyQuaternion(spin), -1)
    globe.update(eye, sun, time)

    if (distance > 2 * radius) release()
    else {
      lod ??= createLod(pool, kind, radius, seed, queue, flightSplits)
      lod.update(view)
      if (!initialized && budget >= detailBytes) {
        renderer.initTexture(ground.detail)
        stats.upload = detailBytes
        initialized = true
      }
      if (initialized) {
        ground.update(lod.leaves, eye, sun, budget - stats.upload)
        stats.upload += ground.stats().upload
        awaiting = true
      }
    }
    const selection = lod?.stats()
    const gpu = ground.stats()
    stats.pending =
      (selection?.pending ?? 0) + (initialized ? gpu.pending : (lod?.leaves.length ?? 0))
    stats.fallback = selection?.fallback ?? 0
    stats.limited = selection?.limited ?? false
    stats.current = gpu.active > 0 && gpu.current && !stats.pending
    stats.active = gpu.active
    stats.transition = gpu.transition
    stats.swaps = gpu.swaps
    stats.cancelled = retiredCancellations + (selection?.cancelled ?? 0)
    stats.failed = retiredFailures + (selection?.failed ?? 0)
    stats.bytes = initialized ? gpu.bytes : 0
    stats.decoded = (selection?.resident ?? 0) * tileLength * 8
    stats.peakDecoded = Math.max(stats.peakDecoded, (selection?.peak ?? 0) * tileLength * 8)
    stats.peakBytes = Math.max(stats.peakBytes, stats.bytes)
    stats.peakUpload = Math.max(stats.peakUpload, stats.upload)
    if (lod && (!initialized || gpu.pending * litSlotBytes > gpu.upload)) stats.missedFrames++

    // Warm from one radius up. Require the actual current cut, including
    // neighbour masks, before making the first substitution. Never draw the
    // reference sphere underneath terrain, even below mean sea level.
    frame.show = frame.show ? distance < 1.6 * radius : distance <= 1.4 * radius && stats.current
    if (frame.show !== stats.terrain) stats.handoffs++
    stats.terrain = frame.show
    globe.root.visible = !frame.show
    stats.hold = !frame.show && distance <= radius + 16000 * scale(radius) + camera.near

    if (!lod || !initialized) return
    clip
      .copy(camera.matrixWorldInverse)
      .setPosition(0, 0, 0)
      .multiply(rotation)
      .premultiply(camera.projectionMatrix)
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth)
    residual.copy(eye).divideScalar(quantum).round().multiplyScalar(quantum).sub(eye)
    for (const mesh of ground.root.children as Mesh[]) {
      if (!mesh.visible) continue
      if (mesh.material === ground.staging) {
        stats.staged++
        continue // even an offscreen write must be acknowledged
      }
      if (!frame.show) {
        mesh.visible = false
        continue
      }
      bound.center.addVectors(mesh.position, residual)
      // Pad reconstructed positions for Float32 projection error.
      bound.radius = mesh.geometry.boundingSphere!.radius + radius * 2 ** -19
      mesh.visible = frustum.intersectsSphere(bound)
      if (mesh.visible) stats.drawn++
    }
  }
  function submitted() {
    if (!awaiting) return
    awaiting = false
    if (cover) {
      stats.painted = cover.painted
      stats.level = cover.level
    }
    const expected = ground.stats().pending - stats.staged
    ground.submitted()
    if (ground.stats().pending > expected) stats.missedDraws++
  }
  function dispose() {
    if (stats.disposed) return
    stats.disposed = true
    awaiting = false
    release()
    ground.dispose()
    globe.dispose()
    root.removeFromParent()
    root.clear()
    stats.terrain = stats.current = stats.hold = stats.limited = false
    stats.painted = 0
    stats.level = -1
    stats.cancelled = retiredCancellations
    stats.active =
      stats.drawn =
      stats.staged =
      stats.transition =
      stats.pending =
      stats.fallback =
        0
    stats.bytes = stats.decoded = stats.upload = 0
  }
  return { root, update, submitted, dispose, stats: (): Readonly<typeof stats> => stats }
}
