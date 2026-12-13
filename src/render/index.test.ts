import { beforeEach, expect, test, vi } from 'vitest'
import type * as Three from 'three/webgpu'
import { ACESFilmicToneMapping, WebGPURenderer } from 'three/webgpu'
import { createRenderer } from './index'

const mock = vi.hoisted(() => ({
  init: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn(),
  dispose: vi.fn().mockResolvedValue(undefined),
  release: vi.fn(),
  render: vi.fn(),
  unconfigure: vi.fn(),
}))

vi.mock('three/webgpu', async (load) => {
  const three = await load<typeof Three>()
  return {
    ...three,
    WebGPURenderer: vi.fn(
      class {
        constructor(readonly options: { canvas: HTMLCanvasElement }) {}
        coordinateSystem = three.WebGPUCoordinateSystem
        init = mock.init
        render = mock.render
        dispose = mock.dispose
        backend = { dispose: mock.release }
        _animation = { stop: mock.stop }
        setClearColor = vi.fn()
        getContext = () => ({ unconfigure: mock.unconfigure })
        setSize(width: number, height: number) {
          this.options.canvas.width = width
          this.options.canvas.height = height
        }
      },
    ),
  }
})

const canvas = () => ({ width: 300, height: 150 }) as HTMLCanvasElement

beforeEach(() => {
  vi.clearAllMocks()
})

test('bounds the backing buffer, skips redundant resizes and reuses the empty scene', async () => {
  const view = canvas()
  const renderer = await createRenderer(view)
  expect(WebGPURenderer).toHaveBeenCalledWith(
    expect.objectContaining({ canvas: view, logarithmicDepthBuffer: true }),
  )
  expect(vi.mocked(WebGPURenderer).mock.instances[0]?.toneMapping).toBe(ACESFilmicToneMapping)
  renderer.resize(0, 0, 1)
  renderer.resize(Infinity, 1, 1)
  renderer.resize(150, 75, 3)
  renderer.resize(150, 75, 2)
  expect(renderer.stats()).toMatchObject({ width: 300, height: 150, draws: 1 })
  renderer.resize(8192, 4096, 2)
  expect(renderer.stats()).toMatchObject({ width: 4096, height: 2048, draws: 2 })
  renderer.resize(1, 1, NaN)
  expect(renderer.stats()).toMatchObject({ width: 1, height: 1, draws: 3 })
  expect(mock.render.mock.calls[0]?.[0]).toBe(mock.render.mock.calls[2]?.[0])
  expect(mock.render.mock.calls[0]?.[1]).toBe(mock.render.mock.calls[2]?.[1])
  expect(mock.stop).toHaveBeenCalledTimes(3)
  renderer.dispose()
  renderer.dispose()
  renderer.resize(100, 50, 1)
  expect(mock.render).toHaveBeenCalledTimes(3)
  expect(mock.unconfigure).toHaveBeenCalledTimes(1)
  expect(mock.dispose).toHaveBeenCalledTimes(1)
})

test('releases the partial backend and rejects with the initialization failure', async () => {
  const cause = new Error('context creation failed')
  mock.init.mockRejectedValueOnce(cause)
  await expect(createRenderer(canvas())).rejects.toBe(cause)
  expect(mock.release).toHaveBeenCalledOnce()
  expect(mock.render).not.toHaveBeenCalled()
})

test('delivers one loss reason for the root to handle', async () => {
  const renderer = await createRenderer(canvas())
  const gpu = vi.mocked(WebGPURenderer).mock.instances[0]!
  gpu.onError('backend failure')
  await expect(renderer.lost).resolves.toBe('Graphics backend error')
  renderer.dispose()
})

test('stops the internal frame callback even if drawing fails', async () => {
  const renderer = await createRenderer(canvas())
  mock.render.mockImplementationOnce(() => {
    throw new Error('submission failed')
  })
  expect(() => renderer.resize(800, 600, 1)).toThrow('submission failed')
  expect(mock.stop).toHaveBeenCalledOnce()
  renderer.dispose()
  expect(mock.dispose).toHaveBeenCalledOnce()
})
