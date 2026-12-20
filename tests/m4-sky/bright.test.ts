import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import { createRandom } from '../../src/core'
import { distantStars } from '../../src/flight/distant'
import { createSky } from '../../src/render/sky'
import { solarSystem } from '../../src/universe'

const bytes = readFileSync('public/catalogue/bright-4.4.bin')
const pc = 3.085677581491367e16
const ly = 9460730472580800

async function table() {
  vi.stubGlobal('fetch', async () => new Response(bytes))
  return distantStars(new AbortController().signal)
}

afterEach(() => vi.unstubAllGlobals())

test('the whole bright extension is outside the local catalogue and brightest first', async () => {
  const rows = await table()
  expect(rows.length).toBe(8114 * 5)
  let previous = -Infinity
  for (let i = 0; i < rows.length; i += 5) {
    const distance = Math.hypot(rows[i]!, rows[i + 1]!, rows[i + 2]!)
    const apparent = rows[i + 3]! + 5 * Math.log10(distance / (10 * pc))
    if (!(
      distance > 100 * ly &&
      distance < 100000 * pc &&
      apparent >= previous - 0.00001 &&
      apparent <= 6.50001 &&
      rows[i + 4]! > 1500 &&
      rows[i + 4]! < 50000
    ))
      throw Error('Invalid row ' + i / 5)
    // HYG Canopus is the brightest distant point in this table.
    if (i === 0) {
      expect(distance / pc).toBeCloseTo(94.7867, 3)
      expect(apparent).toBeCloseTo(-0.62, 4)
    }
    previous = apparent
  }
})

test('truncation and corruption reject the optional batch before publication', async () => {
  const copy = new Uint8Array(bytes)
  copy[32765] = copy[32765]! ^ 1
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(bytes.subarray(1)))
    .mockResolvedValueOnce(new Response(copy))
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  await expect(distantStars(signal)).rejects.toThrow('Truncated')
  await expect(distantStars(signal)).rejects.toThrow('Invalid bright stars')
})

test('fills only unused slots, fades without per-frame uploads and disappears away from Sol', async () => {
  const sky = createSky(new Scene(), createRandom(42))
  const observer = new Vector3()
  const camera = new PerspectiveCamera(51, 1.6, 0.02, 1e14)
  const rows = await table()
  const star = { ...solarSystem().star, id: 'near', position: new Vector3(0, 0, -pc) }
  const local = Array.from({ length: 16382 }, (_, i) => ({ ...star, id: 'near/' + i }))
  sky.setStars(local, 'sun')
  sky.update(observer, camera, 600, 0)
  const before = sky.stats()
  sky.setStars(local, 'sun', undefined, rows)
  sky.updateMetered(observer, camera, 600, 1, 0.2)
  expect(sky.stats()).toMatchObject({
    skyDistantStars: 2,
    skyStars: 16382,
    skyDraws: 2,
    skyDistantFade: 0.25,
    skyTextureBytes: before.skyTextureBytes,
    skyCpuBytes: before.skyCpuBytes,
  })
  sky.updateMetered(observer, camera, 600, 1, 1)
  expect(sky.stats()).toMatchObject({ skyDistantFade: 1, skyUploadBytes: 0 })
  sky.setStars([star], 'remote', undefined, rows)
  expect(sky.stats()).toMatchObject({ skyDistantStars: 0, skyStars: 1 })
  sky.dispose()
  expect(sky.stats()).toMatchObject({ skyCpuBytes: 0, skyDistantStars: 0 })
})
