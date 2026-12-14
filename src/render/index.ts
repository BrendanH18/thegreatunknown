import {
  ACESFilmicToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  WebGPUCoordinateSystem,
  WebGPURenderer,
} from 'three/webgpu'
import type { Belt, Random, Renderer, Settings, SkyFeed, WorldFactory } from '../core/contracts'
import { backingSize, targetSamples } from './admission'
import { createTargets, limits } from './targets'
import { createViewport } from './viewport'

export const createRenderer: (
  canvas: HTMLCanvasElement,
  worlds?: WorldFactory<Object3D>,
  debris?: { belt: Belt; random: Random },
  sky?: SkyFeed,
) => Promise<Renderer> = async (canvas, worlds, debris, sky) => {
  const gpu = new WebGPURenderer({
    canvas,
    alpha: false,
    depth: !worlds,
    logarithmicDepthBuffer: true,
    forceWebGL: !navigator.gpu,
  })
  if (worlds) gpu.shadowMap.enabled = true
  gpu.toneMapping = ACESFilmicToneMapping
  gpu.setClearColor(worlds ? 0x080f1c : 0x142442, 1)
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
  const { maxTextureSize, maxTargetSize, halfFloat, msaa } = limits(gpu)
  if (worlds && !halfFloat) {
    await gpu.dispose()
    const error = new Error(
      'Flight needs an RGBA16F render target. Try WebGPU or a browser with WebGL2 float colour support.',
    )
    error.name = 'HDRTargetUnsupportedError'
    throw error
  }
  const targets = worlds && createTargets(gpu)
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, canvas.width / canvas.height, 0.02, 1e14)
  const viewport = worlds && createViewport(scene, camera, worlds, debris, sky)
  if (backend === 'webgl2') {
    // r187 drops framebuffer caches without deleting the GL framebuffers.
    // Register before Three's texture teardown for ACES and shadow passes.
    const gl = gpu.backend as typeof gpu.backend & {
      textureUtils: { deallocateRenderBuffers(target: object): void }
    }
    const watched = new WeakSet()
    scene.onBeforeRender = () => {
      const target = gpu.getRenderTarget()
      if (!target || watched.has(target)) return
      watched.add(target)
      target.addEventListener('dispose', () => gl.textureUtils.deallocateRenderBuffers(target))
    }
  }
  let disposed = false
  let cssWidth = canvas.width
  let cssHeight = canvas.height
  let requestedScale = 1
  let effectiveScale = 1
  let sizeFallback = 'none'
  let preset: Settings['preset'] | undefined
  let sized = false
  let draws = 0
  let submitMs = 0
  let samples = 0

  function sizeFlight() {
    if (!targets || !viewport) return
    const size = backingSize(cssWidth, cssHeight, requestedScale, maxTargetSize, preset)
    effectiveScale = size.effectiveScale
    sizeFallback = size.sizeFallback
    const { width: w, height: h } = size
    if (sized && canvas.width === w && canvas.height === h) return
    targets.resize(w, h)
    // Three sets width first. Avoid a transient landscape × portrait
    // allocation when rotating a tall canvas.
    if (w > canvas.width && h < canvas.height) canvas.height = h
    gpu.setSize(w, h, false)
    if (backend === 'webgl2') {
      const gl = gpu.getContext() as WebGL2RenderingContext
      if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h)
        throw new Error(`WebGL could not allocate ${w}×${h}`)
    }
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    viewport.resize(h)
    sized = true
  }

  function dispose() {
    if (disposed) return
    disposed = true
    try {
      targets?.dispose()
      viewport?.dispose()
    } finally {
      if (backend === 'webgpu' && (draws || targets)) {
        const context = gpu.getContext() as GPUCanvasContext
        context.unconfigure()
      }
      if (targets) canvas.width = canvas.height = 0
      void gpu.dispose().catch((error: unknown) => console.error('Renderer cleanup failed', error))
    }
  }

  // Deliver loss after the current render unwinds. The root owns recovery.
  const lost = new Promise<string>((resolve) => {
    gpu.onDeviceLost = (info) => resolve(info.message || 'Graphics device lost')
    gpu.onError = () => resolve('Graphics backend error')
  })

  function submit(start: number) {
    try {
      if (targets) targets.render(scene, camera)
      else gpu.render(scene, camera)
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
    draw(session, pose) {
      if (disposed) return
      const start = performance.now()
      if (viewport && targets) {
        // I105 can change the effective preset without a ResizeObserver
        // notification. Always re-fit from the original CSS request.
        if (preset !== session.settings.preset) {
          preset = session.settings.preset
          sizeFlight()
        }
        samples = targetSamples(preset, canvas.width, canvas.height, msaa)
        targets.configure(samples)
        viewport.update(session, pose, canvas.height, cssHeight, samples)
      }
      submit(start)
    },
    resize(width, height, pixelRatio) {
      if (disposed || !Number.isFinite(width) || !Number.isFinite(height)) return
      if (width <= 0 || height <= 0) return
      cssWidth = width
      cssHeight = height
      requestedScale = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1
      if (targets) return sizeFlight()
      effectiveScale = Math.min(requestedScale, 2, 4096 / Math.max(width, height))
      const w = Math.max(1, Math.floor(width * effectiveScale))
      const h = Math.max(1, Math.floor(height * effectiveScale))
      if (draws && canvas.width === w && canvas.height === h) return
      gpu.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      submit(performance.now())
    },
    stats: () => ({
      backend,
      maxTextureSize,
      requestedWidth: Math.max(1, Math.floor(cssWidth * requestedScale)),
      requestedHeight: Math.max(1, Math.floor(cssHeight * requestedScale)),
      requestedScale,
      effectiveScale,
      sizeFallback,
      sampleCount: samples || 1,
      antiAliasing: !targets || !draws ? 'none' : samples ? `${samples}x MSAA` : 'edge filter',
      aaFallback:
        !targets || !draws || samples === 4 ? 'none' : msaa > samples ? 'budget' : 'device',
      draws,
      submitMs,
      width: canvas.width,
      height: canvas.height,
      ...viewport?.stats(),
    }),
    dispose,
  }
}
