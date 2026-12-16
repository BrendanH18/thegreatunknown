import { expect, test, vi } from 'vitest'
import type { WebGPURenderer } from 'three/webgpu'
import type { GraphicsTicket } from './reservations'
import { monitorGraphics } from './monitorGraphics'

function setup() {
  let destroy!: (reason: { reason: string; message: string }) => void
  const lost = new Promise<{ reason: string; message: string }>((resolve) => {
    destroy = resolve
  })
  const popErrorScope = vi.fn<() => Promise<GPUError | null>>().mockResolvedValue(null)
  const device = { lost, popErrorScope }
  const seen = vi.fn()
  const backend = {
    device,
    createRenderPipeline(object: unknown, promises: Promise<unknown>[] | null) {
      if (object === 'throw') throw Error('compile')
      const pop = device.popErrorScope()
      if (promises) promises.push(pop)
      else void pop.then(seen)
    },
  }
  const gpu = { backend } as unknown as WebGPURenderer
  const presented = vi.fn()
  const monitor = monitorGraphics(gpu, { presented } as unknown as GraphicsTicket)
  monitor.watchDevice()
  return { backend, monitor, destroy, device, popErrorScope, seen, presented }
}

test('a live destroyed device invalidates adoption even when Three ignores it', async () => {
  const { monitor, destroy, presented } = setup()
  destroy({ reason: 'destroyed', message: 'Early destruction' })
  await expect(monitor.lost).resolves.toBe('Early destruction')
  expect(presented).toHaveBeenCalledExactlyOnceWith(false)
})

test('a rejected pipeline scope is fatal once and has no unhandled Three child', async () => {
  const { backend, monitor, popErrorScope, seen, presented, destroy } = setup()
  popErrorScope.mockRejectedValueOnce(Error('Instance dropped'))
  backend.createRenderPipeline({}, null)
  expect(backend.device.popErrorScope).toBe(popErrorScope)
  await expect(monitor.lost).resolves.toContain('Instance dropped')
  expect(seen).toHaveBeenCalledWith(null)
  destroy({ reason: 'unknown', message: 'later' })
  await Promise.resolve()
  expect(presented).toHaveBeenCalledTimes(1)
})

test('real validation results still reach Three while upload and async scopes keep native failures', async () => {
  const { backend, monitor, popErrorScope, seen } = setup()
  const error = { message: 'invalid shader' }
  popErrorScope.mockResolvedValueOnce(error)
  backend.createRenderPipeline({}, null)
  await expect(monitor.lost).resolves.toContain('invalid shader')
  expect(seen.mock.calls[0]?.[0]).toBe(error)
  const other = Error('separate owner')
  popErrorScope.mockRejectedValue(other)
  const compile: Promise<unknown>[] = []
  backend.createRenderPipeline({}, compile)
  await expect(compile[0]).rejects.toBe(other)
  await expect(backend.device.popErrorScope()).rejects.toBe(other)
})

test('synchronous errors restore device methods and cancelled work cannot fail another view', async () => {
  const { backend, monitor, destroy, popErrorScope, presented } = setup()
  expect(() => backend.createRenderPipeline('throw', null)).toThrow('compile')
  expect(backend.device.popErrorScope).toBe(popErrorScope)
  const other = setup()
  popErrorScope.mockRejectedValueOnce(Error('late'))
  backend.createRenderPipeline({}, null)
  monitor.retire()
  destroy({ reason: 'destroyed', message: 'retired' })
  await Promise.resolve()
  expect(monitor.failure).toBeUndefined()
  expect(presented).not.toHaveBeenCalled()
  expect(other.monitor.failure).toBeUndefined()
})
