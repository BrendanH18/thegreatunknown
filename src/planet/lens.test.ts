import { Texture, Vector3, type WebGPURenderer } from 'three/webgpu'
import { expect, test } from 'vitest'
import { createRandom } from '../core'
import { transfer, width, height, critical } from '../universe/deflection'
import { createLens, lensBytes, lensPose, lensTable, type Telescope } from './lens'

const rs = 52111.2
const z = new Vector3(0, 0, 1)
function camera(): Telescope {
  return {
    observer: z.clone().multiplyScalar(200000 * rs),
    up: new Vector3(0, 1, 0),
    pole: z,
    verticalFov: (2 * Math.atan(5 / 200000) * 180) / Math.PI,
    aimX: 0,
    aimY: 0,
    time: 0,
    mode: 'disc',
    exposure: 6,
  }
}
test('static SI telescope, finite eye angle, optical zoom and small off-axis aim', () => {
  const p = lensPose(rs),
    f = camera()
  f.aimX = 2e-9
  f.aimY = -1e-8
  p.update(f, 1600, 1000)
  expect(p.R.value).toBe(200000)
  expect(p.scale.value.x).toBeCloseTo(16, 11)
  expect(p.scale.value.y).toBeCloseTo(-10, 11)
  expect(p.aim.value.x).toBeCloseTo(0.0004, 13)
  expect(p.aim.value.y).toBeCloseTo(-0.002, 13)
  expect(Math.asin((critical * Math.sqrt(1 - 1 / p.R.value)) / p.R.value) * 1e6).toBeCloseTo(
    12.99035,
    5,
  )
  f.verticalFov /= 2
  p.update(f, 1000, 1000)
  expect(p.scale.value.x).toBeCloseTo(5, 8)
  expect(p.R.value).toBe(200000)
  f.observer = new Vector3(0, 0, 400000 * rs)
  f.time = -rs / 299792458
  p.update(f, 1000, 1000)
  expect(p.scale.value.x).toBeCloseTo(10, 8)
  expect(p.clock.value).toBeCloseTo(63, 10)
})
test('basis is right-handed at the pole and preserves inertial sky and disc meridian on roll', () => {
  const p = lensPose(rs),
    f = camera()
  f.pole = new Vector3(0.3, 0.2, 0.93).normalize()
  f.observer = new Vector3(1, 2, 3).normalize().multiplyScalar(400000 * rs)
  for (const up of [z, new Vector3(1, 0, 0), new Vector3(0, -1, 0)]) {
    p.update({ ...f, up }, 800, 600)
    expect(p.basis.value.determinant()).toBeCloseTo(1, 12)
    expect(p.pole.value.clone().applyMatrix3(p.basis.value).distanceTo(f.pole)).toBeLessThan(1e-12)
    expect(
      new Vector3().crossVectors(p.discX.value, p.discY.value).distanceTo(p.pole.value),
    ).toBeLessThan(1e-12)
    const meridian = new Vector3(1, 0, 0).addScaledVector(f.pole, -f.pole.x).normalize()
    expect(p.discX.value.clone().applyMatrix3(p.basis.value).distanceTo(meridian)).toBeLessThan(
      1e-12,
    )
  }
})
test('a disc pole along the inertial meridian falls back to the next axis', () => {
  const p = lensPose(rs),
    f = camera()
  for (const sign of [1, -1]) {
    f.pole = new Vector3(sign, 0, 0)
    f.observer = new Vector3(400000 * rs, 0, 0)
    for (const up of [z, new Vector3(0, 1, 0)]) {
      p.update({ ...f, up }, 800, 600)
      const inertial = ({ value }: { value: Vector3 }) =>
        value.clone().applyMatrix3(p.basis.value).toArray()
      expect(p.basis.value.determinant()).toBeCloseTo(1, 12)
      expect(inertial(p.pole)).toEqual([sign, 0, 0])
      expect(inertial(p.discX)).toEqual([0, 1, 0])
      expect(inertial(p.discY)).toEqual([0, 0, sign])
    }
  }
})
test('bad poses, invalid tables and unsupported fallback are rejected', () => {
  const p = lensPose(rs)
  for (const invalid of [
    { up: z },
    { observer: z },
    { pole: new Vector3(1, 0, 1) },
    { aimY: 0.01 },
    { verticalFov: 1 },
    { time: NaN },
    { exposure: 0 },
  ]) {
    expect(() => p.update({ ...camera(), ...invalid }, 800, 600)).toThrow()
  }
  const bytes = transfer()
  const copy = lensTable(bytes)
  expect(copy.image.data).not.toBe(bytes)
  expect(copy.image.data?.length).toBe(width * height)
  expect(copy.generateMipmaps || copy.flipY).toBe(false)
  copy.dispose()
  bytes[1000] = NaN
  for (const t of [bytes, bytes.subarray(1), new Float32Array(width * height)])
    expect(() => lensTable(t)).toThrow()
  const gpu = {
    backend: { isWebGLBackend: true },
    getContext: () => ({ getExtension: () => null }),
  } as unknown as WebGPURenderer
  expect(() => createLens(gpu, rs, bytes, createRandom(1), 'compact', new Texture())).toThrow(
    /floating-point/,
  )
})
test('account every texel, including odd mip chains, and refuse overcommit', () => {
  expect(lensBytes(64, 64)).toBe(2113536 + 1398100 + 60 + 8 * 5461)
  expect(lensBytes(65, 65) - lensBytes(64, 64)).toBe(8 * 129)
  expect(() => lensBytes(4000, 4000)).toThrow()
  expect(() => lensBytes(0, 1)).toThrow()
})
