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
import type { Body, Frame, JobPool, Random, WorldVisual } from '../../core/contracts'
import { bodyRotation, relativePosition, relativeState } from '../../core/frames'
import type { TerrainQueue } from '../../core/terrainQueue'
import { createLod } from './lod'
import { OrbitalSurface } from '../orbitalDetail'
import { createGroundMaterial, detailBytes, litSlotBytes } from './material'
import { DrawnCover } from './mesh'
import { checkWorld, scale } from './relief'
import { cells, tileLength } from './tile'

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
  const sun = new Vector3()
  const spin = new Quaternion(),
    inverse = new Quaternion()
  const view = { ...state, direction: new Vector3(), verticalFov: 0, pixelHeight: 0, aspect: 0 }
  function update({ observer, primary, source, camera, time, pixelHeight }: TerrainSample) {
    if (primary.id !== body.id || !Number.isFinite(time)) throw RangeError('Invalid terrain epoch')
    relativeState(observer, primary, state)
    relativePosition(source, primary, sun)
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
  return { update, view, spin, sun }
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
  const surface = globe.root instanceof OrbitalSurface ? globe.root : undefined
  const frame = { body, rotation: new Matrix3(), show: false, cover, surface }
  const ground = createGroundMaterial(kind, radius, random, frame)
  const rotation = new Matrix4(),
    clip = new Matrix4(),
    lastClip = new Matrix4(),
    lastSun = new Vector3()
  let lastEpoch = 0,
    lastCorner = 0,
    lastCoordinates = 0,
    lastReversed = false
  const frustum = new Frustum(),
    bound = new Sphere(),
    residual = new Vector3()
  const quantum = 2 ** (Math.ceil(Math.log2(radius)) - 18)
  const relief = 16000 * scale(radius)
  // Every stitched edge spans at most two grid intervals. Normalising a
  // cube face is 1-Lipschitz, so the unit directions differ by at most
  // 4 / cells. Projecting a triangle onto its first vertex's direction
  // bounds the whole facet below by (radius - relief) * (1 - 8 / cells²).
  // Pad both radii for float reconstruction and projection.
  const padding = radius * 2 ** -16
  const inner = (radius - relief) * (1 - 8 / cells ** 2) - padding
  const outer = radius + relief + padding
  const limb = Math.sqrt(outer ** 2 - inner ** 2)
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

  function unchanged(epoch: number, camera: PerspectiveCamera) {
    clip
      .copy(camera.matrixWorldInverse)
      .setPosition(0, 0, 0)
      .multiply(rotation)
      .premultiply(camera.projectionMatrix)
    // Include shifted and cropped projections in the near-plane bound.
    const m = camera.projectionMatrix.elements
    const corner =
      camera.near * Math.hypot(1, (1 + Math.abs(m[8])) / m[0], (1 + Math.abs(m[9])) / m[5])
    // A current, visible cover has no outstanding writes or dissolves.
    // An unchanged selection epoch pins its exact eye and leaves. Check
    // the rest of the projection (including roll) and light before
    // retaining last frame's mesh transforms and visibility.
    if (
      frame.show &&
      stats.current &&
      epoch === lastEpoch &&
      lastCoordinates === camera.coordinateSystem &&
      lastReversed === camera.reversedDepth &&
      lastCorner === corner &&
      lastClip.equals(clip) &&
      lastSun.equals(pose.sun)
    )
      return true
    lastEpoch = epoch
    lastCoordinates = camera.coordinateSystem
    lastReversed = camera.reversedDepth
    lastCorner = corner
    lastClip.copy(clip)
    lastSun.copy(pose.sun)
    return false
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
    stats.upload = stats.staged = 0
    stats.painted = 0
    stats.level = -1
    cover?.begin(eye)
    rotation.makeRotationFromQuaternion(spin)
    frame.rotation.setFromMatrix4(rotation)
    // The orbital root lives in scene coordinates. Terrain bypasses the
    // camera translation and rotates only the reconstructed relative point.
    globe.root.quaternion.copy(spin)
    // getWorldDirection in pose.update already refreshed the world matrix.
    globe.root.position.setFromMatrixPosition(camera.matrixWorld)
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
        awaiting = true
        if (unchanged(lod.plan[0]!.epoch, camera)) return
        ground.update(lod.leaves, eye, sun, budget - stats.upload)
        stats.upload += ground.stats().upload
      }
    }
    stats.drawn = 0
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
    if (surface) surface.sphere.visible = !frame.show
    else globe.root.visible = !frame.show
    stats.hold = !frame.show && distance <= radius + relief + camera.near

    if (!lod || !initialized) return
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth)
    residual.copy(eye).divideScalar(quantum).round().multiplyScalar(quantum).sub(eye)
    // A ray longer than these two tangents must cross the closed cover
    // first. Only use that occlusion when the whole near plane is outside
    // the outer sphere.
    const horizon =
      distance > outer + lastCorner ? Math.sqrt(distance ** 2 - inner ** 2) + limb : Infinity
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
      mesh.visible =
        bound.center.lengthSq() <= (horizon + bound.radius) ** 2 && frustum.intersectsSphere(bound)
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
