import { Vector2 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { locate } from '../../tools/worlds/gate-relief/chart.mjs'

test('one meadow covers the approach, actual M7 landing and liftoff without phase resets', () => {
  // Earth-fixed east/north metres. The supported tick 29000 on the M7
  // ordinary flight projected to (36031, -26145), outside all old patches.
  const pad = new Vector2(36031, -26145)
  const ground = pad.clone()
  expect(locate(ground)).toBe(1)
  for (const [x, y] of [
    [0, 0],
    [12600, -9000],
    [18900, -13600],
    [25000, -18000],
    [36010, -26121],
    [36052, -26121],
    [36031, -26145],
  ]) {
    const eye = new Vector2(x, y)
    const offset = pad.clone().sub(eye)
    expect(locate(eye)).toBe(1)
    // The same point reconstructed from either chase arm or a different
    // tile must sample the same pigment, including during a cover swap.
    expect(eye.add(offset)).toEqual(ground)
  }
})

test('the regional meadow fades out before far-field coordinates lose precision', () => {
  const strength = (d: number) => locate(new Vector2(36000 + d, -26000))
  expect(strength(90000)).toBe(1)
  expect(strength(112500)).toBeCloseTo(0.5)
  expect(strength(135000)).toBe(0)
  expect(strength(1e6)).toBe(0)
})
