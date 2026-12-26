import { afterEach, expect, test, vi } from 'vitest'
import type { Renderer } from '../core/contracts'
import { sample } from './precision/route'
import { createPhotographer } from './photograph'

afterEach(() => vi.unstubAllGlobals())

function setup() {
  const disconnect = vi.fn()
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
      disconnect = disconnect
      takeRecords = () => []
    },
  )
  const callbacks: BlobCallback[] = []
  const canvas = Object.assign(new EventTarget(), {
    width: 640,
    height: 360,
    toBlob: vi.fn((done: BlobCallback) => callbacks.push(done)),
  }) as unknown as HTMLCanvasElement
  let draws = 0
  let lose!: (reason: string) => void
  const renderer: Renderer = {
    backend: 'webgpu',
    lost: new Promise((resolve) => {
      lose = resolve
    }),
    draw: vi.fn(() => {
      draws++
    }),
    resize() {},
    dispose() {},
    stats: () => ({ draws, width: canvas.width, height: canvas.height }),
  }
  const owner = createPhotographer(canvas, renderer)
  const frame = sample(400000)
  const read = vi.fn(() => frame)
  const close = vi.fn()
  const bitmap = { width: 640, height: 360, close }
  const decode = vi.fn(async () => bitmap)
  vi.stubGlobal('createImageBitmap', decode)
  const data = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 1, 255])
  const ctx = { drawImage: vi.fn(), getImageData: () => ({ data }) }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  // Only the envelope is read in JS. Browser tests use actual PNG decoders.
  const bytes = new Uint8Array(64)
  const view = new DataView(bytes.buffer)
  ;[0x89504e47, 0x0d0a1a0a, 13, 0x49484452, 640, 360].forEach((v, i) => view.setUint32(i * 4, v))
  view.setUint32(56, 0x49454e44)
  view.setUint32(60, 0xae426082)
  const png = new Blob([bytes], { type: 'image/png' })
  return {
    owner,
    read,
    canvas,
    renderer,
    callbacks,
    lose,
    disconnect,
    close,
    decode,
    data,
    png,
    bitmap,
  }
}

test('only samples the newest replacement after draining one encoder', async () => {
  const { owner, read, canvas, renderer, callbacks, png, disconnect, close } = setup()
  const first = owner.capture(read)
  expect(renderer.draw).toHaveBeenCalledWith(
    read.mock.results[0]!.value.session,
    read.mock.results[0]!.value.pose,
    0,
  )
  expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png')
  const stale = vi.fn(() => sample(500000))
  const frame = sample(600000)
  const newest = vi.fn(() => frame)
  const second = owner.capture(stale)
  const last = owner.capture(newest)
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  await expect(second).rejects.toMatchObject({ name: 'AbortError' })
  expect(callbacks).toHaveLength(1)
  expect(newest).not.toHaveBeenCalled()
  callbacks[0]!(null)
  await Promise.resolve()
  expect(read).toHaveBeenCalledOnce()
  expect(stale).not.toHaveBeenCalled()
  expect(newest).toHaveBeenCalledOnce()
  expect(renderer.draw).toHaveBeenLastCalledWith(frame.session, frame.pose, 0)
  callbacks[1]!(png)
  await expect(last).resolves.toBe(png)
  expect(disconnect).toHaveBeenCalledTimes(3)
  expect(close).toHaveBeenCalledOnce()
  expect(owner.stats()).toMatchObject({ pending: false, busy: false, completed: 1, cancelled: 2 })
})

test.each(['loss', 'context', 'abort', 'dispose', 'resize', 'redraw'])(
  'rejects on %s and drops late PNG',
  async (kind) => {
    const { owner, read, canvas, callbacks, lose, decode, png, renderer } = setup()
    const controller = new AbortController()
    const result = owner.capture(read, controller.signal)
    if (kind === 'loss') lose('device')
    if (kind === 'context') canvas.dispatchEvent(new Event('webglcontextlost'))
    if (kind === 'dispose') owner.dispose()
    if (kind === 'abort') controller.abort()
    if (kind === 'resize') canvas.width++
    if (kind === 'redraw') renderer.draw(read().session, read().pose, 0)
    callbacks[0]!(png)
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(decode).not.toHaveBeenCalled()
    expect(owner.stats()).toMatchObject({ pending: false, busy: false, completed: 0, cancelled: 1 })
  },
)

test('late decode after device loss closes its bitmap without publishing', async () => {
  const { owner, read, callbacks, lose, png, decode, bitmap } = setup()
  decode.mockImplementation(async () => {
    lose('lost')
    return bitmap
  })
  const pending = owner.capture(read)
  callbacks[0]!(png)
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await expect(owner.capture(read)).rejects.toMatchObject({ name: 'AbortError' })
  expect(bitmap.close).toHaveBeenCalledOnce()
})

test('refuses invalid and oversized backing stores before drawing', async () => {
  const { owner, read, canvas } = setup()
  for (const [w, h] of [
    [0, 360],
    [4097, 100],
    [4096, 2049],
  ] as const) {
    canvas.width = w
    canvas.height = h
    await expect(owner.capture(read)).rejects.toThrow(RangeError)
  }
  expect(read).not.toHaveBeenCalled()
  expect(canvas.toBlob).not.toHaveBeenCalled()
})

test('rejects encoder failures, corrupt output, wrong dimensions, empty and transparent results', async () => {
  const { owner, read, callbacks, png, canvas, data, close } = setup()
  vi.mocked(canvas.toBlob).mockImplementationOnce(() => {
    throw new DOMException('tainted', 'SecurityError')
  })
  await expect(owner.capture(read)).rejects.toThrow('tainted')
  async function reject(blob: Blob | null, reason: RegExp) {
    const pending = owner.capture(read)
    callbacks.shift()!(blob)
    await expect(pending).rejects.toThrow(reason)
  }
  await reject(null, /Missing/)
  await reject(new Blob([new Uint8Array(64)], { type: 'image/png' }), /Invalid/)
  canvas.width++
  await reject(png, /dimensions/)
  canvas.width--
  data[6] = 0
  await reject(png, /Empty/)
  data[3] = 0
  await reject(png, /Transparent/)
  expect(close).toHaveBeenCalledTimes(2)
  expect(owner.stats()).toMatchObject({ failures: 6, completed: 0, busy: false })
})
