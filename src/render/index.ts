import {
  ACESFilmicToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  WebGPUCoordinateSystem,
  WebGPURenderer,
} from 'three/webgpu'
import type { Renderer, WorldFactory } from '../core/contracts'

// M0 has no bodies to pass to the optional factory.
export const createRenderer: (
  canvas: HTMLCanvasElement,
  worlds?: WorldFactory<Object3D>,
) => Promise<Renderer> = async (canvas) => {
  const gpu = new WebGPURenderer({
    canvas,
    alpha: false,
    logarithmicDepthBuffer: true,
    forceWebGL: !navigator.gpu,
  })
  gpu.toneMapping = ACESFilmicToneMapping
  gpu.setClearColor(0x142442, 1)
  try {
    await gpu.init()
  } catch (error) {
    // r187 dispose() re-awaits the rejected init. Release the partial backend
    // directly, including its canvas context-loss listener.
    const partial = gpu.backend as typeof gpu.backend & { dispose(): Promise<void> }
    await partial.dispose()
    throw error
  }

  const backend = gpu.coordinateSystem === WebGPUCoordinateSystem ? 'webgpu' : 'webgl2'
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  if (backend === 'webgl2') {
    // r187 drops the ACES target's framebuffer cache without deleting the GL
    // framebuffer. Register before Three's texture teardown on resize/dispose.
    const gl = gpu.backend as typeof gpu.backend & {
      textureUtils: { deallocateRenderBuffers(target: object): void }
    }
    scene.onBeforeRender = () => {
      const target = gpu.getRenderTarget()
      if (!target) return
      target.addEventListener('dispose', () => gl.textureUtils.deallocateRenderBuffers(target))
      // Three reuses the same render target, including when its size changes.
      scene.onBeforeRender = () => {}
    }
  }
  let disposed = false
  let draws = 0
  let submitMs = 0

  function dispose() {
    if (disposed) return
    disposed = true
    if (backend === 'webgpu' && draws) {
      const context = gpu.getContext() as GPUCanvasContext
      context.unconfigure()
    }
    void gpu.dispose().catch((error: unknown) => console.error('Renderer cleanup failed', error))
  }

  // Deliver loss after the current render unwinds. The root owns recovery.
  const lost = new Promise<string>((resolve) => {
    gpu.onDeviceLost = (info) => resolve(info.message || 'Graphics device lost')
    gpu.onError = () => resolve('Graphics backend error')
  })

  function draw() {
    if (disposed) return
    const start = performance.now()
    try {
      gpu.render(scene, camera)
    } finally {
      // r187 render() starts a perpetual RAF even with setAnimationLoop(null).
      // Stop its internal bookkeeping too, until the next explicit draw.
      const three = gpu as WebGPURenderer & { _animation: { stop(): void } }
      three._animation.stop()
    }
    submitMs = performance.now() - start
    draws++
  }

  return {
    backend,
    lost,
    draw,
    resize(width, height, pixelRatio) {
      if (disposed || !Number.isFinite(width) || !Number.isFinite(height)) return
      if (width <= 0 || height <= 0) return
      const dpr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1
      const scale = Math.min(dpr, 2, 4096 / Math.max(width, height))
      const w = Math.max(1, Math.floor(width * scale))
      const h = Math.max(1, Math.floor(height * scale))
      if (draws && canvas.width === w && canvas.height === h) return
      // The host controls CSS sizing. Give Three the bounded physical dimensions.
      gpu.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      draw()
    },
    stats: () => ({ backend, draws, submitMs, width: canvas.width, height: canvas.height }),
    dispose,
  }
}
