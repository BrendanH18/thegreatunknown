import { afterEach, expect, it, vi } from 'vitest'
import { optics } from '../../src/observatory/renderer'

const init = vi.hoisted(() => vi.fn(async () => {}))
const dispose = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('three/webgpu', () => ({
  WebGPUCoordinateSystem: 2001,
  WebGPURenderer: class {
    coordinateSystem = 2000
    init = init
    dispose = dispose
    setSize() {}
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function display() {
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  const loseContext = vi.fn()
  let fences = 0
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 37143,
    TIMEOUT_EXPIRED: 37147,
    fenceSync: vi.fn(() => ({ id: ++fences })),
    flush: vi.fn(),
    clientWaitSync: vi.fn(() => 37147),
    deleteSync: vi.fn(),
    isContextLost: () => false,
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
  }
  const canvas = Object.assign(new EventTarget(), {
    parentElement: { clientWidth: 960, clientHeight: 600 },
    dataset: {},
    getContext: (name: string) => (name === 'webgl2' ? gl : null),
  }) as unknown as HTMLCanvasElement
  const lost = vi.fn()
  return { graphics: optics(canvas, lost), gl, loseContext, lost, canvas }
}

it('polls without blocking and releases the first-draw fence on completion, retarget and close', async () => {
  const { graphics, gl, loseContext, lost } = display()
  await graphics.get()
  graphics.firstDraw()
  expect(gl.flush).toHaveBeenCalledOnce()
  expect(graphics.pending()).toBe(true)
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0]!.value, 0, 0)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(graphics.pending()).toBe(false)
  expect(graphics.pending()).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  graphics.firstDraw()
  graphics.clearFirst()
  expect(graphics.pending()).toBe(false)
  graphics.firstDraw()
  graphics.dispose()
  graphics.dispose()
  await vi.waitFor(() => expect(loseContext).toHaveBeenCalledOnce(), { interval: 1 })
  expect(gl.deleteSync.mock.calls.map((args) => args[0])).toEqual(
    gl.fenceSync.mock.results.map((result) => result.value),
  )
  expect(dispose).toHaveBeenCalledOnce()
  expect(lost).not.toHaveBeenCalled()
  await expect(graphics.get()).rejects.toMatchObject({ name: 'AbortError' })
  graphics.firstDraw()
  expect(gl.fenceSync).toHaveBeenCalledTimes(3)
  expect(init).toHaveBeenCalledOnce()
})

it('loses even a WebGL context that finishes initializing after close', async () => {
  const { graphics, loseContext, lost, canvas } = display()
  let release!: () => void
  init.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      }),
  )
  const pending = graphics.get()
  graphics.dispose()
  release()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(loseContext).toHaveBeenCalledOnce(), { interval: 1 })
  expect(dispose).toHaveBeenCalledOnce()
  expect(lost).not.toHaveBeenCalled()
  expect([canvas.width, canvas.height]).toEqual([0, 0])
})
