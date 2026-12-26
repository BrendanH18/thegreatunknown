import {
  BufferAttribute,
  BufferGeometry,
  Group,
  type Matrix3,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu'
import {
  attribute,
  cameraViewMatrix,
  dot,
  modelPosition,
  normalLocal,
  normalize,
  positionLocal,
  screenCoordinate,
  uniform,
  vec3,
  vec4,
} from 'three/tsl'
import type { Vec3 } from '../../core/contracts'
import { splitLimit } from './lod'
import { address } from './neighbours'
import { type Leaves, patterns, stitchMask } from './stitch'
import { cells, header, stride } from './tile'

const components = (cells + 1) ** 2 * 3
export const slotBytes = components * 3 * 4 + cells ** 2 * 6 * 2
// Reserve both complete covers before first use, including mask replacements.
export const reservation = 2 * (6 + 3 * splitLimit) * slotBytes

/** Opt-in measurements at the radial ground point. Both covers contribute
 * during a dithered transition, so report the finest one actually drawn. */
export class DrawnCover {
  painted = 0
  level = -1
  private face = 0
  private u = 0
  private v = 0

  begin({ x, y, z }: Readonly<Vec3>) {
    this.painted = 0
    this.level = -1
    // Invert the six outward cube frames used by tile.direction.
    const r = Math.max(Math.abs(x), Math.abs(y), Math.abs(z))
    if (Math.abs(x) === r) {
      this.face = x > 0 ? 0 : 1
      this.u = y / x
      this.v = z / r
    } else if (Math.abs(y) === r) {
      this.face = y > 0 ? 2 : 3
      this.u = -x / y
      this.v = z / r
    } else {
      this.face = z > 0 ? 4 : 5
      this.u = x / r
      this.v = y / z
    }
  }

  draw(key: number, level: number) {
    this.painted++
    if (level <= this.level) return
    const n = 2 ** level
    const col = Math.min(n - 1, Math.floor(((1 + this.u) * n) / 2))
    const row = Math.min(n - 1, Math.floor(((1 + this.v) * n) / 2))
    if (Math.floor(key / 16) === address(this.face, n, col, row)) this.level = level
  }
}

class Slot {
  readonly anchor = new Vector3()
  readonly grid = new BufferAttribute(new Float32Array(components), 3)
  readonly low = new BufferAttribute(new Float32Array(components), 3)
  readonly normal = new BufferAttribute(new Float32Array(components), 3)
  readonly index = new BufferAttribute(new Uint16Array(cells ** 2 * 6), 1)
  readonly geometry = new BufferGeometry()
    .setAttribute('grid', this.grid)
    .setAttribute('position', this.low)
    .setAttribute('normal', this.normal)
    .setIndex(this.index)
  readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>
  key = -1
  level = -1
  wanted = false
  live = false
  ready = false
  drawn = false

  constructor(material: MeshBasicNodeMaterial, cover?: DrawnCover) {
    this.mesh = new Mesh(this.geometry, material)
    this.mesh.frustumCulled = false // low coordinates alone cannot bound this patch
    this.mesh.onAfterRender = () => {
      this.drawn = true
      if (cover && this.mesh.material !== material) cover.draw(this.key, this.level)
    }
  }

  write(data: Float64Array, mask: number, radius: number, quantum: number) {
    this.anchor.fromArray(data).divideScalar(quantum).round().multiplyScalar(quantum)
    for (let i = header, j = 0; i < data.length; i += stride) {
      const r = radius + data[i + 6]!
      for (let k = 0; k < 3; k++, j++) {
        const p = data[i + 3 + k]! * r
        const high = Math.round(p / quantum) * quantum
        this.grid.array[j] = high - this.anchor.getComponent(k)
        this.low.array[j] = p - high
        this.normal.array[j] = data[i + 8 + k]!
      }
    }
    const pattern = patterns[mask]!
    this.index.array.set(pattern)
    // Staging writes neither depth nor colour. A single indexed triangle
    // uploads the complete attributes and index while avoiding a hidden
    // draw of the entire patch. Restore the full range on acknowledgement.
    this.geometry.setDrawRange(0, 3)
    this.grid.needsUpdate =
      this.low.needsUpdate =
      this.normal.needsUpdate =
      this.index.needsUpdate =
        true
    this.ready = this.live = false
  }
}

/** Optional inertial presentation for C1305. Without it retain the C505
 * identity root and camera at zero oriented in body axes. */
export interface TerrainFrame {
  rotation: Matrix3 // body to inertial, with the eye already subtracted
  show: boolean
  cover?: DrawnCover | undefined
}

export function createMeshes(radius: number, frame?: TerrainFrame) {
  const root = new Group()
  const quantum = 2 ** (Math.ceil(Math.log2(radius)) - 18)
  const origin = new Vector3()
  const low = uniform(new Vector3())
  const light = uniform(new Vector3())
  // Tile translation and grid are small integer multiples of a power of
  // two. Add them exactly BEFORE the residual so different tile origins
  // reconstruct the same camera-relative endpoint on both sides.
  const high = modelPosition.add(attribute('grid', 'vec3'))
  const point = high.add(positionLocal.sub(low))
  const material = new MeshBasicNodeMaterial()
  material.colorNode = vec3(0.65, 0.49, 0.34).mul(
    dot(normalize(normalLocal), light).max(0).mul(16).add(0.035),
  )
  const staging = material.clone()
  // Use the same view position for projection and logarithmic depth.
  const relative = frame ? uniform(frame.rotation).mul(point) : point
  material.setupPositionView = staging.setupPositionView = () =>
    cameraViewMatrix.mul(vec4(relative, frame ? 0 : 1)).xyz
  staging.colorWrite = staging.depthWrite = false

  // Complementary opaque samples. Each pixel sees exactly one closed cover
  // with its own depth, even where a replacement is behind its parent.
  const fraction = uniform(0)
  function pass(base: MeshBasicNodeMaterial) {
    const incoming = new MeshBasicNodeMaterial()
    const outgoing = new MeshBasicNodeMaterial()
    const xy = screenCoordinate.floor().mod(2)
    const rank = xy.x.add(xy.y).mod(2).mul(2).add(xy.y)
    incoming.maskNode = rank.lessThan(fraction)
    outgoing.maskNode = rank.greaterThanEqual(fraction)
    base.setupPositionView =
      incoming.setupPositionView =
      outgoing.setupPositionView =
        material.setupPositionView
    return { base, incoming, outgoing }
  }
  const near = frame && pass(material)
  let far: ReturnType<typeof pass> | undefined
  let farThreshold = Infinity
  function setApproach(colour: MeshBasicNodeMaterial['colorNode'], threshold: number) {
    far ??= pass(new MeshBasicNodeMaterial())
    far.base.colorNode = colour
    farThreshold = threshold
  }

  const ids = new Set<number>()
  const pool = new Map<number, Slot>()
  const free: Slot[] = []
  const keys: number[] = []
  const batch: Slot[] = []
  const stats = {
    active: 0,
    pending: 0,
    bytes: 0,
    peakBytes: 0,
    upload: 0,
    swaps: 0,
    transition: 0,
    current: false,
    disposed: false,
  }
  function retire(slot: Slot) {
    pool.delete(slot.key)
    root.remove(slot.mesh)
    free.push(slot)
  }

  function trim() {
    while (free.length > Math.min(32, Math.max(0, stats.active - 6))) {
      free.pop()!.geometry.dispose()
      stats.bytes -= slotBytes
    }
  }

  function update(leaves: Leaves, eye: Readonly<Vec3>, sun: Readonly<Vec3>, allowance: number) {
    if (stats.disposed) throw Error('Terrain meshes disposed')
    if (!Number.isSafeInteger(allowance) || allowance < 0 || allowance > 1048576)
      throw RangeError('Invalid terrain upload allowance')
    if (leaves.length > 6 + 3 * splitLimit) throw RangeError('Terrain capacity exceeded')
    // Limit the integer part even if the camera is at astronomical distance.
    origin
      .copy(eye)
      .divideScalar(quantum)
      .clampScalar(-(2 ** 22), 2 ** 22)
      .round()
      .multiplyScalar(quantum)
    low.value.copy(eye).sub(origin)
    light.value.copy(sun).normalize()
    batch.length = stats.upload = stats.pending = 0
    stats.current = false
    const active = far && Math.hypot(eye.x, eye.y, eye.z) > farThreshold ? far : near
    if (active && stats.transition)
      active.incoming.colorNode = active.outgoing.colorNode = active.base.colorNode
    for (const slot of pool.values()) {
      slot.mesh.position.subVectors(slot.anchor, origin)
      slot.mesh.visible = slot.live || stats.transition > 0
      if (active && slot.mesh.visible) {
        slot.mesh.material =
          !stats.transition || (slot.live && slot.wanted)
            ? active.base
            : slot.live
              ? active.outgoing
              : active.incoming
      }
    }
    // Keep both acknowledged cuts immutable until the dissolve finishes.
    if (stats.transition) return
    if (ids.size === 0 && stats.active === leaves.length) {
      let same = true
      for (let i = 0; i < leaves.length; i++)
        if (Math.floor(keys[i]! / 16) !== leaves[i]!.id) same = false
      if (same) {
        stats.current = true
        return
      }
    }
    ids.clear()
    keys.length = leaves.length
    for (const tile of leaves) ids.add(tile.id)
    for (const slot of pool.values()) slot.wanted = false
    let allLive = stats.active === leaves.length
    for (let i = 0; i < leaves.length; i++) {
      const t = leaves[i]!
      const key = 16 * t.id + stitchMask(t, ids)
      keys[i] = key
      const slot = pool.get(key)
      if (slot) slot.wanted = true
      if (!slot?.live) allLive = false
    }
    // Cancel superseded staging even if the old selector objects were recycled.
    for (const slot of pool.values()) {
      if (!slot.wanted && !slot.live) retire(slot)
    }
    // Camera motion can reorder priorities without changing any tile or
    // seam. There is no new cover to dissolve to in that case.
    if (allLive) {
      ids.clear()
      stats.current = true
      trim()
      return
    }

    for (let i = 0; i < leaves.length; i++) {
      const key = keys[i]!
      let slot = pool.get(key)
      if (slot?.ready) continue
      stats.pending++
      if (stats.upload + slotBytes > allowance) continue
      stats.upload += slotBytes
      if (!slot) {
        if (free.length === 0) {
          stats.bytes += slotBytes
          stats.peakBytes = Math.max(stats.bytes, stats.peakBytes)
          free.push(new Slot(staging, frame?.cover))
        }
        slot = free.pop()!
        slot.key = key
        slot.level = leaves[i]!.level
        slot.write(leaves[i]!.data!, key % 16, radius, quantum)
        slot.mesh.position.subVectors(slot.anchor, origin)
        slot.wanted = true
        pool.set(key, slot)
        root.add(slot.mesh)
      }
      slot.mesh.material = staging
      slot.mesh.visible = true
      slot.drawn = false
      batch.push(slot)
    }
    trim()
  }

  function submitted() {
    if (stats.disposed || !ids.size) return
    for (const slot of batch) {
      slot.mesh.visible = false
      if (slot.drawn) {
        slot.geometry.setDrawRange(0, patterns[slot.key % 16]!.length)
        slot.ready = true
        stats.pending--
      }
    }
    batch.length = 0
    if (stats.pending) return
    if (frame?.show && stats.active && stats.transition < 3) {
      fraction.value = ++stats.transition
      return
    }
    stats.transition = 0
    // Publish one closed cover. No partial quartet or stale neighbour mask.
    for (const slot of pool.values()) {
      if (!slot.wanted) retire(slot)
      else {
        slot.live = true
        slot.mesh.visible = frame?.show ?? true
        slot.mesh.material = material
      }
    }
    stats.active = pool.size
    stats.swaps++
    ids.clear()
    trim()
  }

  function clear() {
    for (const slot of pool.values()) retire(slot)
    stats.active = stats.pending = stats.upload = batch.length = 0
    stats.current = false
    stats.transition = keys.length = 0
    ids.clear()
    trim()
  }

  function dispose() {
    if (stats.disposed) return
    stats.disposed = true
    root.removeFromParent()
    clear()
    material.dispose()
    staging.dispose()
    near?.incoming.dispose()
    near?.outgoing.dispose()
    far?.base.dispose()
    far?.incoming.dispose()
    far?.outgoing.dispose()
  }

  return {
    root,
    material,
    staging,
    point,
    quantum,
    // Borrowed. Rewritten for the eye of each update.
    origin: origin as Readonly<Vector3>,
    setApproach,
    update,
    clear,
    submitted,
    dispose,
    stats: (): Readonly<typeof stats> => stats,
  }
}
