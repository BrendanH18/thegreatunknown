import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { solarSystem } from '../../src/universe/sol'
import { holdCatalogue } from '../../tools/universe/return-catalogue/hold'

const data = readFileSync('public/catalogue/hyg-4.4.bin')
const origin = 'https://flight.test'

function setup(length: boolean, bytes = data) {
  vi.stubGlobal('location', { origin })
  const request = vi.fn(async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.subarray(0, 513))
        controller.enqueue(bytes.subarray(513))
        controller.close()
      },
    })
    const response = new Response(body, {
      headers: length ? { 'Content-Length': String(bytes.length) } : {},
    })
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

test.each([true, false])('one HYG transfer with Content-Length = %s', async (length) => {
  const { hold, orbit, args, request } = setup(length)
  await hold.prepare(...args)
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

test('headerless EOF still requires a complete catalogue before handoff', async () => {
  const { hold, args } = setup(false, data.subarray(0, -1))
  await expect(hold.prepare(...args)).rejects.toThrow('Short HYG')
  expect(() => hold.seal(...args)).toThrow()
})
