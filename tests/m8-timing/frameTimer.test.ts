import { afterEach, expect, test, vi } from 'vitest'
import type { Renderer } from '../../src/core/contracts'
import { frameTimer } from '../../src/render/frameTimer'
import { sources, type TimingSource } from '../../src/render/timing/source'

afterEach(() => vi.unstubAllGlobals())

function view(backend: TimingSource['backend']) {
  const renderer = { backend: backend.gl ? 'webgl2' : 'webgpu' } as Renderer
  let draws = 0
  let live = true
  const source = { backend, draws: () => draws, live: () => live }
  sources.set(renderer, source)
  return {
    bind: () => frameTimer(renderer),
    lose: () => (live = false),
    draw: () => draws++,
  }
}

function webgl() {
  let active: object | null = null
  const state = { supported: true, bits: 64, available: false, disjoint: false, lost: false }
  const gl = {
    getExtension: () =>
      state.supported && { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2, QUERY_COUNTER_BITS_EXT: 3 },
    CURRENT_QUERY: 4,
    QUERY_RESULT_AVAILABLE: 5,
    QUERY_RESULT: 6,
    isContextLost: () => state.lost,
    getParameter: () => state.disjoint,
    getQuery: (_target: number, parameter: number) => (parameter === 3 ? state.bits : active),
    createQuery: vi.fn((): object | null => ({})),
    beginQuery: vi.fn((_target: number, query: object) => (active = query)),
    endQuery: vi.fn(() => (active = null)),
    deleteQuery: vi.fn(),
    finish: vi.fn(),
    result: vi.fn(() => 2_500_000),
    getQueryParameter(_query: object, parameter: number) {
      return parameter === 5 ? state.available : this.result()
    },
  }
  return { gl, state, ...view({ gl: gl as unknown as WebGL2RenderingContext }) }
}

test('absent extension, zero bits and partial allocation leave no timer', () => {
  expect(frameTimer({} as Renderer)).toBeUndefined()
  const f = webgl()
  f.state.supported = false
  expect(f.bind()).toBeUndefined()
  f.state.supported = true
  f.state.bits = 0
  expect(f.bind()).toBeUndefined()
  expect(f.gl.createQuery).not.toHaveBeenCalled()
  f.state.bits = 64
  f.gl.createQuery.mockReturnValueOnce({}).mockReturnValueOnce(null)
  expect(f.bind()).toBeUndefined()
  expect(f.gl.deleteQuery).toHaveBeenCalledOnce()
})

test('polls without waiting, skips full frames, wraps and releases each query once', () => {
  const f = webgl()
  const timer = f.bind()!
  expect(f.bind()).toBeUndefined()
  const slots = f.gl.createQuery.mock.calls.length
  expect(slots).toBe(32)
  function submit(frame: number) {
    timer.begin(frame)
    f.draw()
    timer.end()
  }
  for (let i = 0; i < slots + 4; i++) {
    submit(i)
    expect(timer.read()).toBeUndefined()
  }
  expect(f.gl.beginQuery).toHaveBeenCalledTimes(slots)
  expect(f.gl.result).not.toHaveBeenCalled()
  f.state.available = true
  for (let i = 0; i < slots; i++) {
    expect(timer.read()).toEqual({ gpuFrame: i, gpuMs: 2.5, gpuDisjoint: false })
    if (!i) submit(100)
  }
  expect(timer.read()?.gpuFrame).toBe(100)
  expect(timer.read()).toBeUndefined()
  expect(f.gl.finish).not.toHaveBeenCalled()
  timer.dispose()
  timer.dispose()
  expect(f.gl.deleteQuery).toHaveBeenCalledTimes(slots)
  expect(f.bind()).toBeDefined()
})

test('rejects overlap, missing or repeated submission, stale IDs and foreign queries', () => {
  const f = webgl()
  const timer = f.bind()!
  f.state.available = true
  f.gl.beginQuery(1, {})
  timer.begin(0)
  f.draw()
  timer.end()
  expect(f.gl.endQuery).not.toHaveBeenCalled()
  f.gl.endQuery()
  timer.begin(1)
  timer.begin(2)
  f.draw()
  timer.end()
  timer.end()
  expect(timer.read()).toBeUndefined()
  for (const id of [-1, NaN, 1, 2, 2.5, Infinity]) {
    timer.begin(id)
    f.draw()
    timer.end()
    expect(timer.read()).toBeUndefined()
  }
  for (const count of [0, 2]) {
    timer.begin(3 + count)
    for (let i = 0; i < count; i++) f.draw()
    timer.end()
    expect(timer.read()).toBeUndefined()
  }
  timer.begin(6)
  f.draw()
  timer.end()
  expect(timer.read()?.gpuFrame).toBe(6)
})

test('a disjoint while still pending invalidates the pass, loss drops ready samples', () => {
  const f = webgl()
  const timer = f.bind()!
  timer.begin(1)
  f.draw()
  timer.end()
  f.state.disjoint = true
  expect(timer.read()).toEqual({ gpuFrame: -1, gpuMs: -1, gpuDisjoint: true })
  f.state.disjoint = false
  f.state.available = true
  expect(timer.read()).toBeUndefined()
  const next = f.bind()!
  next.begin(2)
  f.draw()
  next.end()
  f.state.lost = true
  expect(next.read()).toBeUndefined()
  expect(f.gl.result).not.toHaveBeenCalled()
})

function webgpu() {
  vi.stubGlobal('GPUBufferUsage', { QUERY_RESOLVE: 512, COPY_SRC: 4, COPY_DST: 8, MAP_READ: 1 })
  vi.stubGlobal('GPUMapMode', { READ: 1 })
  const buffers: ReturnType<typeof buffer>[] = []
  function buffer() {
    let resolve!: () => void
    let reject!: (error: Error) => void
    const promise = new Promise<void>((done, fail) => {
      resolve = done
      reject = fail
    })
    return {
      mapping: { resolve, reject },
      mapState: 'mapped',
      mapAsync: () => promise,
      getMappedRange: vi.fn(() => new BigUint64Array([10n, 100n]).buffer),
      unmap: vi.fn(),
      destroy: vi.fn(),
    }
  }
  const set = { destroy: vi.fn() }
  const encoder = { resolveQuerySet: vi.fn(), copyBufferToBuffer: vi.fn(), finish: vi.fn() }
  const device = {
    features: new Set(['timestamp-query']),
    createQuerySet: vi.fn(() => set),
    createCommandEncoder: () => encoder,
    createBuffer() {
      const result = buffer()
      buffers.push(result)
      return result
    },
    queue: { submit: vi.fn(), onSubmittedWorkDone: vi.fn() },
    destroy: vi.fn(),
  }
  const original = vi.fn()
  const backend = { device: device as unknown as GPUDevice, initTimestampQuery: original }
  function pass() {
    const descriptor: { timestampWrites?: GPURenderPassTimestampWrites } = {}
    backend.initTimestampQuery('render', 'scene', descriptor)
    return descriptor.timestampWrites
  }
  return { device, buffers, set, encoder, pass, original, backend, ...view(backend) }
}

test('uses the existing device only with timestamp support', () => {
  const f = webgpu()
  f.device.features.clear()
  expect(f.bind()).toBeUndefined()
  expect(f.device.createQuerySet).not.toHaveBeenCalled()
})

test('encloses all passes on the GPU timeline, including out-of-order offscreen work', async () => {
  const f = webgpu()
  const timer = f.bind()!
  timer.begin(42)
  for (let i = 0; i < 3; i++) {
    expect(f.pass()).toEqual({
      querySet: f.set,
      beginningOfPassWriteIndex: 2 * i,
      endOfPassWriteIndex: 2 * i + 1,
    })
  }
  f.draw()
  timer.end()
  expect(f.backend.initTimestampQuery).toBe(f.original)
  expect(f.encoder.resolveQuerySet).toHaveBeenCalledWith(f.set, 0, 6, f.buffers[0], 0)
  expect(f.device.queue.onSubmittedWorkDone).not.toHaveBeenCalled()
  expect(timer.read()).toBeUndefined()
  const staging = f.buffers[1]!
  const base = 1n << 60n
  const ticks = [200n, 500n, 0n, 100n, 600n, 3_125_000n].map((t) => base + t)
  staging.getMappedRange.mockReturnValue(new BigUint64Array(ticks).buffer)
  staging.mapping.resolve()
  await Promise.resolve()
  expect(staging.unmap).toHaveBeenCalledOnce()
  expect(timer.read()).toEqual({ gpuFrame: 42, gpuMs: 3.125, gpuDisjoint: false })
  expect(timer.read()).toBeUndefined()
  timer.dispose()
  expect(f.set.destroy).toHaveBeenCalledOnce()
  expect(f.buffers).toHaveLength(9)
  for (const buffer of f.buffers) expect(buffer.destroy).toHaveBeenCalledOnce()
  expect(f.device.destroy).not.toHaveBeenCalled()
})

test('rejects missing passes, overflow, failed maps, invalid stamps and late disposal', async () => {
  const f = webgpu()
  const timer = f.bind()!
  function submit(frame: number, count = 1) {
    timer.begin(frame)
    for (let i = 0; i < count; i++) f.pass()
    f.draw()
    timer.end()
  }
  submit(0, 0)
  submit(1, 33)
  expect(f.device.queue.submit).not.toHaveBeenCalled()
  expect(timer.read()).toBeUndefined()
  expect(timer.read()).toBeUndefined()
  submit(2)
  f.buffers[3]!.mapping.reject(Error('lost'))
  await Promise.resolve()
  expect(timer.read()).toBeUndefined()
  submit(3)
  f.buffers[4]!.getMappedRange.mockReturnValue(new BigUint64Array([11n, 10n]).buffer)
  f.buffers[4]!.mapping.resolve()
  await Promise.resolve()
  expect(timer.read()).toBeUndefined()
  // Neither failure may hold up the next frame's measurement.
  submit(4)
  f.buffers[5]!.getMappedRange.mockReturnValue(new BigUint64Array([10n, 2_000_010n]).buffer)
  f.buffers[5]!.mapping.resolve()
  await Promise.resolve()
  expect(timer.read()).toEqual({ gpuFrame: 4, gpuMs: 2, gpuDisjoint: false })
  submit(5)
  timer.begin(6)
  f.lose()
  timer.end()
  f.buffers[6]!.mapping.resolve()
  await Promise.resolve()
  expect(f.buffers[6]!.getMappedRange).not.toHaveBeenCalled()
  expect(timer.read()).toBeUndefined()
  expect(f.backend.initTimestampQuery).toBe(f.original)
  expect(f.set.destroy).toHaveBeenCalledOnce()
  expect(f.bind()).toBeUndefined()
})
