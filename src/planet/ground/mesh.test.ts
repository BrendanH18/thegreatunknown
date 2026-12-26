import { Matrix3, type Mesh, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { createLod } from './lod'
import { createMeshes, reservation, slotBytes, type TerrainFrame } from './mesh'
import { floorHeight } from './relief'
import { patterns } from './stitch'
import { cells, maxLevel, tileLength, writeTile } from './tile'

test('each border combination triangulates the square without folds or zero area', () => {
  for (const [mask, index] of patterns.entries()) {
    let area = 0
    const n = cells + 1
    const edges = new Set<number>()
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i]!,
        b = index[i + 1]!,
        c = index[i + 2]!
      const twice =
        ((b % n) - (a % n)) * (Math.floor(c / n) - Math.floor(a / n)) -
        ((c % n) - (a % n)) * (Math.floor(b / n) - Math.floor(a / n))
      if (twice <= 0) throw Error('Winding')
      area += twice
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const length2 = ((u % n) - (v % n)) ** 2 + (Math.floor(u / n) - Math.floor(v / n)) ** 2
        if (length2 > 4) throw Error('Edge exceeds the terrain horizon bound')
        if (!edges.delete(v * n * n + u)) edges.add(u * n * n + v)
      }
    }
    expect(area).toBe(2 * cells * cells)
    const skips = mask.toString(2).split('1').length - 1
    expect(edges.size).toBe(4 * cells - (skips * cells) / 2)
  }
})

const radius = 6371008.4
const sun = new Vector3(1, 1, 0)
type Pool = ReturnType<typeof createMeshes>
function draw(pool: Pool) {
  for (const mesh of pool.root.children)
    if (mesh.visible) Reflect.apply(mesh.onAfterRender, mesh, [])
  pool.submitted()
}

// Enough turns for the largest cover. A lost tile fails instead of hanging.
const drain = 10_000

function fixture(frame?: TerrainFrame) {
  const lod = createLod(
    {
      submit: async ({ key, seed, params }) => {
        const out = new Float64Array(tileLength)
        writeTile(key, seed, params, out)
        return out
      },
      stats: () => ({}),
      dispose: () => {},
    },
    'rocky',
    radius,
    341,
  )
  const pool = createMeshes(radius, frame)
  async function select(
    distance: number,
    axis = new Vector3(1, 0, 0),
    count = drain,
    pixelHeight = 720,
  ) {
    const position = axis.clone().multiplyScalar(distance)
    const view = {
      position,
      direction: axis.clone().negate(),
      velocity: new Vector3(),
      verticalFov: 60,
      pixelHeight,
      aspect: 16 / 9,
    }
    lod.update(view)
    for (let i = 0; i < count && lod.stats().pending; i++) await Promise.resolve()
    if (count === drain) expect(lod.stats()).toMatchObject({ pending: 0, failed: 0 })
    lod.update(view)
    return position
  }
  function stage(eye: Vector3, limit = 1048576) {
    pool.update(lod.leaves, eye, sun, limit)
    expect(pool.stats().upload).toBeLessThanOrEqual(limit)
    expect(pool.stats().peakBytes).toBeLessThanOrEqual(reservation)
  }
  return { pool, lod, select, stage }
}

// Pair directed edges by the actual split GPU coordinates and normals.
// No face-coordinate assumptions, tolerance buckets or tile IDs.
function closed(pool: Pool) {
  // Intern the full nine-component vertex only for this cut. Encode the
  // ordered pair exactly instead of concatenating two long keys per lookup.
  const vertices = new Map<string, number>()
  const stride = pool.root.children.length * (cells + 1) ** 2 + 1
  if (!Number.isSafeInteger(stride * stride)) throw Error('Edge index overflow')
  const edges = new Set<number>()
  const high = new Vector3(),
    low = new Vector3(),
    normal = new Vector3()
  const points = Array.from({ length: (cells + 1) ** 2 }, () => new Vector3())
  const ab = new Vector3(),
    ac = new Vector3()
  let faces = 0
  for (const mesh of pool.root.children as Mesh[]) {
    if (!mesh.visible || mesh.material !== pool.material) continue
    faces++
    const g = mesh.geometry
    const keys: number[] = []
    const index = g.index!.array
    const grid = g.getAttribute('grid')
    const position = g.getAttribute('position')
    const normals = g.getAttribute('normal')
    for (let j = 0; j < points.length; j++)
      points[j]!.fromBufferAttribute(grid, j).add(low.fromBufferAttribute(position, j))
    for (let i = 0; i < g.drawRange.count; i += 3) {
      const a = points[index[i]!]!
      ab.subVectors(points[index[i + 1]!]!, a)
      ac.subVectors(points[index[i + 2]!]!, a)
      normal.fromBufferAttribute(normals, index[i]!)
      if (!(ab.cross(ac).dot(normal) > 0)) throw Error('Folded surface')
      for (let j = 0; j < 3; j++) {
        const a = index[i + j]!,
          b = index[i + ((j + 1) % 3)]!
        if (!border(a) || !border(b)) continue
        const left = (keys[a] ??= vertex(a))
        const right = (keys[b] ??= vertex(b))
        if (!edges.delete(right * stride + left)) {
          const edge = left * stride + right
          if (edges.has(edge) || left === right) throw Error('Nonmanifold edge')
          edges.add(edge)
        }
      }
    }
    function border(i: number) {
      return i % 17 === 0 || i % 17 === 16 || i < 17 || i >= 272
    }
    function vertex(i: number) {
      high.fromBufferAttribute(grid, i).add(mesh.position)
      low.fromBufferAttribute(position, i)
      normal.fromBufferAttribute(normals, i)
      if (Math.abs(normal.length() - 1) > 1e-6) throw Error('Normal')
      const key = [high.x, high.y, high.z, low.x, low.y, low.z, normal.x, normal.y, normal.z].join()
      const found = vertices.get(key)
      if (found !== undefined) return found
      const id = vertices.size
      vertices.set(key, id)
      return id
    }
  }
  expect(faces).toBe(pool.stats().active)
  expect(edges.size, 'Unpaired directed border edges').toBe(0)
}

test('a one-ULP split coordinate or unit-normal seam cannot close', async () => {
  const { pool, lod, select, stage } = fixture()
  try {
    stage(await select(1e11))
    draw(pool)
    closed(pool)
    const g = (pool.root.children[0] as Mesh).geometry
    // Vertex zero is a shared cube corner. Keep normal length within
    // tolerance so only exact equality across the join can catch the edit.
    for (const name of ['grid', 'position', 'normal']) {
      const data = g.getAttribute(name).array
      expect(data).toBeInstanceOf(Float32Array)
      const word = new Uint32Array(data.buffer, data.byteOffset, 1)
      const saved = word[0]!
      try {
        word[0] = saved ^ 1
        expect(() => closed(pool)).toThrow('Unpaired directed border edges')
      } finally {
        word[0] = saved
      }
      closed(pool)
    }
  } finally {
    pool.dispose()
    lod.dispose()
  }
})

test('a different priority order keeps the same live cover without another dissolve', async () => {
  const { pool, lod, select, stage } = fixture({ rotation: new Matrix3(), show: true })
  const eye = await select(1e11)
  stage(eye)
  draw(pool)
  const reordered = [...lod.leaves].reverse()
  pool.update(reordered, eye, sun, 0)
  draw(pool)
  expect(pool.stats()).toMatchObject({ current: true, swaps: 1, transition: 0, upload: 0 })
  closed(pool)
  stage(await select(radius * 1.5, new Vector3(1, 0, 0), 4))
  draw(pool)
  expect(pool.stats()).toMatchObject({ current: false, transition: 1 })
  pool.dispose()
  lod.dispose()
})

test('all cube joins, reversed polar edges, mixed corners, cancellation and release', async () => {
  const { pool, lod, select, stage } = fixture()
  expect(reservation).toBeLessThan(32 * 1048576)
  const far = await select(1e11)
  stage(far)
  const roots = pool.root.children as Mesh[]
  expect(roots).toHaveLength(6)
  expect(roots.every((m) => m.geometry.drawRange.count === 3)).toBe(true)
  expect(roots.every((m) => m.geometry.index!.count === 6 * cells ** 2)).toBe(true)
  pool.submitted() // no draw acknowledgement
  expect(pool.stats().active).toBe(0)
  expect(roots.every((m) => m.geometry.drawRange.count === 3)).toBe(true)
  stage(far)
  draw(pool)
  expect(roots.every((m) => m.geometry.drawRange.count === patterns[0]!.length)).toBe(true)
  closed(pool)
  for (const sign of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const near = await select(radius * 1.5, new Vector3().setComponent(i, sign), 4)
      expect(lod.leaves).toHaveLength(9)
      const copy = lod.leaves[0]!.data!.slice()
      stage(near, slotBytes - 1)
      draw(pool)
      expect(pool.stats().active).toBe(6)
      stage(near, slotBytes * 3)
      draw(pool)
      expect(pool.stats().pending).toBe(1)
      closed(pool)
      stage(near, slotBytes)
      draw(pool)
      closed(pool)
      expect(pool.stats().active).toBe(9)
      expect(lod.leaves[0]!.data).toEqual(copy)
      stage(await select(1e11), 0)
      draw(pool)
      expect(pool.stats().active).toBe(9)
      stage(far)
      draw(pool)
      expect(pool.stats().bytes).toBe(6 * slotBytes)
    }
  const corner = new Vector3(1, -1, 1).normalize()
  const eye = await select(radius + 10, corner, 84)
  stage(eye, slotBytes * 7)
  draw(pool)
  expect(pool.stats().pending).toBeGreaterThan(0)
  stage(await select(1e11), 0)
  draw(pool)
  expect(pool.stats().bytes).toBe(6 * slotBytes)
  closed(pool)
  const close = await select(radius + 10, corner, 180)
  let passes = Math.ceil(lod.leaves.length / 16) + 1
  do {
    stage(close, 16 * slotBytes)
    draw(pool)
    closed(pool)
  } while (pool.stats().pending && --passes)
  expect(pool.stats().active).toBe(lod.leaves.length)
  stage(close)
  expect(pool.stats().upload).toBe(0)
  let releases = 0
  for (const child of pool.root.children as Mesh[])
    child.geometry.addEventListener('dispose', () => releases++)
  pool.dispose()
  pool.dispose()
  expect(releases).toBe(lod.leaves.length)
  expect(pool.stats().bytes).toBe(0)
  expect(pool.root.children.length).toBe(0)
  expect(() => stage(close)).toThrow()
  lod.dispose()
})

// This case took 6.51 s under contention. Round 1.5 times that observation
// up to a whole second. Only this enumeration has the longer deadline.
test('actual displaced polar corner to L22, including both old and incoming geometry', async () => {
  const { pool, lod, select, stage } = fixture()
  const d = new Vector3(1, 1, -1).normalize()
  const r = radius + floorHeight('rocky', radius, 341, d.x, d.y, d.z)
  const eye = await select(r + 0.1, d, drain, 1440)
  expect(maxLevel).toBe(22)
  expect(lod.leaves).toHaveLength(582)
  expect(Math.max(...lod.leaves.map((t) => t.level))).toBe(maxLevel)
  for (let i = 0; i < 10; i++) {
    stage(eye)
    draw(pool)
    if (!pool.stats().pending) break
  }
  expect(pool.stats().active).toBe(lod.leaves.length)
  closed(pool)
  stage(await select(1e11), slotBytes)
  draw(pool)
  closed(pool)
  expect(pool.stats().pending).toBeGreaterThan(0)
  stage(eye)
  draw(pool)
  expect(pool.stats().bytes).toBe(6 * slotBytes)
  expect(pool.stats().active).toBe(6)
  closed(pool)
  pool.dispose()
  lod.dispose()
  expect(pool.stats().bytes).toBe(0)
  expect(pool.root.children).toHaveLength(0)
  expect(lod.stats().resident).toBe(0)
}, 10_000)
