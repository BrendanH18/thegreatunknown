import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// The real download, entry and import run here. Only the display is a stand-in.
vi.mock('../tools/flight/earth-display/main.mjs', () => ({ mountReturn: vi.fn() }))

const library = `export const contactSetting = 'standard'
export const openEarthSequence = () => {}`
const url = 'data:text/javascript,' + encodeURIComponent(library)
const request = vi.fn<typeof fetch>()
const live = () => new AbortController().signal

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('__CONTACT__', { url, setting: 'standard' })
  vi.stubGlobal('document', { head: { querySelectorAll: () => [] } })
})
afterEach(() => {
  vi.unstubAllGlobals()
  request.mockReset()
})

const open = () => import('../tools/flight/orbital-descent/receiver.mjs')

function answer(status: number, source: UnderlyingDefaultSource<Uint8Array>) {
  const response = new Response(new ReadableStream<Uint8Array>(source), { status })
  request.mockResolvedValueOnce(response)
  return response
}

it.each([404, 500, 503])('lets the pilot retry after the server answers %i', async (status) => {
  const { checkDisplay, displayFailed } = await open()
  const cancel = vi.fn()
  const refused = answer(status, {
    start: (body) => {
      body.enqueue(new TextEncoder().encode('Unavailable'))
      body.close()
    },
  })
  const held = answer(status, { cancel })
  for (const response of [refused, held]) {
    // The server did answer, so the pilot's connection is not at fault.
    await expect(checkDisplay(live())).rejects.toMatchObject({
      name: 'Error',
      message: 'Landing library unavailable',
    })
    expect(displayFailed()).toBe(false)
    expect(response.body!.locked).toBe(false)
  }
  expect(cancel).toHaveBeenCalledOnce()
  request.mockResolvedValueOnce(new Response(library))
  await expect(checkDisplay(live())).resolves.toBe(true)
  expect(request).toHaveBeenCalledTimes(3)
})

it('releases a library that breaks off part way and retries it', async () => {
  const { checkDisplay, displayFailed } = await open()
  const broken = answer(200, {
    start: (body) => body.enqueue(new Uint8Array(8)),
    pull: (body) => body.error(new TypeError('network error')),
  })
  await expect(checkDisplay(live())).rejects.toMatchObject({ name: 'ConnectionError' })
  expect(broken.body!.locked).toBe(false)
  expect(displayFailed()).toBe(false)
  const complete = new Response(library)
  request.mockResolvedValueOnce(complete)
  await expect(checkDisplay(live())).resolves.toBe(true)
  expect(complete.body!.locked).toBe(false)
})
