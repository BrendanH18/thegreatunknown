import { DataUtils, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { lensSky, zeroFlux } from './lensSky'
import { slewLimits } from '../render/telescope'

const pc = 3.085677581491367e16
const eye = new Vector3(105 * pc, -130 * pc, 18 * pc)
const star = (offset: Vector3) => ({
  id: 'hyg/1234',
  name: 'Test',
  spectralClass: 'G V',
  mass: 2e30,
  temperature: 5100,
  absoluteMagnitude: 2,
  position: eye.clone().addScaledVector(offset, pc),
})

test('recover apparent V and direction from integrated HDR including poles, seam and parallax', async () => {
  for (const offset of [
    new Vector3(-10, 0, 0),
    new Vector3(0, 0, 9),
    new Vector3(2, 4, -30),
    new Vector3(0, -8, 0),
  ]) {
    const {
      texture,
      proof: { width: w, height: h, bytes },
    } = await lensSky([star(offset)], eye, 'primary', 'compact', new AbortController().signal)
    expect(bytes).toBe(8 * ((2 * (4 ** 10 - 1)) / 3 + 1))
    const data = texture.image.data as Uint16Array
    let power = 0
    const axis = new Vector3()
    for (let i = 0; i < w * h; i++) {
      if (!data[i * 4]) continue
      const [r, g, b] = [0, 1, 2].map((c) => DataUtils.fromHalfFloat(data[4 * i + c]!))
      const lon = ((((i % w) + 0.5) * 2) / w - 1) * Math.PI,
        lat = ((Math.floor(i / w) + 0.5) / h - 0.5) * Math.PI
      const weight = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) * Math.cos(lat) * (Math.PI / h) ** 2
      axis.addScaledVector(
        new Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)),
        weight,
      )
      power += weight
    }
    expect(axis.angleTo(offset)).toBeLessThan(0.0001)
    const V = 2 + 5 * Math.log10(offset.length() / 10)
    expect(Math.abs(-2.5 * Math.log10(power / zeroFlux) - V)).toBeLessThan(0.002)
    texture.dispose()
  }
})
test('empty, coincident, dark and primary samples contribute no photons', async () => {
  const row = star(new Vector3(10, 0, 0))
  const { texture, proof } = await lensSky(
    [row, { ...row, id: 'dark', temperature: 0 }, { ...row, id: 'eye', position: eye }],
    eye,
    row.id,
    'compact',
    new AbortController().signal,
  )
  expect(proof.skipped).toBe(3)
  expect(texture.image.data!.some(Boolean)).toBe(false)
  texture.dispose()
  const empty = await lensSky([], eye, '', 'compact', new AbortController().signal)
  expect(empty.proof.skipped).toBe(0)
  expect(empty.texture.image.data!.some(Boolean)).toBe(false)
  empty.texture.dispose()
  await expect(lensSky([], eye, '', 'detail', AbortSignal.abort())).rejects.toMatchObject({
    name: 'AbortError',
  })
})
test('slew and zoom bounds retain every corner within the transfer', () => {
  for (const aspect of [0.5, 1, 16 / 9, 3]) {
    const { maxSpan } = slewLimits(aspect, 1)
    const { aimRadius } = slewLimits(aspect, maxSpan)
    expect(aimRadius + Math.hypot(maxSpan, maxSpan * aspect) / 2).toBeLessThan(32)
    expect(() => slewLimits(aspect, maxSpan + 1)).toThrow()
  }
})
