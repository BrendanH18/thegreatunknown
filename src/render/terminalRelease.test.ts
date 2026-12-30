import { afterEach, expect, test, vi } from 'vitest'
import type * as Three from 'three/webgpu'
import { TerminalRelease } from './terminalRelease'
import { createRenderer } from './index'
import { createReservations } from './reservations'

const mock = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  partial: vi.fn(async () => {}),
  dispose: vi.fn(async () => {}),
  borrowed: { destroy: vi.fn() },
}))

vi.mock('three/webgpu', async (load) => {
  const three = await load<typeof Three>()
  return {
    ...three,
    WebGPURenderer: class {
      coordinateSystem = three.WebGPUCoordinateSystem
      init = mock.init
      backend = { dispose: mock.partial, device: mock.borrowed }
      shadowMap = {}
      setClearColor = vi.fn()
      dispose = mock.dispose
    },
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function fixture() {
  const events = new EventTarget()
  vi.stubGlobal('window', events)
  const remove = vi.spyOn(events, 'removeEventListener')
  const device = { destroy: vi.fn() }
  const requestDevice = vi.fn(async () => device)
  const adapter = { features: new Set(['timestamp-query', 'future']), requestDevice }
  const requestAdapter = vi.fn(async () => adapter)
  const gpu = { requestAdapter } as unknown as GPU
  vi.stubGlobal('navigator', { gpu })
  const context = { unconfigure: vi.fn(), getConfiguration: () => ({ device }) }
  const canvas = {
    width: 40,
    height: 40,
    getContext: () => context,
  } as unknown as HTMLCanvasElement
  const hide = (persisted = false) =>
    events.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }))
  return { canvas, gpu, context, adapter, requestAdapter, requestDevice, device, hide, remove }
}

test('keeps the non-XR feature policy and releases even if a surface has been rebound', async () => {
  const f = fixture()
  const owner = new TerminalRelease(f.canvas)
  expect(await owner.request(f.gpu)).toBe(f.device)
  expect(f.requestAdapter).toHaveBeenCalledWith({
    featureLevel: 'compatibility',
    xrCompatible: false,
  })
  expect(f.requestDevice).toHaveBeenCalledWith({ requiredFeatures: ['timestamp-query'] })
  f.hide(true)
  expect(f.device.destroy).not.toHaveBeenCalled()
  f.context.getConfiguration = () => ({ device: mock.borrowed })
  owner.release()
  f.hide()
  expect(owner.departed).toBe(false)
  expect(f.remove).toHaveBeenCalledOnce()
  expect(f.context.unconfigure).not.toHaveBeenCalled()
  expect(mock.borrowed.destroy).not.toHaveBeenCalled()
  expect(f.device.destroy).toHaveBeenCalledOnce()
})

test('a departure awaiting the adapter cannot start a request or return a view', async () => {
  const f = fixture()
  const pending = createRenderer(f.canvas)
  f.hide()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(f.requestDevice).not.toHaveBeenCalled()
  expect(mock.init).not.toHaveBeenCalled()
})

test('a request rejected by the adapter falls back without retry', async () => {
  const f = fixture()
  f.requestDevice.mockRejectedValueOnce(new Error('unsupported device'))
  const owner = new TerminalRelease(f.canvas)
  expect(await owner.request(f.gpu)).toBeUndefined()
  owner.check()
  owner.release()
  expect(f.requestDevice).toHaveBeenCalledOnce()
  expect(f.context.unconfigure).not.toHaveBeenCalled()
})

function deferredRequest<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((complete) => {
    resolve = complete
  })
  return { promise, resolve }
}

test('a stalled adapter cannot block WebGL or acquire a late device', async () => {
  vi.useFakeTimers()
  const f = fixture()
  const deferred = deferredRequest<typeof f.adapter>()
  f.requestAdapter.mockReturnValueOnce(deferred.promise)
  const owner = new TerminalRelease(f.canvas)
  const pending = owner.request(f.gpu)
  await vi.advanceTimersByTimeAsync(8000)
  expect(await Promise.race([pending, Promise.resolve('still waiting')])).toBeUndefined()
  owner.release()
  deferred.resolve(f.adapter)
  await vi.advanceTimersByTimeAsync(0)
  expect(f.requestDevice).not.toHaveBeenCalled()
  expect(f.context.unconfigure).not.toHaveBeenCalled()
})

test('a late device is destroyed once without touching the fallback canvas', async () => {
  vi.useFakeTimers()
  const f = fixture()
  const deferred = deferredRequest<typeof f.device>()
  f.requestDevice.mockReturnValueOnce(deferred.promise)
  const owner = new TerminalRelease(f.canvas)
  const pending = owner.request(f.gpu)
  await vi.advanceTimersByTimeAsync(8000)
  expect(f.requestDevice).toHaveBeenCalledOnce()
  expect(await Promise.race([pending, Promise.resolve('still waiting')])).toBeUndefined()
  owner.release()
  deferred.resolve(f.device)
  await vi.advanceTimersByTimeAsync(0)
  expect(f.context.unconfigure).not.toHaveBeenCalled()
  expect(f.device.destroy).toHaveBeenCalledOnce()
  expect(f.canvas.width).toBe(40)
})

test('departure during init destroys once and still unwinds through Three', async () => {
  const f = fixture()
  mock.init.mockImplementationOnce(async () => {
    f.hide()
    f.hide()
    expect(f.device.destroy).toHaveBeenCalledOnce()
  })
  await expect(createRenderer(f.canvas)).rejects.toMatchObject({ name: 'AbortError' })
  expect(mock.dispose).toHaveBeenCalledOnce()
  expect(mock.partial).not.toHaveBeenCalled()
  expect(mock.borrowed.destroy).not.toHaveBeenCalled()
  expect(f.context.unconfigure).toHaveBeenCalledOnce()
  expect(f.device.destroy).toHaveBeenCalledOnce()
})

test('failed init keeps its ticket until partial cleanup even if the page departs', async () => {
  const f = fixture()
  const ledger = createReservations()
  const result = ledger.reserve('low')
  if (!result.ok) throw Error(result.reason)
  const failure = Error('init rejected')
  mock.init.mockRejectedValueOnce(failure)
  let resume!: () => void
  let started!: () => void
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  const entered = new Promise<void>((resolve) => {
    started = resolve
  })
  mock.partial.mockImplementationOnce(() => {
    started()
    return gate
  })
  const pending = createRenderer(
    f.canvas,
    vi.fn(),
    undefined,
    undefined,
    { decode: vi.fn(), stats: vi.fn(), dispose: vi.fn() },
    undefined,
    result.ticket,
  )
  await entered
  expect(f.device.destroy).not.toHaveBeenCalled()
  f.hide()
  expect(f.device.destroy).toHaveBeenCalledOnce()
  expect(ledger.stats().retiring).toBe(1)
  expect(ledger.reserve('low').ok).toBe(false)
  resume()
  await expect(pending).rejects.toBe(failure)
  await result.ticket.done
  expect(ledger.stats().devices).toBe(0)
  expect(f.device.destroy).toHaveBeenCalledOnce()
  expect(mock.dispose).not.toHaveBeenCalled()
})
