import { describe, expect, it } from 'vitest'
import { Matrix4, PerspectiveCamera, Vector4 } from 'three/webgpu'
import { reproject, temporalPlan } from './temporal'

const high = { preset: 'high', reducedMotion: false } as const
describe('physical target reservation including shadow on downgrade', () => {
  it('charges the canvas, HDR scene, log depth and both depthless histories', () => {
    expect(temporalPlan(2560, 1440, high)).toEqual({
      temporal: true,
      bytes: 120061952,
      limit: 176 * 1024 ** 2,
    })
  })
  it('removes history for accessibility or budget pressure before resizing', () => {
    expect(temporalPlan(2560, 1440, { ...high, reducedMotion: true })).toMatchObject({
      temporal: false,
      bytes: 61079552,
    })
    expect(temporalPlan(3840, 2160, high)).toMatchObject({ temporal: false, bytes: 134807552 })
    const low = { ...high, preset: 'low' } as const
    expect(temporalPlan(1920, 1080, low)).toMatchObject({ temporal: false, bytes: 35274752 })
    expect(temporalPlan(320, 180, low).temporal).toBe(false)
    expect(() => temporalPlan(2560, 1440, low)).toThrow(RangeError)
  })
  it.each([0, -1, 1.5, NaN, Infinity, 4097])('rejects unsupported extent %s', (w) => {
    expect(() => temporalPlan(w, 128, high)).toThrow(RangeError)
  })
})

it('reprojects a point on a turning hull through two noncommuting camera transforms', () => {
  const camera = new PerspectiveCamera(51, 16 / 9, 0.02, 1e14)
  const projection = camera.projectionMatrix
  const prior = new Matrix4().makeRotationY(0.22).setPosition(-1, 1, -33)
  const current = new Matrix4().makeRotationX(0.19).setPosition(2, -0.4, -25)
  const oldClip = projection.clone().multiply(prior)
  const matrix = reproject(new Matrix4(), oldClip, current)
  for (const point of [new Vector4(-5, 2, 0, 1), new Vector4(4, -2, 5, 1)]) {
    const expected = point.clone().applyMatrix4(prior).applyMatrix4(projection)
    const view = point.clone().applyMatrix4(current)
    const distance = -view.z
    const clip = view.applyMatrix4(projection)
    const rebuilt = new Vector4(
      ((clip.x / clip.w) * distance) / projection.elements[0],
      ((clip.y / clip.w) * distance) / projection.elements[5],
      -distance,
      1,
    ).applyMatrix4(matrix)
    expect(rebuilt.sub(expected).length()).toBeLessThan(1e-12)
  }
})
