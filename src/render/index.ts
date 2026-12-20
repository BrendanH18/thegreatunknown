import {
  ACESFilmicToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  type Texture,
  WebGPUCoordinateSystem,
  WebGPURenderer,
} from 'three/webgpu'
import type {
  Belt,
  Random,
  Renderer,
  Settings,
  SkyFeed,
  MappedWorldFactory,
  MapDecoder,
  WorldVisual,
} from '../core/contracts'
import { monitorGraphics } from './monitorGraphics'
import { backingSize, flightTargetBytes, targetSamples } from './admission'
import { createTargets, limits } from './targets'
import { createViewport } from './viewport'
import { earthStream } from './uploads/earth'
import type { SurfaceSource } from './surfacePass'
import type { GraphicsTicket } from './reservations'
import { TerminalRelease } from './terminalRelease'
import { sources, type TimingSource } from './timing/source'

export type { SurfacePass } from './surfacePass'

interface FlightRenderer extends Renderer {
  readonly earth: Pick<WorldVisual<Object3D>, 'root' | 'stats'> | undefined
  pumpPausedEarth(): boolean
}

// Paused views can skip every draw after a hidden preview starts ageing.
// Keep the wake tied to this renderer without a timer or a stats snapshot.
const retention = new WeakMap<Renderer, () => boolean>()
export function retentionDue(renderer: Renderer) {
  return retention.get(renderer)?.() ?? false
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  worlds?: MappedWorldFactory<Object3D, Texture>,
  debris?: { belt: Belt; random: Random },
  sky?: SkyFeed,
  decoder?: MapDecoder,
  surface?: SurfaceSource,
  ticket?: GraphicsTicket,
): Promise<FlightRenderer> {
  ticket?.bind()
  let gpu: WebGPURenderer | undefined
  let owner: TerminalRelease | undefined
  let initialized = false
  let monitor: ReturnType<typeof monitorGraphics> | undefined
  try {
    if (ticket) {
      if (!worlds || !decoder || (typeof surface !== 'function' && surface?.incumbent))
        throw Error(
          'A graphics ticket requires streamed worlds and replaces the incumbent callback',
        )
      canvas.width = canvas.height = 1
    }
    if (navigator.gpu) owner = new TerminalRelease(canvas)
    const device = owner && (await owner.request(navigator.gpu))
    owner?.check()
    gpu = new WebGPURenderer({
      canvas,
      alpha: false,
      depth: !worlds,
      logarithmicDepthBuffer: true,
      device,
      forceWebGL: !device,
    })
    monitor = monitorGraphics(gpu, ticket)
    if (worlds) gpu.shadowMap.enabled = true
    gpu.toneMapping = ACESFilmicToneMapping
    gpu.setClearColor(worlds ? 0x080f1c : 0x142442, 1)
    await gpu.init()
    initialized = true
    owner?.check()
    if (monitor.failure) throw Error(monitor.failure)
    if (gpu.coordinateSystem === WebGPUCoordinateSystem) monitor.watchDevice()
    else {
      owner?.release()
      owner = undefined
    }
    return createView(gpu, monitor, canvas, worlds, debris, sky, decoder, surface, ticket, owner)
  } catch (error) {
    monitor?.retire()
    // r187 dispose() re-awaits the rejected init. Release the partial backend
    // directly, including its canvas context-loss listener.
    const cleanup = async () => {
      if (!gpu) return
      const partial = gpu.backend as typeof gpu.backend & { dispose(): Promise<void> }
      if (initialized && ticket) await shutdown(gpu, canvas, owner)
      else if (initialized) await gpu.dispose()
      else await partial.dispose()
      if (ticket) canvas.width = canvas.height = 0
    }
    const pending = cleanup().finally(owner?.release)
    ticket?.retire(pending)
    await pending
    throw error
  }
}

// Three's r187 dispose waits for its own backend but does not fence the
// caller's presentation or lose a supplied canvas's GL context.
async function shutdown(gpu: WebGPURenderer, canvas: HTMLCanvasElement, owner?: TerminalRelease) {
  const { device, gl } = gpu.backend as unknown as {
    device?: GPUDevice
    gl?: WebGL2RenderingContext
  }
  if (device)
    await Promise.race([device.queue.onSubmittedWorkDone().catch(() => device.lost), device.lost])
  if (gl && !gl.isContextLost()) gl.finish()
  if (owner) owner.unconfigure()
  else canvas.width = canvas.height = 0
  await gpu.dispose()
  const extension = gl && !gl.isContextLost() ? gl.getExtension('WEBGL_lose_context') : null
  if (extension) {
    await new Promise<void>((resolve) => {
      canvas.addEventListener('webglcontextlost', () => resolve(), { once: true })
      extension.loseContext()
    })
  }
}

function createView(
  gpu: WebGPURenderer,
  monitor: ReturnType<typeof monitorGraphics>,
  canvas: HTMLCanvasElement,
  worlds?: MappedWorldFactory<Object3D, Texture>,
  debris?: { belt: Belt; random: Random },
  sky?: SkyFeed,
  decoder?: MapDecoder,
  surface?: SurfaceSource,
  ticket?: GraphicsTicket,
  owner?: TerminalRelease,
): FlightRenderer {
  const backend = gpu.coordinateSystem === WebGPUCoordinateSystem ? 'webgpu' : 'webgl2'
  const { maxTextureSize, maxTargetSize, halfFloat, msaa, packedMSAA } = limits(gpu)
  if (worlds && !halfFloat) {
    const error = new Error(
      'Flight needs an RGBA16F render target. Try WebGPU or a browser with WebGL2 float colour support.',
    )
    error.name = 'HDRTargetUnsupportedError'
    throw error
  }
  const stream = worlds && decoder && earthStream(gpu, decoder, maxTextureSize, dispose)
  const targets = worlds && createTargets(gpu)
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, canvas.width / canvas.height, 0.02, 1e14)
  const viewport =
    worlds && createViewport(scene, camera, worlds, debris, sky, gpu, stream, surface, ticket)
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
  let openingEarth = false
  let submitMs = 0
  let samples = 0
  let packed = false
  let temporary = ticket?.preview
  // Sizing a reservation can precede the draw by several callbacks.
  // Only publish a format and sample count together at configuration.
  const choice = { samples: 0, packed: false }

  function selectSamples(quality: Settings['preset'], w: number, h: number) {
    const full = targetSamples(quality, w, h, temporary ? 0 : msaa, ticket?.target)
    const compact =
      !temporary && full < 4 && packedMSAA
        ? targetSamples(quality, w, h, packedMSAA, ticket?.target, true)
        : 0
    choice.packed = compact > full
    choice.samples = choice.packed ? compact : full
    return choice
  }

  function sizeFlight() {
    if (!targets || !viewport) return
    temporary = ticket?.preview
    const size = backingSize(
      cssWidth,
      cssHeight,
      requestedScale,
      temporary ? Math.min(640, maxTargetSize || 640) : maxTargetSize,
      ticket?.preset ?? preset,
      ticket?.target,
    )
    effectiveScale = size.effectiveScale
    sizeFallback = temporary ? 'preview' : size.sizeFallback
    const { width: w, height: h } = size
    if (sized && canvas.width === w && canvas.height === h) return
    if (ticket) {
      const size = selectSamples(ticket.preset, w, h)
      ticket.resized(flightTargetBytes(w, h, size.samples, size.packed))
    }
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
    retention.delete(renderer)
    sources.get(renderer)?.timer?.dispose()
    sources.delete(renderer)
    monitor.retire()
    try {
      targets?.dispose()
      viewport?.dispose()
    } finally {
      if (ticket) {
        const pending = Promise.all([
          stream?.settled,
          shutdown(gpu, canvas, owner).finally(owner?.release),
        ]).then(() => {})
        ticket.retire(pending)
        void pending.catch((error: unknown) => console.error('Renderer cleanup failed', error))
      } else {
        if (owner) owner.unconfigure()
        else if (backend === 'webgpu' && (draws || targets)) {
          const context = gpu.getContext() as GPUCanvasContext
          context.unconfigure()
        }
        if (targets && !owner) canvas.width = canvas.height = 0
        void gpu
          .dispose()
          .finally(owner?.release)
          .catch((error: unknown) => console.error('Renderer cleanup failed', error))
      }
    }
  }

  // Deliver loss after the current render unwinds. The root owns recovery.
  const { lost } = monitor
  if (stream || surface) void lost.then(dispose)

  function submit(start: number, warmCockpit = false) {
    try {
      if (targets) targets.render(scene, camera, warmCockpit)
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

  const renderer: FlightRenderer = {
    get earth() {
      return disposed ? undefined : viewport?.earth()
    },
    backend,
    lost,
    pumpPausedEarth() {
      if (disposed || monitor.failure || owner?.departed || !canvas.isConnected) return false
      if (backend === 'webgl2' && (gpu.getContext() as WebGL2RenderingContext).isContextLost())
        return false
      return viewport?.pumpPausedEarth() ?? false
    },
    pumpHiddenEarth() {
      if (
        !openingEarth ||
        disposed ||
        owner?.departed ||
        !ticket?.writable() ||
        ticket.preview ||
        ticket.adopted ||
        !canvas.isConnected ||
        !canvas.inert ||
        canvas.style.visibility !== 'hidden'
      )
        return false
      if (monitor.failure) throw Error('Graphics interrupted during Earth preparation')
      if (backend === 'webgl2' && (gpu.getContext() as WebGL2RenderingContext).isContextLost())
        throw Error('WebGL context lost during Earth preparation')
      if (!viewport?.pumpHiddenEarth()) return false
      return backend === 'webgpu' && stream ? stream.settled : true
    },
    draw(session, pose, realSeconds) {
      openingEarth = false
      if (disposed || monitor.failure || owner?.departed) return
      if (ticket && !ticket.writable()) return
      ticket?.presented(false)
      const start = performance.now()
      if (viewport && targets) {
        // I105 can change the effective preset without a ResizeObserver
        // notification. Always re-fit from the original CSS request.
        if (preset !== session.settings.preset || temporary !== ticket?.preview) {
          ticket?.configure(session.settings.preset)
          preset = session.settings.preset
          sizeFlight()
        }
        const next = selectSamples(preset, canvas.width, canvas.height)
        targets.configure(next.samples, next.packed)
        samples = next.samples
        packed = next.packed
        if (
          !viewport.update(
            session,
            pose,
            canvas.height,
            cssHeight,
            samples,
            start,
            realSeconds,
            packed,
          )
        )
          return
        // Compensation belongs to this photograph only. The common output
        // pass applies it to linear light before ACES, never to DOM controls.
        const stops = pose.exposureEV ?? 0
        gpu.toneMappingExposure = Number.isFinite(stops) ? 2 ** Math.max(-2, Math.min(2, stops)) : 1
      }
      const warmCockpit =
        session.view === 'cockpit' &&
        !!ticket &&
        !ticket.adopted &&
        !ticket.preview &&
        canvas.inert &&
        canvas.isConnected &&
        canvas.style.visibility === 'hidden'
      submit(start, warmCockpit)
      viewport?.submitted()
      if (ticket && !ticket.adopted && viewport && !monitor.failure) {
        const primary = session.flight.primary.body.id
        const ready = viewport.ready(primary)
        ticket.presented(ready && !warmCockpit)
        openingEarth = primary === 'earth' && !ready
      }
    },
    resize(width, height, pixelRatio) {
      openingEarth = false
      if (ticket && !ticket.writable()) return
      if (disposed || monitor.failure || owner?.departed) return
      if (!Number.isFinite(width) || !Number.isFinite(height)) return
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
      ...(ticket && {
        temporaryPreview: !disposed && (ticket.preview || !!viewport?.retainsPreview()),
        graphicsFrozen: !ticket.writable(),
      }),
      maxTextureSize,
      requestedWidth: Math.max(1, Math.floor(cssWidth * requestedScale)),
      requestedHeight: Math.max(1, Math.floor(cssHeight * requestedScale)),
      requestedScale,
      effectiveScale,
      sizeFallback,
      sampleCount: samples || 1,
      hdrFormat: packed ? 'rg11b10ufloat' : 'rgba16float',
      antiAliasing: !targets || !draws ? 'none' : samples ? `${samples}x MSAA` : 'edge filter',
      aaFallback:
        !targets || !draws || samples === 4
          ? 'none'
          : (msaa | packedMSAA) > samples
            ? 'budget'
            : 'device',
      draws,
      submitMs,
      width: canvas.width,
      height: canvas.height,
      ...viewport?.stats(),
    }),
    dispose,
  }
  if (viewport && ticket)
    retention.set(
      renderer,
      () => !monitor.failure && !owner?.departed && ticket.writable() && viewport.retentionDue(),
    )
  sources.set(renderer, {
    backend: gpu.backend as unknown as TimingSource['backend'],
    draws: () => draws,
    live: () => !disposed && !monitor.failure && !owner?.departed,
  })
  return renderer
}
