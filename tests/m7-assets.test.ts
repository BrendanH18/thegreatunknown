import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { discTransfer } from '../src/observatory/holeTransfer'
import { EarthBake } from '../src/planet/earthBake'
import { readCraft } from '../src/render/craftAtlas'
import { publicFiles } from '../tools/host-build.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

// Use the exact distributed files through the runtime hash and size checks.
// A successful HTTP response alone could still select a procedural fallback.
test('all three release bakes reach their intended readers', async () => {
  const signal = new AbortController().signal
  const fetch = vi.fn((path: string) => {
    expect(publicFiles.get(path)).toBe('application/octet-stream')
    const bytes = readFileSync('public' + path)
    return Promise.resolve(new Response(new Uint8Array(bytes)))
  })
  vi.stubGlobal('fetch', fetch)

  expect(await readCraft(signal)).toHaveLength(128 * 128 * 8 * 4)
  const earth = await EarthBake.load(signal)
  const tables = earth.tables()
  expect(tables.direct).toHaveLength(192 * 96 * 4)
  expect(tables.diffuse).toHaveLength(64 * 32 * 4)
  const map = earth.clouds()
  expect(map.image.data).toHaveLength(256 * 256 * 4)
  map.dispose()
  const spectrum = await discTransfer(signal)
  expect(spectrum).toHaveLength(512 * 128 * 4)
  expect(spectrum?.some((v) => v > 1)).toBe(true)
  expect(fetch.mock.calls.map(([path]) => path)).toEqual([
    '/craft.bin',
    '/earth-detail.bin',
    '/lens.bin',
  ])
})

test('same-size damage cannot masquerade as a verified texture', async () => {
  const signal = new AbortController().signal
  vi.stubGlobal('fetch', (path: string) => {
    const bytes = readFileSync('public' + path)
    bytes[bytes.length - 1] = bytes.readUInt8(bytes.length - 1) ^ 1
    return Promise.resolve(new Response(new Uint8Array(bytes)))
  })

  await expect(readCraft(signal)).rejects.toThrow('Unknown skiff data')
  await expect(EarthBake.load(signal)).rejects.toThrow('Incompatible Earth detail')
  await expect(discTransfer(signal)).resolves.toBeUndefined()
})
