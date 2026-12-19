import type { JobPool, Vec3 } from '../../core/contracts'
import type { TerrainQueue } from '../../core/terrainQueue'
import { address, centre, neighbour } from './neighbours'
import { checkWorld, contactHeight, floorHeight, scale } from './relief'
import { cells, maxLevel, tileLength } from './tile'

export { createTerrainQueue } from '../../core/terrainQueue'

export interface GroundView {
  position: Readonly<Vec3> // body-local m
  direction: Readonly<Vec3> // unit forward
  velocity: Readonly<Vec3> // body-local m/s
  verticalFov: number // degrees
  pixelHeight: number // physical drawing buffer
  aspect: number
}

export const splitLimit = 192
const leadSeconds = 0.3

class Tile {
  id = 0
  face = 0
  level = 0
  col = 0
  row = 0
  centre = { x: 0, y: 0, z: 0 }
  span = 0
  bound = 0
  priority = 0
  visible = false
  split = false
  wasSplit = false
  open = false
  epoch = 0
  firstChild = 0
  parent: Tile | undefined
  acrossU: Tile | undefined
  acrossV: Tile | undefined
  data: Float64Array | undefined
}

/** One body, borrowed W1 pool. All selections are borrowed through the next update. */
export function createLod(
  pool: JobPool,
  key: string,
  radius: number,
  seed: number,
  queue?: TerrainQueue,
  maxSplits = splitLimit,
) {
  checkWorld(key, radius, seed)
  if (!Number.isInteger(maxSplits) || maxSplits < 1 || maxSplits > splitLimit)
    throw RangeError('Invalid terrain split limit')
  const kind = key
  // C305 worst case: 3.225 km base + 8.51 km shields + 1.44 km craters
  // + 1.2 km lava + 1.02 km erosion. Also covers the separate ocean model.
  const relief = 16_000 * scale(radius)
  const inner = radius - relief
  const limb = Math.sqrt(4 * radius * relief)
  const tiles = new Map<number, Tile>()
  const free: Tile[] = []
  const plan: Tile[] = []
  const candidates: Tile[] = []
  const splits: Tile[] = []
  const leaves: Tile[] = []
  const position = { x: 0, y: 0, z: 0 }
  const direction = { x: 0, y: 0, z: 0 }
  const velocity = { x: 0, y: 0, z: 0 }
  const predicted = { x: 0, y: 0, z: 0 }
  const stats = {
    wanted: 0,
    resident: 0,
    peak: 0,
    pending: 0,
    committed: 0,
    visible: 0,
    fallback: 0,
    cancelled: 0,
    failed: 0,
    limited: false,
    disposed: false,
  }
  const delivery = queue?.attach(pool, {
    plan,
    key,
    radius,
    seed,
    stats,
    length: tileLength,
    limit: 6 + 4 * maxSplits,
  })
  let epoch = 0,
    cursor = 0,
    sequence = 0
  let active: { tile: Tile; controller: AbortController } | undefined
  let stable = false,
    committedResident = 0,
    lastFov = 0,
    lastHeight = 0,
    lastAspect = 0
  let ground = 0,
    focal = 0,
    tangent = 0,
    secant = 0,
    horizon = 0,
    futureHorizon = 0,
    height = 0,
    futureHeight = 0

  function score(t: Tile, p: Readonly<Vec3>, limit: number, altitude: number) {
    const d = t.centre
    // Normalisation on a cube face is 1-Lipschitz. Enclose the half
    // diagonal plus relief, and test against the viewport's diagonal cone.
    const bound = t.bound
    const x = d.x * radius - p.x,
      y = d.y * radius - p.y,
      z = d.z * radius - p.z
    const r2 = x * x + y * y + z * z
    if (r2 > (limit + bound) ** 2) return 0
    const along = x * direction.x + y * direction.y + z * direction.z
    const side = along * tangent + bound * secant
    if (side < 0 || r2 - along * along > side * side) return 0
    // Estimate unresolved displacement as 1/16 of a grid interval. Use
    // local surface radius for ranking only, never to discard coverage.
    const distance = Math.sqrt(
      (d.x * ground - p.x) ** 2 + (d.y * ground - p.y) ** 2 + (d.z * ground - p.z) ** 2,
    )
    return (
      (focal * t.span) / (16 * cells * Math.max(1e-9, altitude, distance - Math.SQRT1_2 * t.span))
    )
  }

  function add(face: number, level: number, col: number, row: number, parent?: Tile) {
    const n = 1 << level // level is bounded by 22
    const id = address(face, n, col, row)
    let t = tiles.get(id)
    if (!t) {
      t = free.pop() ?? new Tile()
      t.id = id
      t.face = face
      t.level = level
      t.col = col
      t.row = row
      t.parent = parent
      t.bound = (Math.SQRT2 * radius) / n + relief
      t.span =
        (2 * radius) / n / centre(face, (2 * col + 1) / n - 1, (2 * row + 1) / n - 1, t.centre)
      tiles.set(id, t)
    }
    t.priority = 0
    t.epoch = epoch
    t.wasSplit = t.split
    const threshold = t.wasSplit ? 6 : 8
    t.split = t.open = false
    plan.push(t)
    const current = score(t, position, horizon, height)
    t.visible = current > 0
    if (level === maxLevel) return
    if (current > threshold) t.priority = current
    else {
      const future = score(t, predicted, futureHorizon, futureHeight)
      if (future <= threshold) return
      // Prefetch may never outrank a visible split, even at zero distance.
      t.priority = future / (1 + future)
    }
    let i = candidates.length
    while (i && candidates[i - 1]!.priority > t.priority) {
      candidates[i] = candidates[i - 1]!
      i--
    }
    candidates[i] = t
  }

  // Before splitting a child, refine both external neighbours of its
  // parent if necessary. Its two siblings already have sufficient depth.
  // All prerequisites strictly decrease in level, even around cube corners.
  function split(t: Tile) {
    if (t.split || splits.length === maxSplits) return
    const p = t.parent
    if (p) {
      const n = 1 << p.level
      t.acrossU = tiles.get(neighbour(p.face, n, p.col, p.row, t.col % 2 ? 1 : -1, 0))!
      t.acrossV = tiles.get(neighbour(p.face, n, p.col, p.row, 0, t.row % 2 ? 1 : -1))!
      split(t.acrossU)
      split(t.acrossV)
      if (splits.length === maxSplits) return
    }
    t.split = true
    if (!t.wasSplit) stable = false
    splits.push(t)
    t.firstChild = plan.length
    for (let i = 0; i < 4; i++)
      add(t.face, t.level + 1, t.col * 2 + (i % 2), t.row * 2 + (i >> 1), t)
  }

  function pump() {
    if (active || stats.disposed) return
    while (plan[cursor]?.data) cursor++
    const tile = plan[cursor]
    if (!tile) return
    const request = { tile, controller: new AbortController() }
    active = request
    const params = new Float64Array([radius, tile.face, tile.level, tile.col, tile.row])
    // Transfer private results. W1 drains an aborted writer before running
    // the next request. No shared slot is recycled on early rejection.
    pool
      .submit({ domain: 'terrain', id: ++sequence, key, params, seed }, request.controller.signal)
      .then((data) => {
        if (active !== request) return
        if (data.length !== tileLength) throw new Error('Malformed terrain tile')
        active = undefined
        tile.data = data
        stats.resident++
        stats.peak = Math.max(stats.peak, stats.resident)
        stats.pending--
        pump()
      })
      .catch(() => {
        if (active !== request) return
        active = undefined
        stats.failed++ // keep the parent and retry on the next update
      })
  }

  function cancel() {
    if (!active) return
    active.controller.abort()
    active = undefined
    stats.cancelled++
  }

  function commit() {
    committedResident = stats.resident
    leaves.length = stats.fallback = stats.visible = stats.committed = 0
    for (let i = 0; i < 6; i++) if (!plan[i]!.data) return
    // Split order is topological. Re-test dependencies even for cached
    // quartets so reprioritisation cannot open a two-level seam.
    for (const t of splits) {
      if (t.parent && !(t.parent.open && t.acrossU!.open && t.acrossV!.open)) continue
      let ready = true
      for (let i = t.firstChild; i < t.firstChild + 4; i++) if (!plan[i]!.data) ready = false
      t.open = ready
    }
    for (const t of plan) {
      if (t.open || (t.parent && !t.parent.open)) continue
      leaves.push(t)
      if (t.split) stats.fallback++
      if (t.visible) stats.visible++
    }
    stats.committed = leaves.length
  }

  function deliver() {
    cursor = 0
    if (delivery) delivery.update(epoch)
    else pump()
  }

  function matches(a: Vec3, b: Readonly<Vec3>) {
    return a.x === b.x && a.y === b.y && a.z === b.z
  }

  function copy(a: Vec3, b: Readonly<Vec3>) {
    a.x = b.x
    a.y = b.y
    a.z = b.z
  }

  function update(next: GroundView) {
    if (stats.disposed) throw new Error('Terrain disposed')
    const { position: p, direction: d, velocity: v, verticalFov, pixelHeight, aspect } = next
    // The pose object is borrowed and mutated in place. Only reuse a plan
    // with identical inputs after the split/merge hysteresis has settled.
    if (
      stable &&
      matches(position, p) &&
      matches(direction, d) &&
      matches(velocity, v) &&
      lastFov === verticalFov &&
      lastHeight === pixelHeight &&
      lastAspect === aspect
    ) {
      // New worker replies can only add resident tiles to an unchanged
      // plan. Keep opening complete quartets and retrying failed requests.
      if (stats.resident !== committedResident) commit()
      if (stats.pending) deliver()
      return
    }
    const distance = Math.hypot(p.x, p.y, p.z)
    if (!(
      distance > 0 &&
      Math.abs(Math.hypot(d.x, d.y, d.z) - 1) < 1e-9 &&
      verticalFov > 0 &&
      verticalFov < 180 &&
      aspect > 0 &&
      pixelHeight > 0 &&
      Number.isFinite(distance + Math.hypot(v.x, v.y, v.z) + aspect + pixelHeight)
    ))
      throw new RangeError('Invalid terrain view')
    copy(position, p)
    copy(direction, d)
    copy(velocity, v)
    lastFov = verticalFov
    lastHeight = pixelHeight
    lastAspect = aspect
    ground =
      radius +
      contactHeight(
        kind,
        floorHeight(kind, radius, seed, p.x / distance, p.y / distance, p.z / distance),
      )
    const half = Math.tan((verticalFov * Math.PI) / 360)
    focal = pixelHeight / (2 * half)
    tangent = half * Math.sqrt(1 + aspect * aspect)
    secant = Math.sqrt(1 + tangent * tangent)
    predicted.x = p.x + leadSeconds * v.x
    predicted.y = p.y + leadSeconds * v.y
    predicted.z = p.z + leadSeconds * v.z
    height = Math.abs(distance - ground)
    const futureDistance = Math.hypot(predicted.x, predicted.y, predicted.z)
    futureHeight = Math.abs(futureDistance - ground)
    // Furthest visible point connects two tangents to the inner sphere.
    horizon = Math.sqrt(Math.max(0, distance ** 2 - inner ** 2)) + limb
    futureHorizon = Math.sqrt(Math.max(0, futureDistance ** 2 - inner ** 2)) + limb
    epoch++
    const previousSplits = splits.length
    stable = true // split() clears this on any newly refined tile
    plan.length = splits.length = 0
    for (let face = 0; face < 6; face++) add(face, 0, 0, 0)
    stats.limited = false
    while (candidates.length && splits.length < maxSplits) {
      const best = candidates.pop()!
      split(best)
      if (!best.split) stats.limited = true
    }
    stats.limited ||= candidates.some((t) => !t.split)
    stable &&= previousSplits === splits.length
    candidates.length = 0
    if (active && active.tile.epoch !== epoch) cancel()
    for (const t of tiles.values()) {
      if (t.epoch === epoch) continue
      if (t.data) stats.resident--
      t.data = t.parent = t.acrossU = t.acrossV = undefined
      t.split = false
      tiles.delete(t.id)
      free.push(t)
    }
    stats.wanted = plan.length
    stats.pending = plan.length - stats.resident
    commit()
    deliver()
  }

  function dispose() {
    stats.disposed = true
    delivery?.dispose()
    cancel()
    for (const t of tiles.values()) t.data = undefined
    tiles.clear()
    free.length = plan.length = splits.length = leaves.length = 0
    stats.pending = stats.resident = stats.wanted = 0
    stats.committed = stats.fallback = stats.visible = 0
    stats.limited = false
  }

  return {
    update,
    dispose,
    stats: (): Readonly<typeof stats> => stats,
    plan: plan as readonly Readonly<Tile>[],
    leaves: leaves as readonly Readonly<Tile>[],
  }
}
