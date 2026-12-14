import { expect, it } from 'vitest'
import { ground } from './ground'
import { excursion, inspect } from './oracle'

it.each([432, 640])(
  'brackets the full fade and both parent changes each way at %i px',
  (height) => {
    const f = (height * Math.sqrt(3)) / 2
    const path = excursion(f)
    expect(path).toHaveLength(679)
    expect(path).toEqual([...path].reverse())
    const leg = path.slice(0, (path.length + 1) / 2)
    expect(leg[0]).toBe(10)
    expect(leg.at(-1)).toBe(149597870700)
    expect(leg.every((h, i) => !i || (h > leg[i - 1]! && h / leg[i - 1]! < 1.12))).toBe(true)
    for (const h of [1005, 5000, 3e8])
      expect(leg).toEqual(expect.arrayContaining([h - 0.01, h, h + 0.01]))
    const r = 6371000
    const sizes = leg
      .map((h) => (f * r) / Math.sqrt(h * (2 * r + h)))
      .filter((px) => px >= 1.99 && px <= 10.51)
    expect(sizes[0]).toBeCloseTo(10.5)
    expect(sizes.at(-1)).toBeCloseTo(2)
    expect(sizes.every((v, i) => !i || sizes[i - 1]! - v < 0.126)).toBe(true)
  },
)

it('distinguishes a hole, exposed backing and an intact seam at known pixel centres', () => {
  const image = { width: 400, height: 320, data: new Uint8ClampedArray(400 * 320 * 4) } as ImageData
  for (let y = 110; y < 130; y++)
    for (let x = 210; x < 230; x++) image.data.set([242, 131, 0], 4 * (400 * y + x))
  const scan = () => inspect(image, 90, 0.5, 1).plate
  expect(scan()).toMatchObject({ error: 0, holes: 0, blue: 0 })
  image.data.set([0, 0, 0], 4 * (400 * 120 + 220))
  image.data.set([0, 0, 220], 4 * (400 * 120 + 221))
  expect(scan()).toMatchObject({ holes: 2, blue: 1 })
})

it('distinguishes a narrow 8-level ground excursion from a slope or 7-level noise', () => {
  const width = 390,
    height = 640
  const data = new Uint8ClampedArray(width * height * 4)
  const image = { width, height, data } as ImageData
  const sample = () => ground(image, 10, (height * Math.sqrt(3)) / 2)
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++) {
      const level = 100 + Math.floor(x / 4)
      data.set([level, level, level], 4 * (width * y + x))
    }
  expect(sample()).toMatchObject({ arc: 0, unexpected: 0 })
  data.fill(173)
  const pixel = 4 * ((height / 2) * width + width / 2)
  for (const delta of [-8, -7, 7, 8]) {
    data[pixel + 1] = 173 + delta
    expect(sample()).toMatchObject({
      peak: Math.abs(delta),
      arc: 0,
      unexpected: Math.abs(delta) === 8 ? 1 : 0,
    })
  }
  // A chromatic gap at the known radius must not be excused as the pale arc.
  data[pixel + 1] = 173
  data.set([135, 206, 235], pixel - 4 * 89)
  expect(sample()).toMatchObject({ arc: 0, unexpected: 1 })
})
