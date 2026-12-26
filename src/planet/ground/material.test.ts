import { type Mesh, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { createRandom } from '../../core/index'
import { createLod } from './lod'
import { createGroundMaterial, detailBytes, litReservation, litSlotBytes } from './material'
import { cells, header, stride, tileLength, writeTile } from './tile'

const radius = 6371008.4
const seed = 596
const light = new Vector3(1, 0, 0)

test('row interpolation preserves the seeded detail texture byte for byte', async () => {
  const ground = createGroundMaterial('rocky', radius, createRandom(1))
  try {
    const { data } = ground.detail.image
    if (!(data instanceof Uint8Array)) throw Error('Expected RGBA8 detail')
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data.slice()))
    // Original per-texel interpolation, including wrapped edges and Float32 octave rounding.
    expect(Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('')).toBe(
      '130fb51592a5b2d6eadf17bd21ba4aff3a79a6b532613bf61d48dd3514de77b5',
    )
  } finally {
    ground.dispose()
  }
})

test('signed bed survives staging retries, camera rebases and slot reuse at a wet cube join', async () => {
  const lod = createLod(
    {
      submit: async ({ key, seed, params }) => {
        const data = new Float64Array(tileLength)
        writeTile(key, seed, params, data)
        return data
      },
      stats: () => ({}),
      dispose: () => {},
    },
    'ocean',
    radius,
    seed,
  )
  const ground = createGroundMaterial('ocean', radius, createRandom(seed))
  const direction = new Vector3(-1, 0, -1).normalize()
  const origin = new Vector3()
  const view = {
    position: direction.clone().multiplyScalar(-1e11),
    direction,
    velocity: origin,
    verticalFov: 48,
    pixelHeight: 540,
    aspect: 16 / 9,
  }
  lod.update(view)
  for (let i = 0; i < 100 && lod.stats().pending; i++) await Promise.resolve()
  expect(lod.stats()).toMatchObject({ pending: 0, failed: 0 })
  lod.update(view)
  const roots = lod.leaves.map((t) => t.data!.slice())
  const eye = direction.clone().multiplyScalar(-radius - 10)
  ground.update(lod.leaves, eye, light, litSlotBytes - 1)
  expect(ground.stats().upload).toBe(0)
  const allowance = 6 * litSlotBytes
  function draw() {
    for (const m of ground.root.children) if (m.visible) Reflect.apply(m.onAfterRender, m, [])
    ground.submitted()
  }
  ground.update(lod.leaves, eye, light, allowance)
  ground.submitted()
  expect(ground.stats().active).toBe(0)
  eye.y = 65
  ground.update(lod.leaves, eye, light, allowance)
  draw()
  expect(ground.stats().bytes).toBe(detailBytes + allowance)
  const quantum = 32
  const offset = eye.clone().divideScalar(quantum).round().multiplyScalar(quantum)
  let wet = 0,
    dry = 0
  const edges = new Map<string, string>()
  for (const [face, mesh] of (ground.root.children as Mesh[]).entries()) {
    const data = roots[face]!
    expect(lod.leaves[face]!.data).toEqual(data)
    const attr = (name: string) => mesh.geometry.getAttribute(name)
    for (let j = 0; j < (cells + 1) ** 2; j++) {
      const i = header + j * stride
      const high = new Vector3().fromBufferAttribute(attr('grid'), j).add(mesh.position).add(offset)
      const low = new Vector3().fromBufferAttribute(attr('position'), j)
      const bed = attr('bed').getX(j)
      const radial = new Vector3().fromArray(data, i + 3)
      const key = radial.toArray().join()
      const value = [...high, ...low, bed].join()
      if (edges.has(key)) expect(value).toBe(edges.get(key))
      edges.set(key, value)
      expect(Math.abs(bed - data[i + 6]!)).toBeLessThan(0.001)
      expect(high.add(low).distanceTo(radial.multiplyScalar(radius + data[i + 7]!))).toBeLessThan(
        0.000003,
      )
      if (bed < 0) wet++
      else dry++
    }
  }
  expect(wet * dry).toBeGreaterThan(0)
  expect(edges.size).toBe(6 * cells ** 2 + 2)
  // Split a root and reverse. C505 recycles the retired root for the
  // replacement. A stale version check would preserve the wrong signed bed.
  const originals = ground.root.children.slice() as Mesh[]
  view.position.set(radius * 1.5, 0, 0)
  direction.set(-1, 0, 0)
  lod.update(view)
  for (let i = 0; i < 4; i++) await Promise.resolve()
  lod.update(view)
  ground.update(lod.leaves, eye, light, allowance)
  draw()
  expect(ground.stats().active).toBe(9)
  const retired = originals.find((m) => !m.parent)!
  const bed = retired.geometry.getAttribute('bed')
  bed.setX(0, NaN)
  view.position.set(1e11, 0, 0)
  lod.update(view)
  ground.update(lod.leaves, eye, light, allowance)
  draw()
  expect(retired.parent === ground.root).toBe(true)
  expect(bed.getX(0)).toBeCloseTo(roots[originals.indexOf(retired)]![header + 6]!, 3)
  let releases = 0
  ground.detail.addEventListener('dispose', () => releases++)
  ground.dispose()
  ground.dispose()
  lod.dispose()
  expect(releases).toBe(1)
  expect(ground.stats().bytes).toBe(0)
  expect(litReservation).toBeLessThan(32 * 1048576)
})
