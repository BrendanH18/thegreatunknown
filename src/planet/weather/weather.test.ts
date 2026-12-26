import { Quaternion, Texture, Vector2, Vector3 } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createRandom } from '../../core'
import { solarSystem } from '../../universe'
import { earthGround, maskBytes } from '../ground/earth'
import { surface } from '../index'
import { base, ceiling, detail, weather, wind, windSpeed } from './index'

const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
const r = earth.radius

test('positive time carries the registered field east without a date-line reset', () => {
  const offset = new Vector2()
  const day = 86400
  expect(wind(0, r, offset).x).toBe(1)
  for (const t of [-day, day, (2 * Math.PI * r) / windSpeed + day]) {
    const a = (t * windSpeed) / r
    wind(t, r, offset)
    // Rotate the starting meridian east by the travelled angle and pull back.
    const x = Math.cos(Math.PI + a),
      y = Math.sin(Math.PI + a)
    expect(x * offset.x - y * offset.y).toBeCloseTo(-1, 12)
    expect(y * offset.x + x * offset.y).toBeCloseTo(0, 12)
  }
})

test('seeded volume is independent of parent consumption and texture lifetime', () => {
  const stream = createRandom(1)
  const a = detail(stream)
  stream.next()
  const b = detail(stream),
    c = detail(createRandom(2))
  const values = (map: typeof a) => new Uint8Array(map.image.data!.buffer)
  const second = values(b),
    different = values(c)
  expect(values(a).every((byte, i) => byte === second[i])).toBe(true)
  expect(values(a).some((byte, i) => byte !== different[i])).toBe(true)
  for (const v of [a, b, c]) v.dispose()
  const again = detail(createRandom(1))
  expect(again.image.data).not.toBe(b.image.data)
  expect(values(again)).toEqual(second)
  again.dispose()
})

test('clouds clear both the flight sphere and signed coastal relief', () => {
  const dry = earthGround(new Uint8Array(maskBytes).fill(255), 1)
  expect(ceiling).toBeLessThan(earth.atmosphere!.top)
  // C905 signed relief bound at f=1. Also sample the actual height functions.
  expect(base).toBeGreaterThan(200 + 0.015 * 10625)
  for (let i = 0; i < 512; i++) {
    const p = new Vector3().setFromSphericalCoords(1, Math.acos(1 - (i + 0.5) / 256), i * 2.4)
    expect(base - Math.max(surface.height(earth, p), dry.height(p))).toBeGreaterThan(890)
  }
})

test('sub-metre crossing remains resolved, bounded and releases only owned resources', () => {
  const maps = { day: new Texture(), cloud: new Texture(), lights: new Texture() }
  const free = vi.fn(),
    borrowed = vi.fn()
  for (const map of Object.values(maps)) map.addEventListener('dispose', borrowed)
  const sky = weather(earth, maps, createRandom(1), 'low')
  for (const asset of [sky.noise, sky.direct, sky.diffuse, sky.root.geometry, sky.root.material])
    asset.addEventListener('dispose', free)
  const update = (height: number) =>
    sky.update(new Vector3(r + height, 0, 0), new Quaternion(), new Vector3(1, 0, 0), 0, 51, 1)
  expect(() => update(-0.001)).toThrow(RangeError)
  for (const h of [0.1, base - 0.05, base, base + 0.05, ceiling, 400000]) {
    update(h)
    expect(sky.stats().altitude).toBeCloseTo(h, 7)
  }
  expect(sky.stats()).toMatchObject({ maxViewSteps: 31, maxLightSteps: 34, textureBytes: 425984 })
  sky.dispose()
  sky.dispose()
  expect(free).toHaveBeenCalledTimes(5)
  expect(borrowed).not.toHaveBeenCalled()
  expect(sky.stats().textureBytes).toBe(0)
  for (const map of Object.values(maps)) map.dispose()
})
