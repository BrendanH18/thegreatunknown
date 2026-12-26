import type { WebGPURenderer } from 'three/webgpu'
import type { GraphicsTicket } from './reservations'

interface Backend {
  device: GPUDevice
  createRenderPipeline(object: unknown, promises: Promise<unknown>[] | null): void
}

// r187's synchronous WebGPUPipelineUtils attaches a fulfilment-only .then.
// Intercept just that call, on this renderer's device. Upload validation and
// compileAsync own their own scopes and must still see native rejections.
function guardPipeline(backend: Backend, fail: (reason: string) => void) {
  const { device, createRenderPipeline } = backend
  backend.createRenderPipeline = function (object, promises) {
    if (promises !== null) return createRenderPipeline.call(this, object, promises)
    const descriptor = Object.getOwnPropertyDescriptor(device, 'popErrorScope')
    const pop = device.popErrorScope
    device.popErrorScope = () =>
      pop.call(device).then(
        (error) => {
          if (error) fail('WebGPU pipeline validation failed: ' + error.message)
          // Three still owns the shader diagnostic and pipeline error flag.
          return error
        },
        (reason: unknown) => {
          // No GPUError was returned. Deliver this separately to the owner
          // instead of letting Three reject an unobserved child promise.
          fail('WebGPU pipeline scope failed: ' + String(reason))
          return null
        },
      )
    try {
      createRenderPipeline.call(this, object, promises)
    } finally {
      if (descriptor) Object.defineProperty(device, 'popErrorScope', descriptor)
      else Reflect.deleteProperty(device, 'popErrorScope')
    }
  }
}

export function monitorGraphics(gpu: WebGPURenderer, ticket?: GraphicsTicket) {
  let retired = false
  let failure: string | undefined
  let report!: (reason: string) => void
  const lost = new Promise<string>((resolve) => {
    report = resolve
  })
  function fail(reason: string) {
    if (retired || failure) return
    failure = reason
    ticket?.presented(false)
    report(reason)
  }

  gpu.onDeviceLost = (info) => fail(info.message || 'Graphics device lost')
  gpu.onError = (error: unknown) =>
    fail(
      error && typeof error === 'object' && 'message' in error
        ? 'Graphics backend error: ' + String(error.message)
        : 'Graphics backend error',
    )

  return {
    lost,
    get failure() {
      return failure
    },
    watchDevice() {
      const backend = gpu.backend as unknown as Backend
      // Three ignores 'destroyed'. Chromium can send that reason on the
      // very first presentation, with no JS destroy call. Register before
      // earthStream, whose own loss handler retires the borrower.
      void backend.device.lost.then((info) => fail(info.message || 'Graphics device lost'))
      guardPipeline(backend, fail)
    },
    stopLoop() {
      // r187 render() starts a perpetual RAF even with setAnimationLoop(null).
      // Stop its internal bookkeeping too, until the next explicit draw.
      ;(gpu as WebGPURenderer & { _animation: { stop(): void } })._animation.stop()
    },
    retire() {
      retired = true
    },
  }
}
