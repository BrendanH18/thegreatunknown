import { expect, test } from 'vitest'
import { inspect } from '../../tools/worlds/polar/inspect'

test.each([0.6371, 1.2742])('polar detector recovers a displaced %f m arc on a ramp', (radius) => {
  const width = 209,
    height = 191,
    cx = 125.5,
    cy = 84.5,
    scale = 0.02
  const data = new Uint8ClampedArray(4 * width * height)
  const image = { data, width, height }
  const read = () => inspect(image, cx, cy, scale)
  for (let i = 0; i < data.length; i += 4) data[i + 2] = 70 + Math.floor(((i / 4) % width) / 2)
  expect(read().hits).toBe(0)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) * scale
      if (Math.abs(r - radius) < 0.012) data[4 * (y * width + x) + 2]! += x < cx ? 28 : -28
    }
  const arc = read()
  expect(arc.hits).toBeGreaterThan(100)
  expect(Math.abs(arc.meanRadius! - radius)).toBeLessThan(0.003)
  expect(arc.core).toBe(0)
  data[4 * (84 * width + 125)] = 99
  expect(read().core).toBe(99)
})
