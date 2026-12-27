import { expect, test } from 'vitest'
import { PerspectiveCamera, SphereGeometry, Vector3 } from 'three/webgpu'
import { earthVisibility } from './earthVisibility'

const shell = 1 + 120000 / 6371008.4

function sides(eye: Vector3, forward: Vector3, aspect: number) {
  const camera = new PerspectiveCamera(72, aspect, 0.000001, 100)
  camera.position.copy(eye)
  camera.lookAt(eye.clone().add(forward))
  const t = Math.tan((camera.fov * Math.PI) / 360)
  return [
    new Vector3(1, 0, -t * aspect),
    new Vector3(-1, 0, -t * aspect),
    new Vector3(0, 1, -t),
    new Vector3(0, -1, -t),
  ].map((side) => side.normalize().applyQuaternion(camera.quaternion))
}

// One exactly representable key per oriented triangle, including the poles.
function triangles(mesh: SphereGeometry) {
  const indices = mesh.index!.array
  const stride = mesh.attributes.position!.count
  const faces = new Float64Array(indices.length / 3)
  for (let i = 0; i < faces.length; i++) {
    const k = i * 3
    faces[i] = (indices[k]! * stride + indices[k + 1]!) * stride + indices[k + 2]!
  }
  return faces.sort()
}

test.each([256, 512])('keeps the %i-segment mesh intact and the index immutable in flight', (w) => {
  const mesh = new SphereGeometry(1, w, w / 2)
  const original = triangles(mesh)
  const clip = earthVisibility(mesh, shell)
  const arranged = triangles(mesh)
  expect(original.every((key, i) => key === arranged[i])).toBe(true)
  const buffer = mesh.index!
  const snapshot = buffer.array.slice()
  const eye = new Vector3(1.063, 0, 0)
  expect(clip(eye, sides(eye, new Vector3(-1, 0, 0), 1.6))).toBe(true)
  const kept = mesh.groups.reduce((total, run) => total + run.count, 0)
  expect(kept).toBeGreaterThan(0)
  expect(kept).toBeLessThan(buffer.count / 10)
  const groups = mesh.groups
  const runs = groups.slice()
  const ranges = groups.map((run) => ({ ...run }))
  eye.setLength(1.4)
  expect(clip(eye, sides(eye, eye, 1.6))).toBe(true)
  expect(mesh.groups).toHaveLength(0)
  eye.setLength(1.063)
  expect(clip(eye, sides(eye, new Vector3(-1, 0, 0), 1.6))).toBe(true)
  expect(mesh.groups).toBe(groups)
  expect(groups).toEqual(ranges)
  expect(groups.every((run, i) => run === runs[i])).toBe(true)
  eye.setLength(3)
  expect(clip(eye, sides(eye, eye, 1.6))).toBe(false)
  expect(buffer.version).toBe(0)
  expect(snapshot.every((v, i) => v === buffer.array[i])).toBe(true)
})

test('preserves both shells across the seam, poles, limb and inside the atmosphere', () => {
  const mesh = new SphereGeometry(1, 256, 128)
  const clip = earthVisibility(mesh, shell)
  const index = mesh.index!.array
  const positions = mesh.attributes.position!
  const delta = new Vector3()
  const point = new Vector3()
  const closest = new Vector3()
  for (const [eye, forward, aspect] of [
    [new Vector3(-1.063, 0, 0), new Vector3(0.35, 0.2, 1), 16 / 9],
    [new Vector3(0, 1.02, 0), new Vector3(0.1, -0.35, -1), 9 / 20],
    [new Vector3(0.01, -1.001, -0.01), new Vector3(0.1, 0.2, -1), 2.2],
    [new Vector3(0, 0, -1.01), new Vector3(0, 0, -1), 1],
    [new Vector3(-1.12, 1.11, -0.33), new Vector3(1, -1, 0.1), 0.8],
  ] as const) {
    const planes = sides(eye, forward, aspect)
    expect(clip(eye, planes)).toBe(true)
    const included = new Uint8Array(index.length)
    let last = -1
    for (const { start, count, materialIndex } of mesh.groups) {
      expect(start).toBeGreaterThan(last)
      expect(start % 3).toBe(0)
      expect(count % 3).toBe(0)
      expect(materialIndex).toBe(0)
      last = start + count
      included.fill(1, start, last)
    }
    // Test actual sight lines against a unit sphere, independently of
    // the angular bound. Keep all faces touching each visible vertex.
    let visible = 0
    for (const radius of [1, shell]) {
      const seen = new Uint8Array(positions.count)
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).setLength(radius)
        delta.subVectors(point, eye)
        if (planes.some((p) => delta.dot(p) < 0)) continue
        const t = Math.max(0, Math.min(1, -eye.dot(delta) / delta.lengthSq()))
        if (closest.copy(eye).addScaledVector(delta, t).lengthSq() < 1 - 1e-10) continue
        seen[i] = 1
        visible++
      }
      expect(index.every((v, i) => !seen[v] || included[i])).toBe(true)
    }
    expect(visible).toBeGreaterThan(0)
  }
})
