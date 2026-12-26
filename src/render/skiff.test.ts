import { Mesh, MeshBasicMaterial, Raycaster, Scene, Triangle, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { arrayLayout } from './skiff'
import { createVehicle } from './vehicle'

test('the live panel packing preserves normals, emission range and both optical circuits', () => {
  const scene = new Scene()
  const ship = createVehicle(scene, undefined, true)
  const root = scene.getObjectByName('survey craft')!
  const circuits = new Set<number>()
  let bytes = 0,
    min = 0,
    max = 0,
    error = 0
  for (const batch of root.children.slice(0, 2) as Mesh[]) {
    const { geometry } = batch
    const normal = geometry.getAttribute('normal')
    const paint = geometry.getAttribute('finish')
    const dye = geometry.getAttribute('color')
    expect(normal.normalized && paint.normalized && dye.normalized).toBe(true)
    for (const attr of Object.values(geometry.attributes)) bytes += attr.array.byteLength
    bytes += geometry.getIndex()!.array.byteLength
    for (let i = 0; i < normal.count; i++) {
      const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))
      error = Math.max(error, Math.abs(length - 1))
      circuits.add(paint.getW(i))
      min = Math.min(min, paint.getZ(i) * 4)
      max = Math.max(max, paint.getZ(i) * 4)
    }
  }
  expect(circuits).toEqual(new Set([-1, 0, 1]))
  expect(min).toBeCloseTo(-1.4, 3)
  expect(max).toBe(4)
  expect(error).toBeLessThan(0.0001)
  // The original indexed hull and trim alone occupied 1,707,040 bytes.
  expect(bytes).toBeLessThan(1_707_040)
  ship.dispose()
})

test('the mirrored solar banks keep their conductors planar and above the spar', () => {
  const scene = new Scene()
  const ship = createVehicle(scene, undefined, true)
  const { geometry } = scene.getObjectByName('survey craft')!.children[0] as Mesh
  const p = geometry.getAttribute('position')
  const n = geometry.getAttribute('normal')
  const paint = geometry.getAttribute('finish')
  const uv = geometry.getAttribute('uv')
  const { root, start, pitch, inset, chord, sweep, taper } = arrayLayout
  const banks = new Set<number>()
  let error = 0
  for (let i = 0; i < p.count; i++) {
    if (paint.getW(i) !== 1 || Math.abs(n.getY(i)) < 0.7) continue
    const u = uv.getX(i) * pitch + inset
    const v = uv.getY(i)
    const along = v / (chord - taper * u)
    const face = Math.sign(n.getY(i))
    banks.add(Math.sign(p.getX(i)) * (face > 0 ? 1 : 2))
    error = Math.max(
      error,
      Math.abs(root + u - Math.abs(p.getX(i))),
      Math.abs(start + sweep * u + v - p.getZ(i)),
      Math.abs(p.getY(i) + 0.09 - 0.46 * u + 0.32 * v - face * 0.086),
      Math.min(Math.abs(along - 0.055), Math.abs(along - 0.938)),
    )
  }
  expect(banks).toEqual(new Set([-2, -1, 1, 2]))
  // No spar may cover a cell, right out to its corners. Start just above
  // the tallest spar, inside the struts that pass farther below the root.
  const hull = new Mesh(geometry, new MeshBasicMaterial())
  const index = geometry.getIndex()!
  const face = new Triangle()
  const centre = new Vector3()
  const ray = new Raycaster()
  let cells = 0
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((j) => index.getX(i + j))
    if (corners.some((j) => paint.getW(j) !== 1 || Math.abs(n.getY(j)) < 0.7)) continue
    cells++
    face.setFromAttributeAndIndices(p, corners[0]!, corners[1]!, corners[2]!)
    face.getMidpoint(centre)
    const side = Math.sign(n.getY(corners[0]!))
    for (const corner of [face.a, face.b, face.c]) {
      ray.ray.origin.lerpVectors(corner, centre, 0.02)
      ray.ray.origin.y += 0.15 * side
      ray.ray.direction.set(0, -side, 0)
      expect(ray.intersectObject(hull)[0]?.distance).toBeCloseTo(0.15, 4)
    }
  }
  expect(cells).toBe(32)
  expect(error).toBeLessThan(0.00001)
  ship.dispose()
})
