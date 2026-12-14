import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test } from 'vitest'

const base = 'public/worlds/earth/'

test('shipped atlases match the pinned recipe and fit the initial wire budget', () => {
  const recipe = readFileSync('tools/worlds/earth.sh', 'utf8')
  let total = 0
  for (const name of [
    'cloud.webp',
    'day-4096.webp',
    'day-8192.webp',
    'lights-4096.bin',
    'lights-8192.bin',
  ]) {
    const asset = readFileSync(base + name)
    const hash = createHash('sha256').update(asset).digest('hex')
    expect(recipe).toContain(hash + '  ' + name)
    total += asset.length
  }
  expect(total).toBeLessThanOrEqual(5_000_000)
})

test.each([4096, 8192])('Black Marble %i has north first and east-positive longitude', (width) => {
  const bytes = gunzipSync(readFileSync(base + 'lights-' + width + '.bin'))
  expect(bytes.length).toBe((width * width) / 2)
  function sample(lon: number, lat: number) {
    const column = Math.floor(((180 + lon) * width) / 360)
    const row = Math.floor(((90 - lat) * width) / 360)
    return bytes[row * width + column]
  }
  expect(sample(-74, 40.71)).toBeGreaterThan(200)
  expect(sample(139.7, 35.68)).toBeGreaterThan(200)
  expect(sample(0, 51.5)).toBeGreaterThan(200)
  expect(sample(0, -51.5)).toBe(0)
  expect(sample(-140, 35)).toBe(0)
})
