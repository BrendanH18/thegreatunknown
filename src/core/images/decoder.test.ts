import { readFile } from 'node:fs/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { createMapDecoder } from '../index'
import { decodeMap, flipRows, mipChain, readExact } from './pixels'

afterEach(() => vi.unstubAllGlobals())

const aborted = { name: 'AbortError' }
const signal = new AbortController().signal

class Port {
  static workers: Port[] = []
  constructor() {
    Port.workers.push(this)
  }
  postMessage = vi.fn()
  terminate = vi.fn()
  onmessage!: (event: { data: unknown }) => void
  onmessageerror!: () => void
}

function fixture() {
  vi.stubGlobal('Worker', Port)
  Port.workers = []
  return { decoder: createMapDecoder(), workers: Port.workers }
}

it('rejects unknown resolutions and 8K tails before queueing or fetching', async () => {
  const { decoder, workers } = fixture()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const layer of ['day-8192', 'lights-8192', 'cloud'] as const) {
    const resolution = layer === 'cloud' ? ('tiny' as 'mip-tail') : 'mip-tail'
    await expect(decoder.decode(layer, signal, resolution)).rejects.toThrow(RangeError)
    await expect(decodeMap(layer, undefined, resolution)).rejects.toThrow(RangeError)
  }
  expect(workers).toHaveLength(0)
  expect(fetch).not.toHaveBeenCalled()
  expect(decoder.stats()).toMatchObject({ queued: 0, running: 0 })
})

it('validates the requested dimensions and exact buffers on each queued decode', async () => {
  const { decoder, workers } = fixture()
  const levels = mipChain(new Uint8Array(2048 * 1024 * 4), 2048, 'rgba8')
  const full = { format: 'rgba8', width: 2048, height: 1024, levels }
  const tail = { format: 'rgba8', width: 512, height: 256, levels: levels.slice(2) }
  const small = decoder.decode('cloud', signal, 'mip-tail')
  const normal = decoder.decode('cloud', signal)
  const oversized = decoder.decode('cloud', signal, 'mip-tail')
  const retry = decoder.decode('cloud', signal, 'mip-tail')
  expect(workers[0]!.postMessage).toHaveBeenCalledWith({ layer: 'cloud', resolution: 'mip-tail' })
  workers[0]!.onmessage({ data: full })
  await expect(small).rejects.toThrow('Invalid map worker result')
  expect(workers[1]!.postMessage).toHaveBeenCalledWith('cloud')
  workers[1]!.onmessage({ data: tail })
  await expect(normal).rejects.toThrow('Invalid map worker result')
  const aliased = levels[0]!.subarray(0, tail.levels[0]!.byteLength)
  workers[2]!.onmessage({ data: { ...tail, levels: [aliased, ...tail.levels.slice(1)] } })
  await expect(oversized).rejects.toThrow('Invalid map worker result')
  workers[3]!.onmessage({ data: tail })
  await expect(retry).resolves.toBe(tail)
  expect(decoder.stats()).toMatchObject({ failed: 3, completed: 1, decodedBytes: 699052 })
  decoder.dispose()
})

it('preserves measured fetches and transferred inputs for explicit tail requests', async () => {
  const { workers } = fixture()
  const report = vi.fn()
  const measured = createMapDecoder(undefined, () => report)
  const request = { layer: 'lights-4096', resolution: 'mip-tail' } as const
  const layers = mipChain(new Uint8Array(1024 * 512), 1024, 'r8')
  const image = { format: 'r8', width: 1024, height: 512, levels: layers }
  const job = measured.decode(request.layer, signal, request.resolution)
  expect(workers[0]!.postMessage).toHaveBeenCalledWith({ ...request, measure: true })
  const timing = { encodedBodySize: 295929 }
  workers[0]!.onmessage({ data: { ...image, timing } })
  await job
  expect(report).toHaveBeenCalledExactlyOnceWith(timing)
  measured.dispose()

  const bytes = Uint8Array.of(1, 2, 3)
  const supplied = createMapDecoder({
    start: () => new Port() as unknown as Worker,
    take: () => bytes,
  })
  const abort = new AbortController()
  const pending = supplied.decode(request.layer, abort.signal, request.resolution)
  expect(workers[1]!.postMessage).toHaveBeenCalledWith({ ...request, bytes }, [bytes.buffer])
  abort.abort()
  await expect(pending).rejects.toMatchObject(aborted)
  expect(workers[1]!.terminate).toHaveBeenCalledOnce()
  expect(supplied.stats()).toMatchObject({ cancelled: 1, decodedBytes: 0 })
  supplied.dispose()
})

it('reports each layer as it starts and while its bytes arrive', async () => {
  const { decoder, workers } = fixture()
  const first = vi.fn()
  const second = vi.fn()
  const abort = new AbortController()
  const active = decoder.decode('cloud', abort.signal, undefined, first)
  const waiting = decoder.decode('day-4096', signal, undefined, second)
  expect(first).toHaveBeenCalledOnce()
  workers[0]!.onmessage({ data: { progress: true } })
  expect(first).toHaveBeenCalledTimes(2)
  expect(second).not.toHaveBeenCalled()
  const { onmessage } = workers[0]!
  abort.abort()
  await expect(active).rejects.toMatchObject(aborted)
  onmessage({ data: { progress: true } })
  expect(first).toHaveBeenCalledTimes(2)
  expect(second).toHaveBeenCalledOnce()
  expect(decoder.stats()).toMatchObject({ running: 1, queued: 0 })
  decoder.dispose()
  await expect(waiting).rejects.toMatchObject(aborted)
})

it('rejects unsupported environments, paths and inherited property names before fetching', async () => {
  vi.stubGlobal('Worker', undefined)
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const decoder = createMapDecoder()
  for (const key of ['../cloud', 'constructor', '__proto__', ['cloud'], null]) {
    await expect(decodeMap(key)).rejects.toThrow(TypeError)
    await expect(decoder.decode(key as 'cloud', signal)).rejects.toThrow(TypeError)
  }
  expect(fetch).not.toHaveBeenCalled()
  await expect(decoder.decode('cloud', signal)).rejects.toThrow('workers unavailable')
  expect(decoder.stats()).toMatchObject({ running: 0, failed: 1 })
})

it('bounds the FIFO including its writer, unlinks aborted listeners and drains on disposal', async () => {
  const { decoder, workers } = fixture()
  const controller = new AbortController()
  const remove = vi.spyOn(controller.signal, 'removeEventListener')
  const active = decoder.decode('cloud', signal)
  const queued = Array.from({ length: 5 }, () => decoder.decode('day-8192', controller.signal))
  await expect(decoder.decode('cloud', signal)).rejects.toThrow(RangeError)
  expect(decoder.stats()).toMatchObject({ running: 1, queued: 5, overflow: 1 })
  controller.abort()
  await Promise.all(queued.map((job) => expect(job).rejects.toMatchObject(aborted)))
  await expect(decoder.decode('cloud', controller.signal)).rejects.toMatchObject(aborted)
  expect(remove).toHaveBeenCalledTimes(5)
  const next = decoder.decode('lights-4096', signal)
  decoder.dispose()
  decoder.dispose()
  for (const job of [active, next, decoder.decode('cloud', signal)]) {
    await expect(job).rejects.toMatchObject(aborted)
  }
  expect(workers).toHaveLength(1)
  expect(workers[0]!.postMessage).toHaveBeenCalledExactlyOnceWith('cloud')
  expect(workers[0]!.terminate).toHaveBeenCalledOnce()
  expect(decoder.stats()).toMatchObject({ running: 0, queued: 0, cancelled: 7 })
})

it('ignores retired replies and recovers from worker and payload failures', async () => {
  const { decoder, workers } = fixture()
  const abort = new AbortController()
  const first = decoder.decode('day-8192', abort.signal)
  const second = decoder.decode('lights-8192', signal)
  const third = decoder.decode('cloud', signal)
  const stale = workers[0]!.onmessage
  abort.abort()
  await expect(first).rejects.toMatchObject(aborted)
  stale({ data: { error: 'late' } })
  expect(workers[1]!.postMessage).toHaveBeenCalledExactlyOnceWith('lights-8192')
  workers[1]!.onmessageerror()
  await expect(second).rejects.toThrow('Unreadable')
  workers[2]!.onmessage({ data: { width: 2048, height: 1024, format: 'rgba8', levels: [] } })
  await expect(third).rejects.toThrow('Invalid')
  for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce()
  expect(decoder.stats()).toMatchObject({ failed: 2, cancelled: 1, running: 0 })
})

it('checks EOF and cancels oversized streams instead of retaining extra chunks', async () => {
  const cancel = vi.fn()
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(Uint8Array.of(1, 2))
      controller.enqueue(Uint8Array.of(3))
    },
    cancel,
  })
  await expect(readExact(stream, 2)).rejects.toThrow('Oversized')
  expect(cancel).toHaveBeenCalledOnce()
  await expect(readExact(new Blob(['ab']).stream(), 3)).rejects.toThrow('Truncated')
  expect(await readExact(new Blob(['ab']).stream(), 2)).toEqual(Uint8Array.of(97, 98))
})

it('rejects truncated and same-length corrupt images before entering native codecs', async () => {
  const native = vi.fn(function () {
    throw Error('native')
  })
  vi.stubGlobal('ImageDecoder', Object.assign(native, { isTypeSupported: async () => true }))
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(100)))
      .mockResolvedValueOnce(new Response(new Uint8Array(379556))),
  )
  await expect(decodeMap('cloud')).rejects.toThrow('Truncated')
  await expect(decodeMap('cloud')).rejects.toThrow('integrity')
  expect(native).not.toHaveBeenCalled()
  const valid = new Uint8Array(await readFile('public/worlds/earth/cloud.webp'))
  await expect(decodeMap('cloud', valid)).rejects.toThrow('native')
})

it('packs south first and averages the last two texels without reading a nonexistent row', () => {
  const pixels = Uint8Array.of(0, 4, 100, 100, 4, 8, 120, 120)
  flipRows(pixels, 4)
  expect(mipChain(pixels, 4, 'r8').map((v) => [...v])).toEqual([
    [4, 8, 120, 120, 0, 4, 100, 100],
    [4, 110],
    [57],
  ])
})

it('filters only day RGB in linear light, leaving alpha and cloud channels linear', () => {
  const pair = Uint8Array.of(255, 0, 1, 0, 0, 255, 3, 255)
  expect([...mipChain(pair, 2, 'srgb')[1]!]).toEqual([188, 188, 2, 128])
  expect([...mipChain(pair, 2, 'rgba8')[1]!]).toEqual([128, 128, 2, 128])
})

it.each(['srgb', 'rgba8', 'r8'] as const)(
  'filters every %s row through the one-texel mip',
  (format) => {
    const channels = format === 'r8' ? 1 : 4
    const base = Uint8Array.from(
      { length: 32 * 16 * channels },
      (_, i) => (i * 73 + (i >> 3) * 11 + (i >> 6) * 5) & 255,
    )
    const levels = mipChain(base, 32, format)
    const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
    expect(levels).toHaveLength(6)
    for (let l = 1; l < levels.length; l++) {
      const width = 32 >> l
      const prev = levels[l - 1]!
      const actual = levels[l]!
      expect(actual).toHaveLength(width * Math.max(1, width / 2) * channels)
      for (let i = 0; i < actual.length; i++) {
        const channel = i % channels
        const x = Math.floor(i / channels) % width
        const y = Math.floor(i / (channels * width))
        const samples = [0, 1, 2, 3].map((offset) => {
          const col = x * 2 + (offset % 2)
          const row = width === 1 ? 0 : y * 2 + (offset >> 1)
          return prev[(row * width * 2 + col) * channels + channel]!
        })
        const colour = format === 'srgb' && channel < 3
        const mean = samples.reduce((s, v) => s + (colour ? linear(v / 255) : v), 0) / 4
        expect(actual[i]).toBe(Math.round(colour ? 255 * encode(mean) : mean))
      }
    }
  },
)

it('matches the inverse sRGB transfer function across the toe and all 256 codes', () => {
  const pairs = new Uint8Array(1024 * 512 * 4)
  for (let i = 0; i < 65536; i++) {
    const j = (Math.floor(i / 512) * 2048 + (i % 512) * 2) * 4
    pairs[j] = pairs[j + 4096] = i >> 8
    pairs[j + 4] = pairs[j + 4100] = i & 255
  }
  const actual = mipChain(pairs, 1024, 'srgb')[1]!
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  let worst = 0
  for (let i = 0; i < 65536; i++) {
    const c = (linear((i >> 8) / 255) + linear((i & 255) / 255)) / 2
    const srgb = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
    worst = Math.max(worst, Math.abs(actual[i * 4]! - 255 * srgb))
  }
  expect(worst).toBeLessThanOrEqual(0.500000001)
})
