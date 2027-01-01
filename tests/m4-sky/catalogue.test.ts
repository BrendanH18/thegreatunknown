import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
import { stallLimit } from '../../src/core/stall'
import { solarSystem } from '../../src/universe/sol'
import { holdCatalogue } from '../../tools/universe/return-catalogue/hold'

const data = readFileSync('public/catalogue/hyg-4.4.bin')
const origin = 'https://flight.test'

function setup(length: boolean | 'gzip', bytes = data) {
  vi.stubGlobal('location', { origin })
  const request = vi.fn(async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.subarray(0, 513))
        controller.enqueue(bytes.subarray(513))
        controller.close()
      },
    })
    const headers = new Headers()
    if (length) headers.set('Content-Length', String(bytes.length))
    if (length === 'gzip') {
      headers.set('Content-Encoding', 'gzip')
      headers.set('Content-Length', String(gzipSync(bytes).length))
    }
    const response = new Response(body, { headers })
    return Object.defineProperty(response, 'url', { value: origin + '/catalogue/hyg-4.4.bin' })
  })
  vi.stubGlobal('fetch', request)
  const orbit = new AbortController()
  const attempt = new AbortController()
  const publication = {}
  const hold = holdCatalogue()
  const args = [publication, attempt.signal, orbit.signal] as const
  return { request, orbit, hold, args }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test.each([true, false, 'gzip'] as const)('one HYG transfer with length %s', async (length) => {
  const { hold, orbit, args, request } = setup(length)
  const limit = stallLimit(1000)
  await hold.prepare(...args, limit)
  limit.clear()
  hold.seal(...args)
  expect(() => hold.claim(args[0])).toThrow()
  orbit.abort()
  const read = hold.claim(args[0])
  const { star } = solarSystem()
  const catalogue = await read(star, args[1])
  expect(catalogue.stats.records).toBe(4049)
  expect(catalogue.byId('sun')).toMatchObject(star)
  await expect(read(star, args[1])).rejects.toThrow()
  expect(request).toHaveBeenCalledOnce()
})

test('a valid gzip length cannot mask a corrupt decoded catalogue', async () => {
  const changed = Buffer.from(data)
  changed[0] = changed[0]! ^ 1
  const { hold, args } = setup('gzip', changed)
  await expect(hold.prepare(...args, stallLimit(1000))).rejects.toThrow('Changed HYG data')
  expect(() => hold.seal(...args)).toThrow()
})

test('headerless EOF still requires a complete catalogue before handoff', async () => {
  const { hold, args } = setup(false, data.subarray(0, -1))
  await expect(hold.prepare(...args, stallLimit(1000))).rejects.toThrow('Short HYG')
  expect(() => hold.seal(...args)).toThrow()
})
